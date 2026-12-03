import "server-only";
import { db } from "../db";
import { audit } from "../audit";
import { notify } from "../notify";
import { nextNumber, reportRef } from "../expenses/service";
import { HttpError, type Ctx } from "../tenancy";
import { dec, Decimal, formatMoney } from "@/lib/money";
import type { Prisma } from "@/generated/prisma/client";
import type { ReimbursementStatus, ReportStatus } from "@/generated/prisma/enums";

/** Report statuses during which an expense is "taken" by the report. */
const ACTIVE: ReportStatus[] = ["DRAFT", "SUBMITTED", "UNDER_REVIEW", "APPROVED", "PAID"];

export const isReimbursable = (e: { isPersonal: boolean; isCompanyPaid: boolean }) => !e.isPersonal && !e.isCompanyPaid;

async function loadReport(ctx: Ctx, id: string) {
  const r = await db.expenseReport.findFirst({ where: { id, organizationId: ctx.orgId } });
  if (!r) throw new HttpError(404, "Note de frais introuvable");
  const canSeeAll = ctx.can("expense:read:all") || ctx.can("report:approve") || ctx.can("report:pay");
  if (!canSeeAll && r.ownerId !== ctx.userId) throw new HttpError(404, "Note de frais introuvable");
  return r;
}

/** Recompute totals from frozen base amounts (Decimal only). */
export async function recomputeTotals(tx: Prisma.TransactionClient, reportId: string) {
  const items = await tx.expenseReportItem.findMany({ where: { reportId }, include: { expense: { select: { baseAmount: true, isPersonal: true, isCompanyPaid: true } } } });
  let total = new Decimal(0), reimb = new Decimal(0);
  for (const i of items) {
    const a = dec(i.expense.baseAmount.toString());
    total = total.plus(a);
    if (isReimbursable(i.expense)) reimb = reimb.plus(a);
  }
  const paid = await tx.reimbursement.aggregate({ where: { reportId }, _sum: { amount: true } });
  return tx.expenseReport.update({
    where: { id: reportId },
    data: { total: total.toFixed(4), reimbursable: reimb.toFixed(4), paidAmount: dec(paid._sum.amount?.toString() ?? 0).toFixed(4) },
  });
}

/** Sets reimbursementStatus on the report's reimbursable expenses. */
async function mirrorExpenses(tx: Prisma.TransactionClient, reportId: string, status: ReimbursementStatus) {
  const items = await tx.expenseReportItem.findMany({ where: { reportId }, select: { expenseId: true } });
  await tx.expense.updateMany({
    where: { id: { in: items.map((i) => i.expenseId) }, isPersonal: false, isCompanyPaid: false },
    data: { reimbursementStatus: status },
  });
}

export async function createReport(ctx: Ctx, input: { title: string; periodStart?: string | null; periodEnd?: string | null; projectId?: string | null; comments?: string | null; expenseIds?: string[]; autoByPeriod?: boolean }) {
  if (!ctx.can("expense:write:own")) throw new HttpError(403, "Vous n’êtes pas autorisé à créer des notes de frais");
  const periodStart = input.periodStart ? new Date(`${input.periodStart}T00:00:00Z`) : null;
  const periodEnd = input.periodEnd ? new Date(`${input.periodEnd}T00:00:00Z`) : null;
  if (input.projectId) {
    const p = await db.project.findFirst({ where: { id: input.projectId, organizationId: ctx.orgId } });
    if (!p) throw new HttpError(400, "Projet inconnu");
  }
  let ids = input.expenseIds ?? [];
  if (input.autoByPeriod) {
    if (!periodStart || !periodEnd) throw new HttpError(400, "Une période est requise pour la création automatique");
    const found = await availableExpenses(ctx, { from: periodStart, to: periodEnd, projectId: input.projectId ?? undefined });
    ids = found.map((e) => e.id);
    if (!ids.length) throw new HttpError(400, "Aucune dépense non rattachée à une note de frais sur cette période");
  }
  const report = await db.$transaction(async (tx) => {
    const number = await nextNumber(tx, ctx.orgId, "report");
    const org = await tx.organization.findUniqueOrThrow({ where: { id: ctx.orgId } });
    const r = await tx.expenseReport.create({
      data: {
        number, organizationId: ctx.orgId, ownerId: ctx.userId, title: input.title.slice(0, 160), periodStart, periodEnd,
        projectId: input.projectId || null, comments: input.comments || null, currency: org.baseCurrency,
        history: { create: { userId: ctx.userId, toStatus: "DRAFT", note: "Note de frais créée" } },
      },
    });
    return r;
  });
  if (ids.length) await addExpensesToReport(ctx, report.id, ids);
  await audit({ orgId: ctx.orgId, userId: ctx.userId, action: "report.created", entityType: "ExpenseReport", entityId: report.id, metadata: { number: reportRef(report.number), expenses: ids.length } });
  return report;
}

