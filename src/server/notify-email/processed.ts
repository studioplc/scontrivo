import "server-only";
import type { AnalysisStatus, DocumentSource, ValidationStatus } from "@/generated/prisma/enums";
import { db } from "../db";
import { emailContent, mailEnabled, sendMail, type EmailItem } from "../mail";
import { formatMoney } from "@/lib/money";
import { formatDate } from "@/lib/utils";

/**
 * "Your receipts have been processed" e-mail. One e-mail per batch: the worker waits until none of the
 * member's receipts is still being analysed (a batch of 10 tickets = one e-mail), then lists every receipt
 * processed since the last e-mail, how it reached Impekko, and a link to check / validate it.
 * Off with Settings › Notifications › E-mail (UserSettings.notifyEmail).
 */

const WAIT_WHILE_BUSY_MS = 20 * 60_000; // a receipt stuck in analysis for longer does not hold the e-mail back
const LOOKBACK_MS = 48 * 3600_000;
const MAX_ITEMS = 25;

export type ProcessedDoc = {
  id: string;
  source: DocumentSource;
  status: AnalysisStatus;
  originalFilename: string;
  errorMessage: string | null;
  emailInfo: string | null; // DocumentEvent "email": « E-mail de X — subject »
  expense: { id: string; merchantName: string | null; transactionDate: Date; total: unknown; currency: string; validationStatus: ValidationStatus } | null;
};

const SOURCE_LABEL: Record<DocumentSource, string> = {
  CAMERA: "Photo prise avec l’application",
  GALLERY: "Photo importée depuis le téléphone",
  UPLOAD: "Fichier importé sur le site",
  GMAIL: "Importé depuis Gmail",
  EMAIL_FORWARD: "Transféré par e-mail",
  GOOGLE_DRIVE: "Importé depuis Google Drive",
  DEMO: "Exemple",
};

export function statusOf(d: ProcessedDoc): NonNullable<EmailItem["status"]> & { key: "ok" | "check" | "duplicate" | "error" } {
  if (d.status === "ERROR") return { key: "error", label: "Échec de l’analyse", tone: "error" };
  if (d.status === "DUPLICATE_SUSPECTED" || d.expense?.validationStatus === "DUPLICATE_DETECTED") return { key: "duplicate", label: "Doublon possible", tone: "warn" };
  if (d.expense?.validationStatus === "AUTO_VALIDATED") return { key: "ok", label: "Validé automatiquement", tone: "ok" };
  if (d.status === "VALIDATED" || d.expense?.validationStatus === "MANUALLY_VALIDATED") return { key: "ok", label: "Validé", tone: "ok" };
  return { key: "check", label: "À vérifier", tone: "warn" };
}

export function sourceOf(d: ProcessedDoc) {
  if (d.source === "EMAIL_FORWARD" && d.emailInfo) return `Transféré par ${d.emailInfo.replace(/^E-mail de /, "e-mail de ")}`;
  return SOURCE_LABEL[d.source];
}

