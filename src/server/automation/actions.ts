"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { db } from "../db";
import { requireContext, HttpError, canWriteExpense } from "../tenancy";
import { action } from "../api";
import { audit } from "../audit";
import { updateExpense } from "../expenses/service";
import { ackCode, decideExpense } from "./pipeline";

const amount = z.preprocess((v) => (typeof v === "string" ? v.replace(/\s/g, "").replace(",", ".") : v), z.string().regex(/^-?\d+(\.\d{1,4})?$/, "Montant invalide"));
const Fix = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("currency"), value: z.string().regex(/^[A-Z]{3}$/, "Devise invalide") }),
  z.object({ kind: z.literal("total"), value: amount }),
  z.object({ kind: z.literal("date"), value: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date invalide") }),
  z.object({ kind: z.literal("merchant"), value: z.string().trim().min(1, "Indiquez le fournisseur").max(120) }),
  z.object({ kind: z.literal("category"), value: z.string().uuid() }),
  z.object({ kind: z.literal("rate"), manualRate: z.preprocess((v) => (typeof v === "string" && v ? v.replace(",", ".") : null), z.string().regex(/^\d+(\.\d{1,10})?$/, "Taux invalide").nullable()), bankDebitAmount: amount.nullable().optional() }),
  z.object({ kind: z.literal("ack"), code: z.string().regex(/^[a-z_]{2,40}$/) }),
  z.object({ kind: z.literal("keep_duplicate"), candidateId: z.string().uuid() }),
  z.object({ kind: z.literal("mark_duplicate"), candidateId: z.string().uuid() }),
]);
export type IssueFix = z.input<typeof Fix>;

/** Field confirmed by a human (counts as certain in the engine), even when the value itself is unchanged. */
const CONFIRMS: Record<string, string> = { currency: "currency", total: "total", date: "transactionDate", merchant: "merchantName", category: "categoryId", rate: "fx" };

/**
 * Applies one targeted correction (pick a currency, pick a total, keep both duplicates…), then re-runs the
 * validation engine as "human reviewed": if nothing else is pending, the expense is validated in the same step.
 * Never deletes anything: a duplicate is set aside (soft delete) with its documents kept for audit.
 */
export async function resolveIssue(expenseId: string, input: IssueFix) {
  return action(async () => {
    const ctx = await requireContext("expense:write:own");
    const e = await db.expense.findFirst({ where: { id: z.string().uuid().parse(expenseId), organizationId: ctx.orgId, deletedAt: null } });
    if (!e) throw new HttpError(404, "Dépense introuvable");
    if (!canWriteExpense(ctx, e.ownerId)) throw new HttpError(403, "Vous ne pouvez pas modifier cette dépense");
    if (e.status === "VALIDATED") throw new Error("Cette dépense est déjà validée");
    const fix = Fix.parse(input);

    if (fix.kind === "keep_duplicate" || fix.kind === "mark_duplicate") {
      const c = await db.duplicateCandidate.findFirst({ where: { id: fix.candidateId, organizationId: ctx.orgId, OR: [{ expenseAId: e.id }, { expenseBId: e.id }] } });
      if (!c) throw new HttpError(404, "Doublon introuvable");
      const otherId = c.expenseAId === e.id ? c.expenseBId : c.expenseAId;
      await db.duplicateCandidate.update({ where: { id: c.id }, data: { resolution: fix.kind === "keep_duplicate" ? "KEPT_BOTH" : "CONFIRMED_DUPLICATE", resolvedById: ctx.userId, resolvedAt: new Date() } });
      await audit({ orgId: ctx.orgId, userId: ctx.userId, action: "duplicate.resolve", entityType: "DuplicateCandidate", entityId: c.id, metadata: { resolution: fix.kind, expenseId: e.id } });
      if (fix.kind === "mark_duplicate") {
        await db.$transaction([
          db.expense.update({ where: { id: e.id }, data: { deletedAt: new Date(), validationStatus: "DUPLICATE_DETECTED", status: "DUPLICATE_SUSPECTED", revisions: { create: { source: "user", userId: ctx.userId, changes: { deleted: { from: null, to: "Marquée comme doublon" } } } } } }),
          db.document.updateMany({ where: { expenseId: e.id }, data: { duplicateOfExpenseId: otherId, status: "DUPLICATE_SUSPECTED", processingStage: "COMPLETED" } }),
        ]);
        // the other copy may have been waiting only on this duplicate
        const other = await db.expense.findUnique({ where: { id: otherId }, select: { status: true, deletedAt: true } });
        if (other && !other.deletedAt && other.status !== "VALIDATED") await decideExpense(ctx.orgId, otherId, { userId: ctx.userId });
        revalidatePath("/inbox");
        return { decision: "DUPLICATE_DETECTED", remaining: 0 };
      }
    } else if (fix.kind === "ack") {
      await db.expense.update({ where: { id: e.id }, data: { manualOverrides: { set: [...new Set([...e.manualOverrides, ackCode(fix.code)])] } } });
    } else {
      if (fix.kind === "category") {
        const ok = await db.category.count({ where: { id: fix.value, organizationId: ctx.orgId } });
        if (!ok) throw new HttpError(400, "Catégorie invalide");
      }
      const patch =
        fix.kind === "currency" ? { currency: fix.value }
        : fix.kind === "total" ? { total: fix.value }
        : fix.kind === "date" ? { transactionDate: fix.value }
        : fix.kind === "merchant" ? { merchantName: fix.value }
        : fix.kind === "category" ? { categoryId: fix.value }
        : { manualRate: fix.manualRate, bankDebitAmount: fix.bankDebitAmount ?? null };
      if (fix.kind === "rate" && !fix.manualRate && !fix.bankDebitAmount) throw new Error("Saisissez le taux ou le montant débité");
      await updateExpense(ctx.orgId, ctx.userId, e.id, patch);
      const fresh = await db.expense.findUniqueOrThrow({ where: { id: e.id }, select: { manualOverrides: true } });
      await db.expense.update({ where: { id: e.id }, data: { manualOverrides: { set: [...new Set([...fresh.manualOverrides, CONFIRMS[fix.kind]])] } } });
    }

    const { result } = await decideExpense(ctx.orgId, e.id, { humanReviewed: true, userId: ctx.userId });
    revalidatePath(`/expenses/${e.id}`);
    revalidatePath("/inbox");
    return { decision: result.decision, remaining: result.issues.filter((i) => i.severity !== "info").length };
  });
}