/** Expenses of the current user that are not already in an active report. */
export async function availableExpenses(ctx: Ctx, f?: { from?: Date; to?: Date; projectId?: string; ownerId?: string }) {
  return db.expense.findMany({
    where: {
      organizationId: ctx.orgId,
      ownerId: f?.ownerId ?? ctx.userId,
      deletedAt: null,
      status: { notIn: ["ERROR"] },
      reportItems: { none: { report: { status: { in: ACTIVE } } } },
      ...(f?.from || f?.to ? { transactionDate: { ...(f.from ? { gte: f.from } : {}), ...(f.to ? { lte: f.to } : {}) } } : {}),
      ...(f?.projectId ? { projectId: f.projectId } : {}),
    },
    include: { category: { select: { name: true, color: true } }, project: { select: { name: true } }, documents: { where: { isPrimary: true }, select: { id: true, thumbnailKey: true }, take: 1 } },
    orderBy: { transactionDate: "desc" },
    take: 500,
  });
}

/** Adds expenses (owner's own, not in another active report) to a DRAFT report. */
export async function addExpensesToReport(ctx: Ctx, reportId: string, expenseIds: string[]) {
  const r = await loadReport(ctx, reportId);
  if (r.status !== "DRAFT") throw new HttpError(409, "Seules les notes de frais en brouillon peuvent être modifiées");
  if (r.ownerId !== ctx.userId) throw new HttpError(403, "Seul l’auteur de la note de frais peut la modifier");
  const unique = Array.from(new Set(expenseIds)).slice(0, 1000);
  const expenses = await db.expense.findMany({
    where: { id: { in: unique }, organizationId: ctx.orgId, ownerId: r.ownerId, deletedAt: null },
    include: { reportItems: { include: { report: { select: { id: true, status: true, number: true } } } } },
  });
  const conflicts = expenses.filter((e) => e.reportItems.some((i) => i.report.id !== reportId && ACTIVE.includes(i.report.status)));
  const ok = expenses.filter((e) => !conflicts.includes(e));
  await db.$transaction(async (tx) => {
    for (const e of ok) {
      await tx.expenseReportItem.upsert({ where: { reportId_expenseId: { reportId, expenseId: e.id } }, create: { reportId, expenseId: e.id }, update: {} });
      if (isReimbursable(e)) await tx.expense.update({ where: { id: e.id }, data: { reimbursementStatus: "IN_REPORT" } });
    }
    await recomputeTotals(tx, reportId);
  });
  return { added: ok.length, skipped: conflicts.length + (unique.length - expenses.length) };
}

export async function removeExpenseFromReport(ctx: Ctx, reportId: string, expenseId: string) {
  const r = await loadReport(ctx, reportId);
  if (r.status !== "DRAFT") throw new HttpError(409, "Seules les notes de frais en brouillon peuvent être modifiées");
  if (r.ownerId !== ctx.userId) throw new HttpError(403, "Seul l’auteur de la note de frais peut la modifier");
  await db.$transaction(async (tx) => {
    await tx.expenseReportItem.deleteMany({ where: { reportId, expenseId } });
    await tx.expense.updateMany({ where: { id: expenseId, organizationId: ctx.orgId, reimbursementStatus: "IN_REPORT" }, data: { reimbursementStatus: "PENDING" } });
    await recomputeTotals(tx, reportId);
  });
}

