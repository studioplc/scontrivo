import "server-only";
import { db } from "../db";
import { storage } from "../storage";
import { audit } from "../audit";
import { HttpError, canWriteExpense, type Ctx } from "../tenancy";
import { recomputeTotals } from "../reports/service";
import { reportRef } from "../expenses/service";
import type { ReportStatus } from "@/generated/prisma/enums";

/**
 * Single deletion path for documents and expenses, used by the inbox and the expense page.
 *
 * Rules:
 * - Deleting a document that carries an expense (primary document) deletes the expense and all its pages.
 *   Deleting a secondary page only removes that page; the expense stays.
 * - Deleting an expense deletes all its documents.
 * - Expenses are soft-deleted (number and audit trail kept, excluded from every list, total, export and
 *   analysis). Documents are hard-deleted and their files (original, optimised, thumbnail, page images)
 *   are removed from storage. Backups keep them until they expire.
 * - Expenses in a draft or rejected expense report are removed from it and its totals are recomputed.
 *   Reports that are submitted, under review, approved or paid are never changed: deletion is refused.
 * - Validated expenses need an explicit confirmation.
 * - Open duplicate suspicions involving a deleted expense are closed; the other expense goes back to review.
 * - The AI extraction cache of a file is dropped once no document anywhere still has that file.
 */

export const EDITABLE_REPORT: ReportStatus[] = ["DRAFT", "REJECTED"];

const REPORT_STATUS_LABEL: Record<ReportStatus, string> = {
  DRAFT: "en brouillon",
  SUBMITTED: "soumise",
  UNDER_REVIEW: "en cours de validation",
  APPROVED: "approuvée",
  REJECTED: "refusée",
  PAID: "payée",
};

export type DeletionImpact = {
  documents: number;
  files: number;
  bytes: number;
  expenses: number;
  validated: number;
  /** Reports the expenses will be removed from (totals recomputed). */
  reports: { ref: string; title: string; status: string }[];
  /** Reports that block the deletion. */
  blocked: { ref: string; title: string; status: string }[];
  duplicates: number;
};

type Input = { documentIds?: string[]; expenseIds?: string[] };

async function plan(ctx: Ctx, input: Input) {
  const picked = input.documentIds?.length
    ? await db.document.findMany({ where: { id: { in: input.documentIds }, organizationId: ctx.orgId }, include: { expense: true } })
    : [];
  if (input.documentIds?.length && picked.length !== new Set(input.documentIds).size) throw new HttpError(404, "Document introuvable");
  for (const d of picked) {
    const owner = d.expense?.ownerId ?? d.uploadedById ?? "";
    if (!canWriteExpense(ctx, owner)) throw new HttpError(403, "Vous ne pouvez supprimer que vos propres documents");
  }

  const expenseIds = new Set<string>(input.expenseIds ?? []);
  for (const d of picked) if (d.expenseId && d.isPrimary) expenseIds.add(d.expenseId);

  const expenses = expenseIds.size
    ? await db.expense.findMany({ where: { id: { in: [...expenseIds] }, organizationId: ctx.orgId, deletedAt: null } })
    : [];
  if (input.expenseIds?.some((id) => !expenses.some((e) => e.id === id))) throw new HttpError(404, "Dépense introuvable");
  for (const e of expenses) if (!canWriteExpense(ctx, e.ownerId)) throw new HttpError(403, "Vous ne pouvez supprimer que vos propres dépenses");
  const liveExpenseIds = expenses.map((e) => e.id);

  const attached = liveExpenseIds.length ? await db.document.findMany({ where: { expenseId: { in: liveExpenseIds }, organizationId: ctx.orgId } }) : [];
  const docs = new Map([...picked, ...attached].map((d) => [d.id, d]));
  const pages = docs.size ? await db.documentPage.findMany({ where: { documentId: { in: [...docs.keys()] }, imageKey: { not: null } }, select: { imageKey: true } }) : [];
  const keys = new Set<string>();
  for (const d of docs.values()) for (const k of [d.storageKey, d.optimizedKey, d.thumbnailKey]) if (k) keys.add(k);
  for (const p of pages) if (p.imageKey) keys.add(p.imageKey);

  const items = liveExpenseIds.length
    ? await db.expenseReportItem.findMany({ where: { expenseId: { in: liveExpenseIds } }, include: { report: { select: { id: true, number: true, title: true, status: true } } } })
    : [];
  const reportsById = new Map(items.map((i) => [i.report.id, i.report]));
  const toInfo = (r: { number: number; title: string; status: ReportStatus }) => ({ ref: reportRef(r.number), title: r.title, status: REPORT_STATUS_LABEL[r.status] });
  const editable = [...reportsById.values()].filter((r) => EDITABLE_REPORT.includes(r.status));
  const blocked = [...reportsById.values()].filter((r) => !EDITABLE_REPORT.includes(r.status));

  const duplicates = liveExpenseIds.length
    ? await db.duplicateCandidate.findMany({ where: { organizationId: ctx.orgId, resolution: "OPEN", OR: [{ expenseAId: { in: liveExpenseIds } }, { expenseBId: { in: liveExpenseIds } }] } })
    : [];

  const impact: DeletionImpact = {
    documents: docs.size,
    files: keys.size,
    bytes: [...docs.values()].reduce((s, d) => s + d.sizeBytes, 0),
    expenses: expenses.length,
    validated: expenses.filter((e) => e.status === "VALIDATED").length,
    reports: editable.map(toInfo),
    blocked: blocked.map(toInfo),
    duplicates: duplicates.length,
  };
  return { impact, docs: [...docs.values()], expenses, keys, editableReportIds: editable.map((r) => r.id), duplicates };
}

