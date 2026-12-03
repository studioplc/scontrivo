import "server-only";
import { db } from "../db";
import type { Ctx } from "../tenancy";
import { dec } from "@/lib/money";
import { nextNumber } from "../expenses/service";

/** Creates a DRAFT report from a confirmed assistant proposal. Only the user's own, not-yet-reported expenses are included. */
export async function createDraftReport(ctx: Ctx, input: { title: string; expenseIds: string[] }) {
  const expenses = await db.expense.findMany({
    where: { organizationId: ctx.orgId, ownerId: ctx.userId, deletedAt: null, id: { in: input.expenseIds }, reportItems: { none: {} } },
    select: { id: true, baseAmount: true, transactionDate: true, reimbursementStatus: true },
  });
  if (!expenses.length) throw new Error("Ces dépenses figurent déjà dans une note de frais ou ne vous appartiennent pas");
  const dates = expenses.map((e) => e.transactionDate.getTime());
  const total = expenses.reduce((a, e) => a.plus(dec(e.baseAmount.toString())), dec(0));
  const reimbursable = expenses.filter((e) => e.reimbursementStatus !== "NOT_REIMBURSABLE").reduce((a, e) => a.plus(dec(e.baseAmount.toString())), dec(0));
  return db.$transaction(async (tx) => {
    const number = await nextNumber(tx, ctx.orgId, "report");
    const report = await tx.expenseReport.create({
      data: {
        number, organizationId: ctx.orgId, ownerId: ctx.userId, title: input.title.slice(0, 120), currency: ctx.org.baseCurrency,
        periodStart: new Date(Math.min(...dates)), periodEnd: new Date(Math.max(...dates)),
        total: total.toFixed(2), reimbursable: reimbursable.toFixed(2), status: "DRAFT",
        items: { create: expenses.map((e) => ({ expenseId: e.id })) },
        history: { create: { userId: ctx.userId, toStatus: "DRAFT", note: "Créée à partir d’une proposition de l’assistant IA" } },
      },
    });
    await tx.expense.updateMany({ where: { id: { in: expenses.map((e) => e.id) }, reimbursementStatus: "PENDING" }, data: { reimbursementStatus: "IN_REPORT" } });
    return { id: report.id, count: expenses.length, skipped: input.expenseIds.length - expenses.length };
  });
}