export async function updateReportDetails(ctx: Ctx, reportId: string, input: { title?: string; comments?: string | null }) {
  const r = await loadReport(ctx, reportId);
  if (r.status !== "DRAFT" || r.ownerId !== ctx.userId) throw new HttpError(403, "Seul l’auteur peut modifier une note de frais en brouillon");
  return db.expenseReport.update({ where: { id: r.id }, data: { title: input.title?.slice(0, 160) ?? undefined, comments: input.comments ?? undefined } });
}

export type Transition = "submit" | "start_review" | "approve" | "reject" | "request_correction" | "mark_paid" | "reopen";

async function soleOwner(ctx: Ctx) {
  const n = await db.organizationMember.count({ where: { organizationId: ctx.orgId, isActive: true } });
  return n === 1 && ctx.role === "OWNER";
}

/** All workflow transitions — permission checks, events, audit, notifications, expense mirroring. */
export async function transitionReport(ctx: Ctx, reportId: string, t: Transition, note?: string | null) {
  const r = await loadReport(ctx, reportId);
  const isOwner = r.ownerId === ctx.userId;
  const approverCheck = async () => {
    if (!ctx.can("report:approve")) throw new HttpError(403, "Vous n’êtes pas autorisé à approuver des notes de frais");
    if (isOwner && !(await soleOwner(ctx))) throw new HttpError(403, "Vous ne pouvez pas valider votre propre note de frais");
  };
  let to: ReportStatus;
  let mirror: ReimbursementStatus | null = null;
  const data: Prisma.ExpenseReportUpdateInput = {};
  switch (t) {
    case "submit": {
      if (!isOwner) throw new HttpError(403, "Seul l’auteur peut soumettre la note de frais");
      if (r.status !== "DRAFT") throw new HttpError(409, "Seuls les brouillons peuvent être soumis");
      const count = await db.expenseReportItem.count({ where: { reportId } });
      if (!count) throw new HttpError(400, "Ajoutez au moins une dépense avant de soumettre");
      const unvalidated = await db.expenseReportItem.count({ where: { reportId, expense: { status: { in: ["ERROR", "PROCESSING", "RECEIVED"] } } } });
      if (unvalidated) throw new HttpError(400, unvalidated > 1 ? `${unvalidated} dépenses sont encore en cours de traitement` : "Une dépense est encore en cours de traitement");
      to = "SUBMITTED"; data.submittedAt = new Date(); data.rejectionReason = null; break;
    }
    case "start_review":
      await approverCheck();
      if (r.status !== "SUBMITTED") throw new HttpError(409, "La note de frais n’a pas été soumise");
      to = "UNDER_REVIEW"; data.approver = { connect: { id: ctx.userId } }; break;
    case "approve":
      await approverCheck();
      if (!["SUBMITTED", "UNDER_REVIEW"].includes(r.status)) throw new HttpError(409, "La note de frais n’est pas en attente d’approbation");
      to = "APPROVED"; mirror = "APPROVED"; data.approvedAt = new Date(); data.approver = { connect: { id: ctx.userId } }; break;
    case "reject":
      await approverCheck();
      if (!["SUBMITTED", "UNDER_REVIEW"].includes(r.status)) throw new HttpError(409, "La note de frais n’est pas en attente d’approbation");
      if (!note?.trim()) throw new HttpError(400, "Un motif est requis pour refuser une note de frais");
      to = "REJECTED"; mirror = "PENDING"; data.rejectionReason = note.trim().slice(0, 1000); data.approver = { connect: { id: ctx.userId } }; break;
    case "request_correction":
      await approverCheck();
      if (!["SUBMITTED", "UNDER_REVIEW"].includes(r.status)) throw new HttpError(409, "La note de frais n’est pas en attente d’approbation");
      if (!note?.trim()) throw new HttpError(400, "Décrivez ce qui doit être corrigé");
      to = "DRAFT"; mirror = "IN_REPORT"; break;
    case "reopen":
      if (!isOwner) throw new HttpError(403, "Seul l’auteur peut rouvrir la note de frais");
      if (r.status !== "REJECTED") throw new HttpError(409, "Seules les notes de frais refusées peuvent être rouvertes");
      to = "DRAFT"; mirror = "IN_REPORT"; break;
    case "mark_paid": {
      if (!ctx.can("report:pay")) throw new HttpError(403, "Vous n’êtes pas autorisé à enregistrer des paiements");
      if (r.status !== "APPROVED") throw new HttpError(409, "Seules les notes de frais approuvées peuvent être marquées comme payées");
      const outstanding = dec(r.reimbursable.toString()).minus(dec(r.paidAmount.toString()));
      if (outstanding.gt(0)) {
        await db.reimbursement.create({ data: { organizationId: ctx.orgId, reportId, amount: outstanding.toFixed(4), currency: r.currency, paidAt: new Date(new Date().toISOString().slice(0, 10) + "T00:00:00Z"), reference: note?.slice(0, 120) || null, recordedById: ctx.userId } });
      }
      to = "PAID"; mirror = "PAID"; data.paidAt = new Date(); break;
    }
  }
  await db.$transaction(async (tx) => {
    await tx.expenseReport.update({ where: { id: reportId }, data: { ...data, status: to } });
    await tx.reportEvent.create({ data: { reportId, userId: ctx.userId, fromStatus: r.status, toStatus: to, note: note?.slice(0, 1000) || null } });
    if (to === "REJECTED") {
      // Release expenses so they can be put in another report.
      await mirrorExpenses(tx, reportId, "PENDING");
    } else if (mirror) await mirrorExpenses(tx, reportId, mirror);
    if (t === "mark_paid") {
      const items = await tx.expenseReportItem.findMany({ where: { reportId }, include: { expense: true } });
      for (const i of items) if (isReimbursable(i.expense)) await tx.expense.update({ where: { id: i.expenseId }, data: { reimbursedAmount: i.expense.baseAmount } });
    }
    await recomputeTotals(tx, reportId);
  });
  await audit({ orgId: ctx.orgId, userId: ctx.userId, action: `report.${t}`, entityType: "ExpenseReport", entityId: reportId, metadata: { from: r.status, to } });
  const titles: Record<Transition, string> = {
    submit: "soumise", start_review: "en cours de validation", approve: "approuvée", reject: "refusée", request_correction: "renvoyée pour correction", mark_paid: "payée", reopen: "rouverte",
  };
  if (!isOwner) await notify(ctx.orgId, [r.ownerId], { type: `report_${t}`, title: `Note de frais ${reportRef(r.number)} ${titles[t]}`, body: note ?? undefined, href: `/reports/${reportId}` });
  if (t === "submit") {
    const approvers = await db.organizationMember.findMany({ where: { organizationId: ctx.orgId, isActive: true, role: { in: ["OWNER", "ADMINISTRATOR", "FINANCE_MANAGER", "APPROVER"] }, userId: { not: r.ownerId } } });
    await notify(ctx.orgId, approvers.map((a) => a.userId), { type: "report_submitted", title: `Note de frais ${reportRef(r.number)} en attente d’approbation`, body: r.title, href: `/reports/${reportId}` });
  }
}

