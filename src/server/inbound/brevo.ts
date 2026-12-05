import "server-only";
import { db } from "../db";
import { notify } from "../notify";
import { audit } from "../audit";
import { ingestDocument, IngestError } from "../documents/ingest";
import { emailToPdf, htmlToText } from "./email-pdf";
import { inboundDomain, tokenFromAddress } from "./address";

/**
 * Receipts forwarded by e-mail, received through Brevo inbound parsing.
 * Brevo POSTs { items: [...] } to /api/inbound/brevo; attachments are not in the payload but fetched
 * with their DownloadToken from the Brevo API (BREVO_API_KEY, server side only).
 */

type Mailbox = { Address?: string | null; Name?: string | null } | string;
type BrevoAttachment = { Name?: string | null; ContentType?: string | null; ContentLength?: number | null; ContentID?: string | null; DownloadToken?: string | null };
export type BrevoItem = {
  Uuid?: string[] | string;
  MessageId?: string | null;
  From?: Mailbox | null;
  To?: Mailbox[] | null;
  Cc?: Mailbox[] | null;
  Recipients?: Mailbox[] | null;
  Subject?: string | null;
  SentAtDate?: string | null;
  RawTextBody?: string | null;
  RawHtmlBody?: string | null;
  ExtractedMarkdownMessage?: string | null;
  Attachments?: BrevoAttachment[] | null;
  SpamScore?: number | null;
  Spam?: { Score?: number | null } | null;
};

/** What the worker needs, small enough for a queue job (no attachment bytes). */
export type InboundEmailJob = {
  id: string;
  tokens: string[];
  from: string;
  subject: string;
  date: string | null;
  spamScore: number | null;
  text: string;
  attachments: { name: string; contentType: string; size: number | null; inline: boolean; downloadToken: string }[];
};

const addr = (m: Mailbox | null | undefined) => (typeof m === "string" ? m : m?.Address ?? "") || "";
const label = (m: Mailbox | null | undefined) => (typeof m === "string" ? m : m?.Name ? `${m.Name} <${m.Address ?? ""}>` : m?.Address ?? "") || "";

/** Brevo item → job, or null when no recipient is one of our personal addresses. Pure (tested). */
export function toInboundJob(item: BrevoItem, domain = inboundDomain()): InboundEmailJob | null {
  const recipients = [...(item.Recipients ?? []), ...(item.To ?? []), ...(item.Cc ?? [])].map(addr);
  const tokens = [...new Set(recipients.map((r) => tokenFromAddress(r, domain)).filter((t): t is string => !!t))];
  if (!tokens.length) return null;
  const uuid = Array.isArray(item.Uuid) ? item.Uuid[0] : item.Uuid;
  const id = (item.MessageId || uuid || "").trim();
  if (!id) return null;
  const text = (item.RawTextBody?.trim() || (item.RawHtmlBody ? htmlToText(item.RawHtmlBody) : "") || item.ExtractedMarkdownMessage || "").slice(0, 60_000);
  return {
    id,
    tokens: tokens.slice(0, 5),
    from: label(item.From).slice(0, 320),
    subject: (item.Subject ?? "").slice(0, 300),
    date: item.SentAtDate ?? null,
    spamScore: item.Spam?.Score ?? item.SpamScore ?? null,
    text,
    attachments: (item.Attachments ?? [])
      .filter((a) => a.DownloadToken)
      .slice(0, 20)
      .map((a) => ({ name: (a.Name || "piece-jointe").slice(0, 200), contentType: (a.ContentType || "").toLowerCase(), size: a.ContentLength ?? null, inline: !!a.ContentID, downloadToken: a.DownloadToken! })),
  };
}

const RECEIPT_TYPES = /^(application\/pdf|image\/(jpeg|jpg|pjpeg|png|webp|heic|heif|tiff))$/;
const RECEIPT_EXT = /\.(pdf|jpe?g|png|webp|heic|heif|tiff?)$/i;
export const SPAM_LIMIT = 10; // the address is already secret: only obvious spam is dropped (a plain forwarded receipt can score ~5)
const HOURLY_LIMIT = 60; // documents per member and hour by e-mail: protects against a leaked address