export async function previewDeletion(ctx: Ctx, input: Input): Promise<DeletionImpact> {
  if (!ctx.can("expense:delete")) throw new HttpError(403, "Vous n'avez pas l'autorisation de supprimer");
  return (await plan(ctx, input)).impact;
}

export async function deleteWithConsequences(ctx: Ctx, input: Input, opts: { confirmValidated?: boolean } = {}) {
  if (!ctx.can("expense:delete")) throw new HttpError(403, "Vous n'avez pas l'autorisation de supprimer");
  const p = await plan(ctx, input);
  if (p.impact.blocked.length) {
    const list = p.impact.blocked.map((r) => `${r.ref} « ${r.title} » (${r.status})`).join(", ");
    throw new HttpError(409, `Suppression impossible : la dépense figure dans ${p.impact.blocked.length > 1 ? "les notes de frais" : "la note de frais"} ${list}. Une note soumise, approuvée ou payée ne peut pas être modifiée — demandez son refus pour la corriger.`);
  }
  if (p.impact.validated && !opts.confirmValidated) throw new HttpError(409, "Cette sélection contient des dépenses validées : confirmez explicitement leur suppression.");
  if (!p.docs.length && !p.expenses.length) return p.impact;

  const expenseIds = p.expenses.map((e) => e.id);
  const docIds = p.docs.map((d) => d.id);
  const now = new Date();

  await db.$transaction(async (tx) => {
    if (expenseIds.length) {
      await tx.expenseReportItem.deleteMany({ where: { expenseId: { in: expenseIds }, reportId: { in: p.editableReportIds } } });
      for (const reportId of p.editableReportIds) await recomputeTotals(tx, reportId);

      // Close open duplicate suspicions; the surviving expense goes back to normal review.
      for (const c of p.duplicates) {
        await tx.duplicateCandidate.update({ where: { id: c.id }, data: { resolution: "CONFIRMED_DUPLICATE", resolvedById: ctx.userId, resolvedAt: now } });
        const other = expenseIds.includes(c.expenseAId) ? c.expenseBId : c.expenseAId;
        if (expenseIds.includes(other)) continue;
        const stillOpen = await tx.duplicateCandidate.count({ where: { resolution: "OPEN", OR: [{ expenseAId: other }, { expenseBId: other }] } });
        if (!stillOpen) {
          await tx.expense.updateMany({ where: { id: other, status: "DUPLICATE_SUSPECTED" }, data: { status: "NEEDS_REVIEW" } });
          await tx.document.updateMany({ where: { expenseId: other, status: "DUPLICATE_SUSPECTED" }, data: { status: "NEEDS_REVIEW" } });
        }
      }

      for (const e of p.expenses) {
        await tx.expense.update({
          where: { id: e.id },
          data: {
            deletedAt: now,
            reimbursementStatus: e.reimbursementStatus === "IN_REPORT" ? "PENDING" : e.reimbursementStatus,
            revisions: { create: { source: "user", userId: ctx.userId, changes: { deleted: { from: null, to: "Supprimée avec ses documents" } } } },
          },
        });
      }
    }
    // Secondary pages whose expense survives: nothing else to update. Pages/extractions/events/jobs cascade.
    await tx.document.deleteMany({ where: { id: { in: docIds }, organizationId: ctx.orgId } });
  });

  // Files: delete only keys no remaining document still points to.
  const keys = [...p.keys];
  if (keys.length) {
    const still = await db.document.findMany({
      where: { OR: [{ storageKey: { in: keys } }, { optimizedKey: { in: keys } }, { thumbnailKey: { in: keys } }] },
      select: { storageKey: true, optimizedKey: true, thumbnailKey: true },
    });
    const stillPages = await db.documentPage.findMany({ where: { imageKey: { in: keys } }, select: { imageKey: true } });
    const used = new Set([...still.flatMap((d) => [d.storageKey, d.optimizedKey, d.thumbnailKey]), ...stillPages.map((x) => x.imageKey)]);
    const store = storage();
    for (const k of keys) if (!used.has(k)) await store.delete(k).catch(() => undefined);
  }

  // Extraction cache is keyed by file hash and shared: drop it once no document has the file any more.
  for (const sha of new Set(p.docs.map((d) => d.sha256))) {
    if (!(await db.document.count({ where: { sha256: sha } }))) await db.extractionCache.deleteMany({ where: { sha256: sha } });
  }

  await audit({
    orgId: ctx.orgId,
    userId: ctx.userId,
    action: "document.delete",
    metadata: {
      documentIds: docIds,
      expenseIds,
      files: p.impact.files,
      bytes: p.impact.bytes,
      validated: p.impact.validated,
      reports: p.impact.reports.map((r) => r.ref),
      duplicatesClosed: p.impact.duplicates,
    },
  });
  for (const e of p.expenses) await audit({ orgId: ctx.orgId, userId: ctx.userId, action: "expense.delete", entityType: "Expense", entityId: e.id, metadata: { validated: e.status === "VALIDATED", documents: p.docs.filter((d) => d.expenseId === e.id).length } });
  return p.impact;
}