/** Partial (or full) reimbursement. Moves report to PAID when fully settled. */
export async function recordReimbursement(ctx: Ctx, reportId: string, input: { amount: string; paidAt: string; reference?: string | null }) {
  if (!ctx.can("report:pay")) throw new HttpError(403, "Vous n’êtes pas autorisé à enregistrer des paiements");
  const r = await loadReport(ctx, reportId);
  if (!["APPROVED", "PAID"].includes(r.status)) throw new HttpError(409, "Les paiements ne peuvent être enregistrés que sur des notes de frais approuvées");
  const amount = dec(input.amount);
  if (amount.lte(0)) throw new HttpError(400, "Le montant doit être positif");
  const outstanding = dec(r.reimbursable.toString()).minus(dec(r.paidAmount.toString()));
  if (amount.gt(outstanding.plus(0.005))) throw new HttpError(400, `Le montant dépasse le solde restant dû (${formatMoney(outstanding.toFixed(4), r.currency)})`);
  const fully = amount.gte(outstanding.minus(0.005));
  await db.$transaction(async (tx) => {
    await tx.reimbursement.create({ data: { organizationId: ctx.orgId, reportId, amount: amount.toFixed(4), currency: r.currency, paidAt: new Date(`${input.paidAt}T00:00:00Z`), reference: input.reference?.slice(0, 120) || null, recordedById: ctx.userId } });
    await recomputeTotals(tx, reportId);
    if (fully) {
      await tx.expenseReport.update({ where: { id: reportId }, data: { status: "PAID", paidAt: new Date() } });
      await tx.reportEvent.create({ data: { reportId, userId: ctx.userId, fromStatus: r.status, toStatus: "PAID", note: `Paiement de ${formatMoney(amount.toFixed(4), r.currency)}${input.reference ? ` (${input.reference})` : ""}` } });
      await mirrorExpenses(tx, reportId, "PAID");
      const items = await tx.expenseReportItem.findMany({ where: { reportId }, include: { expense: true } });
      for (const i of items) if (isReimbursable(i.expense)) await tx.expense.update({ where: { id: i.expenseId }, data: { reimbursedAmount: i.expense.baseAmount } });
    } else {
      await tx.reportEvent.create({ data: { reportId, userId: ctx.userId, fromStatus: r.status, toStatus: r.status, note: `Paiement partiel de ${formatMoney(amount.toFixed(4), r.currency)}${input.reference ? ` (${input.reference})` : ""}` } });
      await mirrorExpenses(tx, reportId, "PARTIALLY_PAID");
    }
  });
  await audit({ orgId: ctx.orgId, userId: ctx.userId, action: "report.reimbursement_recorded", entityType: "ExpenseReport", entityId: reportId, metadata: { amount: amount.toFixed(2), currency: r.currency, fully } });
  await notify(ctx.orgId, [r.ownerId], { type: "reimbursement", title: `Remboursement enregistré : ${formatMoney(amount.toFixed(4), r.currency)}`, body: `${reportRef(r.number)} — ${r.title}`, href: `/reports/${reportId}` });
}