/** Attachments worth importing: PDF and photos; skips signatures, logos and tracking pixels. Pure (tested). */
export function receiptAttachments(list: InboundEmailJob["attachments"]) {
  return list.filter((a) => {
    const typeOk = RECEIPT_TYPES.test(a.contentType) || (a.contentType === "application/octet-stream" && RECEIPT_EXT.test(a.name));
    if (!typeOk) return false;
    if (a.contentType.startsWith("image/") && a.size != null && a.size < 20_000) return false; // logo / signature image
    return true;
  }).slice(0, 10);
}

async function download(token: string) {
  const key = process.env.BREVO_API_KEY;
  if (!key) throw new Error("BREVO_API_KEY manquante");
  const res = await fetch(`https://api.brevo.com/v3/inbound/attachments/${encodeURIComponent(token)}`, { headers: { "api-key": key }, signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`Téléchargement de la pièce jointe refusé par Brevo (${res.status})`);
  return Buffer.from(await res.arrayBuffer());
}

/** Worker side: one forwarded e-mail → one document per receipt attachment (or a PDF of the message itself). */
export async function processInboundEmail(job: InboundEmailJob) {
  if (job.spamScore != null && job.spamScore >= SPAM_LIMIT) {
    console.log(`[inbound] ${job.id}: ignored (spam score ${job.spamScore})`);
    return { imported: 0, ignored: "spam" as const };
  }
  let imported = 0;
  for (const token of job.tokens) {
    const member = await db.organizationMember.findUnique({ where: { inboundToken: token }, select: { organizationId: true, userId: true, isActive: true } });
    if (!member?.isActive) {
      console.log(`[inbound] ${job.id}: unknown or inactive address, ignored`);
      continue; // never answer: no backscatter, no confirmation that an address exists
    }
    const { organizationId: orgId, userId } = member;
    const recent = await db.document.count({ where: { organizationId: orgId, uploadedById: userId, source: "EMAIL_FORWARD", createdAt: { gt: new Date(Date.now() - 3600_000) } } });
    if (recent >= HOURLY_LIMIT) {
      await notify(orgId, [userId], { type: "inbound_email", title: "Trop de reçus envoyés par e-mail", body: `Plus de ${HOURLY_LIMIT} documents en une heure : « ${job.subject || "sans objet"} » n’a pas été importé. Réessayez plus tard ou changez d’adresse si elle a fuité.`, href: "/settings/email-forward" });
      continue;
    }

    const files: { name: string; buffer: Buffer }[] = [];
    const errors: string[] = [];
    for (const a of receiptAttachments(job.attachments)) {
      try {
        files.push({ name: a.name, buffer: await download(a.downloadToken) });
      } catch (e) {
        errors.push(`${a.name} : ${(e as Error).message}`);
      }
    }
    if (!files.length && !errors.length && job.text.trim().length >= 30) {
      // No attachment: the receipt is the message (HTML confirmation…). Keep a PDF copy of it.
      const base = (job.subject || "e-mail").replace(/[^\p{L}\p{N} _.-]+/gu, "").trim().slice(0, 80) || "e-mail";
      files.push({ name: `${base}.pdf`, buffer: await emailToPdf(job) });
    }

    for (const f of files) {
      try {
        const r = await ingestDocument({ orgId, userId, buffer: f.buffer, filename: f.name, source: "EMAIL_FORWARD" });
        if (!r.deduplicated) {
          imported++;
          await db.documentEvent.create({ data: { documentId: r.document.id, type: "email", message: `E-mail de ${job.from || "expéditeur inconnu"} — ${job.subject || "sans objet"}` } }).catch(() => undefined);
        }
      } catch (e) {
        errors.push(`${f.name} : ${e instanceof IngestError ? e.message : "erreur à l’import"}`);
        if (!(e instanceof IngestError)) console.error(`[inbound] ${job.id}: ${(e as Error).message}`);
      }
    }

    await audit({ orgId, userId, action: "document.email_received", metadata: { from: job.from, subject: job.subject, files: files.length, errors: errors.length } }).catch(() => undefined);
    if (errors.length) {
      await notify(orgId, [userId], { type: "inbound_email", title: "Reçu par e-mail : import incomplet", body: errors.slice(0, 3).join(" · "), href: "/inbox" });
    } else if (!files.length) {
      await notify(orgId, [userId], { type: "inbound_email", title: "Aucun justificatif dans l’e-mail", body: `« ${job.subject || "sans objet"} » ne contenait ni PDF ni photo de reçu.`, href: "/settings/email-forward" });
    }
  }
  return { imported };
}
