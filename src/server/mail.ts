import "server-only";
import { BRAND } from "@/lib/brand";

/**
 * Outgoing e-mail (Brevo SMTP relay in production). Configured on the server only:
 *   SMTP_URL   = smtp://<login>:<smtp-key>@smtp-relay.brevo.com:587   (never logged, never sent to the browser)
 *   MAIL_FROM  = Impekko <no-reply@impekko.com>   (domain authenticated with SPF + DKIM + DMARC)
 *   MAIL_REPLY_TO = support@impekko.com           (optional: where replies to automatic e-mails go)
 */
export function mailEnabled() {
  return !!process.env.SMTP_URL;
}

export class MailNotConfiguredError extends Error {
  constructor() {
    super("L’envoi d’e-mails n’est pas configuré sur ce serveur (SMTP_URL)");
  }
}

export type MailInput = {
  to: string;
  subject: string;
  text: string;
  html?: string;
  replyTo?: string | null;
  attachments?: { filename: string; content: Buffer; contentType: string }[];
};

type Transport = { sendMail(m: Record<string, unknown>): Promise<unknown> };
let transport: Transport | null = null;

async function getTransport(): Promise<Transport> {
  if (!process.env.SMTP_URL) throw new MailNotConfiguredError();
  if (!transport) {
    const nodemailer = await import("nodemailer");
    transport = nodemailer.createTransport(process.env.SMTP_URL) as unknown as Transport;
  }
  return transport;
}

export async function sendMail(m: MailInput) {
  const t = await getTransport();
  await t.sendMail({
    from: process.env.MAIL_FROM ?? `${BRAND.name} <no-reply@localhost>`,
    to: m.to,
    replyTo: m.replyTo ?? process.env.MAIL_REPLY_TO ?? undefined,
    subject: m.subject,
    text: m.text,
    html: m.html,
    attachments: m.attachments,
  });
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export type EmailItem = { title: string; detail?: string; status?: { label: string; tone: "ok" | "warn" | "error" }; url?: string };

/** Plain, robust HTML e-mail (inline styles, an optional list of items, one optional button) + the matching text version. */
export function emailContent(opts: { title: string; paragraphs: string[]; items?: EmailItem[]; button?: { label: string; url: string }; footnote?: string }) {
  const p = (s: string) => `<p style="margin:0 0 14px;font-size:15px;line-height:1.55;color:#1e293b">${esc(s)}</p>`;
  const button = opts.button
    ? `<p style="margin:22px 0"><a href="${esc(opts.button.url)}" style="display:inline-block;background:#5343D6;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;padding:12px 22px;border-radius:10px">${esc(opts.button.label)}</a></p>
       <p style="margin:0 0 14px;font-size:12px;line-height:1.5;color:#64748b;word-break:break-all">${esc(opts.button.url)}</p>`
    : "";
  const tones = { ok: ["#ECFDF5", "#047857"], warn: ["#FFFBEB", "#B45309"], error: ["#FEF2F2", "#B91C1C"] } as const;
  const items = opts.items?.length
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:6px 0 8px;border-top:1px solid #e2e8f0">${opts.items
        .map((i) => {
          const title = i.url ? `<a href="${esc(i.url)}" style="color:#0f172a;text-decoration:none">${esc(i.title)}</a>` : esc(i.title);
          const badge = i.status ? `<span style="display:inline-block;margin-top:4px;background:${tones[i.status.tone][0]};color:${tones[i.status.tone][1]};font-size:12px;font-weight:600;padding:2px 8px;border-radius:999px">${esc(i.status.label)}</span>` : "";
          return `<tr><td style="padding:10px 0;border-bottom:1px solid #e2e8f0"><div style="font-size:14px;font-weight:600;color:#0f172a">${title}</div>${i.detail ? `<div style="font-size:13px;line-height:1.5;color:#64748b">${esc(i.detail)}</div>` : ""}${badge}</td></tr>`;
        })
        .join("")}</table>`
    : "";
  const html = `<!doctype html><html lang="fr"><body style="margin:0;background:#f4f4f8;padding:24px 12px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:16px;padding:28px">
<tr><td>
<p style="margin:0 0 20px;font-size:22px;font-weight:700;color:#362A86;letter-spacing:-0.3px">impekko<span style="color:#10B981">.</span></p>
<h1 style="margin:0 0 16px;font-size:20px;line-height:1.3;color:#0f172a">${esc(opts.title)}</h1>
${opts.paragraphs.map(p).join("\n")}
${items}
${button}
${opts.footnote ? `<p style="margin:18px 0 0;font-size:12px;line-height:1.5;color:#64748b">${esc(opts.footnote)}</p>` : ""}
</td></tr></table>
<p style="margin:14px 0 0;font-size:11px;color:#94a3b8">${esc(BRAND.name)} · e-mail automatique</p>
</td></tr></table></body></html>`;
  const itemLines = (opts.items ?? []).flatMap((i) => [`• ${i.title}${i.status ? ` — ${i.status.label}` : ""}`, ...(i.detail ? [`  ${i.detail}`] : []), ...(i.url ? [`  ${i.url}`] : [])]);
  const text = [opts.title, "", ...opts.paragraphs.flatMap((s) => [s, ""]), ...(itemLines.length ? [...itemLines, ""] : []), ...(opts.button ? [`${opts.button.label} : ${opts.button.url}`, ""] : []), ...(opts.footnote ? [opts.footnote] : [])].join("\n");
  return { html, text };
}