export async function addReportComment(ctx: Ctx, reportId: string, note: string) {
  const r = await loadReport(ctx, reportId);
  if (!note.trim()) throw new HttpError(400, "Le commentaire est vide");
  await db.reportEvent.create({ data: { reportId, userId: ctx.userId, fromStatus: r.status, toStatus: r.status, note: note.trim().slice(0, 2000) } });
}

export async function deleteDraftReport(ctx: Ctx, reportId: string) {
  const r = await loadReport(ctx, reportId);
  if (r.status !== "DRAFT" || r.ownerId !== ctx.userId) throw new HttpError(403, "Seul l’auteur peut supprimer une note de frais en brouillon");
  await db.$transaction(async (tx) => {
    const items = await tx.expenseReportItem.findMany({ where: { reportId } });
    await tx.expense.updateMany({ where: { id: { in: items.map((i) => i.expenseId) }, reimbursementStatus: "IN_REPORT" }, data: { reimbursementStatus: "PENDING" } });
    await tx.expenseReport.delete({ where: { id: reportId } });
  });
  await audit({ orgId: ctx.orgId, userId: ctx.userId, action: "report.deleted", entityType: "ExpenseReport", entityId: reportId });
}

/** Full report with everything needed for display & PDF. */
export async function getReportDetail(ctx: Ctx, reportId: string) {
  await loadReport(ctx, reportId);
  return db.expenseReport.findUniqueOrThrow({
    where: { id: reportId },
    include: {
      owner: { select: { id: true, name: true, email: true } },
      approver: { select: { id: true, name: true } },
      project: { select: { id: true, name: true } },
      organization: { select: { name: true, baseCurrency: true, address: true, logoUrl: true } },
      reimbursements: { orderBy: { paidAt: "asc" } },
      history: { orderBy: { createdAt: "asc" } },
      items: {
        orderBy: { expense: { transactionDate: "asc" } },
        include: {
          expense: {
            include: {
              category: { select: { name: true, color: true, accountCode: true } },
              project: { select: { name: true } },
              documents: { where: { isPrimary: true }, select: { id: true, mimeType: true, storageKey: true, optimizedKey: true, thumbnailKey: true, originalFilename: true } },
            },
          },
        },
      },
    },
  });
}
export type ReportDetail = Awaited<ReturnType<typeof getReportDetail>>;
