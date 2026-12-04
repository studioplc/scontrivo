import "server-only";
import { audit } from "../audit";
import { reportRef } from "../expenses/service";
import { HttpError, type Ctx } from "../tenancy";
import { buildExpensesPdf, frAmount, frDate } from "./pdf";
import { getReportDetail } from "./service";
import { loadExportExpenses } from "../exports/rows";
import { toXlsx } from "../exports/formats";
import { DEFAULT_COLUMNS } from "../exports/columns";
import { dec } from "@/lib/money";

const fmt = (v: { toString(): string }, c: string) => `${frAmount(v, c)} ${c}`;

const STATUS_FR: Record<string, string> = { DRAFT: "Brouillon", SUBMITTED: "Soumise", APPROVED: "Approuvée", REJECTED: "Refusée", UNDER_REVIEW: "En cours de validation", PAID: "Payée" };

export function reportFileBase(r: { number: number; title: string }) {
  return `${reportRef(r.number)}_${r.title.normalize("NFKD").replace(/[^\w]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "note-de-frais"}`;
}

export async function reportPdf(ctx: Ctx, reportId: string, includeReceipts = true) {
  const r = await getReportDetail(ctx, reportId);
  const outstanding = dec(r.reimbursable.toString()).minus(dec(r.paidAmount.toString()));
  const period = r.periodStart || r.periodEnd ? `${r.periodStart ? frDate(r.periodStart) : "…"} – ${r.periodEnd ? frDate(r.periodEnd) : "…"}` : "—";
  const buffer = await buildExpensesPdf({
    orgName: r.organization.name,
    title: r.title,
    reference: reportRef(r.number),
    baseCurrency: r.currency,
    meta: [
      ["Collaborateur", `${r.owner.name} <${r.owner.email}>`],
      ["Période", period],
      ["Projet", r.project?.name ?? "—"],
      ["Statut", STATUS_FR[r.status] ?? r.status.replace("_", " ")],
      ["Soumise le", r.submittedAt ? frDate(r.submittedAt) : "—"],
      ["Approuvée le", r.approvedAt ? `${frDate(r.approvedAt)}${r.approver ? ` par ${r.approver.name}` : ""}` : "—"],
      ["Dépenses", String(r.items.length)],
      ...(r.comments ? ([["Commentaires", r.comments]] as [string, string][]) : []),
    ],
    expenses: r.items.map((i) => i.expense),
    totals: [
      { label: "Total des dépenses", value: fmt(r.total, r.currency) },
      { label: "Non remboursable (personnelle / payée par l’entreprise)", value: fmt(dec(r.total.toString()).minus(dec(r.reimbursable.toString())), r.currency) },
      { label: "Déjà remboursé", value: fmt(r.paidAmount, r.currency) },
      { label: "Montant dû au collaborateur", value: fmt(outstanding, r.currency), strong: true },
    ],
    includeReceipts,
  });
  await audit({ orgId: ctx.orgId, userId: ctx.userId, action: "report.exported", entityType: "ExpenseReport", entityId: reportId, metadata: { format: "pdf", includeReceipts } });
  return { buffer, filename: `${reportFileBase(r)}.pdf`, report: r };
}

export async function reportXlsx(ctx: Ctx, reportId: string) {
  const r = await getReportDetail(ctx, reportId);
  const rows = await loadExportExpenses({ id: { in: r.items.map((i) => i.expenseId) }, organizationId: ctx.orgId });
  const buffer = await toXlsx(rows, DEFAULT_COLUMNS, r.currency, `${reportRef(r.number)} — ${r.title}`);
  await audit({ orgId: ctx.orgId, userId: ctx.userId, action: "report.exported", entityType: "ExpenseReport", entityId: reportId, metadata: { format: "xlsx" } });
  return { buffer, filename: `${reportFileBase(r)}.xlsx` };
}

/** Explicit user action only. */
export async function emailReport(ctx: Ctx, reportId: string, to: string, message?: string | null) {
  if (!process.env.SMTP_URL) throw new HttpError(400, "L’envoi d’e-mails n’est pas configuré sur ce serveur (SMTP_URL)");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) throw new HttpError(400, "Adresse e-mail invalide");
  const { buffer, filename, report } = await reportPdf(ctx, reportId, true);
  if (buffer.length > 20 * 1024 * 1024) throw new HttpError(400, "Le PDF est trop volumineux pour être envoyé par e-mail (plus de 20 Mo). Téléchargez-le plutôt.");
  const nodemailer = await import("nodemailer");
  const transport = nodemailer.createTransport(process.env.SMTP_URL);
  await transport.sendMail({
    from: process.env.MAIL_FROM ?? "DolceBazar <no-reply@localhost>",
    to,
    replyTo: ctx.user.email,
    subject: `Note de frais ${reportRef(report.number)} — ${report.title}`,
    text: `${message ? message + "\n\n" : ""}Bonjour,\n\nVeuillez trouver ci-joint la note de frais ${reportRef(report.number)} de ${report.owner.name}.\n\nTotal : ${fmt(report.total, report.currency)}\n\nCordialement,\nDolceBazar`,
    attachments: [{ filename, content: buffer, contentType: "application/pdf" }],
  });
  await audit({ orgId: ctx.orgId, userId: ctx.userId, action: "report.emailed", entityType: "ExpenseReport", entityId: reportId, metadata: { to } });
}