/** Subject, intro and items of the e-mail. Pure (tested). */
export function buildProcessedEmail(docs: ProcessedDoc[], appUrl: string) {
  const n = docs.length;
  const statuses = docs.map(statusOf);
  const toCheck = statuses.filter((s) => s.key !== "ok").length;
  const ok = n - toCheck;
  const plural = (k: number, one: string, many: string) => `${k} ${k > 1 ? many : one}`;
  const subject =
    n === 1
      ? toCheck ? "Votre justificatif a été traité — à vérifier" : "Votre justificatif a été traité et validé"
      : `${plural(n, "justificatif traité", "justificatifs traités")}${toCheck ? ` — ${toCheck} à vérifier` : ", tous validés"}`;
  const summary =
    n === 1
      ? toCheck ? "L’IA a lu votre justificatif. Jetez-y un œil pour le valider." : "L’IA a lu votre justificatif et l’a validé automatiquement."
      : `L’IA a traité vos ${n} justificatifs : ${[ok ? plural(ok, "validé automatiquement", "validés automatiquement") : null, toCheck ? `${toCheck} à vérifier` : null].filter(Boolean).join(", ")}.`;

  const items: EmailItem[] = docs.slice(0, MAX_ITEMS).map((d, i) => {
    const e = d.expense;
    const title = e?.merchantName?.trim() || d.originalFilename;
    const facts = [
      e ? formatDate(e.transactionDate) : null,
      e ? formatMoney(e.total as never, e.currency) : null,
      sourceOf(d),
      d.status === "ERROR" && d.errorMessage ? d.errorMessage.slice(0, 120) : null,
    ].filter(Boolean);
    const url = e ? `${appUrl}/expenses/${e.id}` : `${appUrl}/inbox?tab=${d.status === "ERROR" ? "errors" : "attention"}`;
    return { title, detail: facts.join(" · "), status: statuses[i], url };
  });
  const more = n > MAX_ITEMS ? [`… et ${n - MAX_ITEMS} autre${n - MAX_ITEMS > 1 ? "s" : ""}, visibles sur le site.`] : [];
  const button = toCheck
    ? { label: "Vérifier et valider", url: `${appUrl}/inbox?tab=attention` }
    : { label: "Voir mes dépenses", url: `${appUrl}/expenses` };
  return { subject, title: n === 1 ? "Justificatif traité" : "Justificatifs traités", paragraphs: [summary], items, more, button };
}

type Outcome = { sent: number } | { wait: true } | { skipped: string };

/** Worker side. Returns { wait: true } when receipts are still being analysed: the caller re-schedules. */
export async function sendProcessedEmail(orgId: string, userId: string, now = new Date()): Promise<Outcome> {
  if (!mailEnabled()) return { skipped: "mail not configured" };
  const [settings, member] = await Promise.all([
    db.userSettings.findUnique({ where: { userId }, select: { notifyEmail: true } }),
    db.organizationMember.findFirst({ where: { organizationId: orgId, userId, isActive: true }, select: { user: { select: { email: true, name: true } } } }),
  ]);
  if (settings && !settings.notifyEmail) return { skipped: "disabled by user" };
  if (!member?.user.email) return { skipped: "no active member" };

  const base = { organizationId: orgId, uploadedById: userId, isPrimary: true, source: { not: "DEMO" as const } };
  const busy = await db.document.findFirst({
    where: { ...base, status: { in: ["RECEIVED", "PROCESSING"] }, createdAt: { gt: new Date(now.getTime() - WAIT_WHILE_BUSY_MS) } },
    select: { id: true },
  });
  if (busy) return { wait: true };

  const rows = await db.document.findMany({
    where: { ...base, processedEmailAt: null, processingFinishedAt: { not: null }, status: { notIn: ["RECEIVED", "PROCESSING"] }, createdAt: { gt: new Date(now.getTime() - LOOKBACK_MS) } },
    orderBy: { createdAt: "asc" },
    select: {
      id: true, source: true, status: true, originalFilename: true, errorMessage: true,
      events: { where: { type: "email" }, select: { message: true }, take: 1 },
      expense: { select: { id: true, merchantName: true, transactionDate: true, total: true, currency: true, validationStatus: true } },
    },
  });
  if (!rows.length) return { skipped: "nothing new" };

  const docs: ProcessedDoc[] = rows.map(({ events, ...d }) => ({ ...d, emailInfo: events[0]?.message ?? null }));
  const appUrl = (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
  const e = buildProcessedEmail(docs, appUrl);
  const { html, text } = emailContent({
    title: e.title,
    paragraphs: e.paragraphs,
    items: e.items,
    button: e.button,
    footnote: [...e.more, `Vous recevez cet e-mail quand vos justificatifs ont été traités. Pour ne plus le recevoir : ${appUrl}/settings/notifications`].join(" "),
  });
  await sendMail({ to: member.user.email, subject: e.subject, text, html });
  await db.document.updateMany({ where: { id: { in: docs.map((d) => d.id) } }, data: { processedEmailAt: now } });
  return { sent: docs.length };
}
