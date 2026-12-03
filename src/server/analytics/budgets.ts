import "server-only";
import { db } from "../db";
import type { Ctx } from "../tenancy";
import { dec } from "@/lib/money";
import { scopeSql, s } from "./sql";

export type BudgetRow = { id: string; name: string; period: string; amount: string; currency: string; spent: string; pct: number; alertAtPercent: number; categoryId: string | null; projectId: string | null; categoryName: string | null; projectName: string | null };

function currentWindow(period: string) {
  const n = new Date();
  const y = n.getUTCFullYear(), m = n.getUTCMonth();
  const from = period === "yearly" ? new Date(Date.UTC(y, 0, 1)) : period === "quarterly" ? new Date(Date.UTC(y, Math.floor(m / 3) * 3, 1)) : new Date(Date.UTC(y, m, 1));
  const to = period === "yearly" ? new Date(Date.UTC(y + 1, 0, 1)) : period === "quarterly" ? new Date(Date.UTC(y, Math.floor(m / 3) * 3 + 3, 1)) : new Date(Date.UTC(y, m + 1, 1));
  return { from, to };
}

/** Budgets vs actuals for the current period window. Budget amounts are in the org base currency. */
export async function getBudgets(ctx: Ctx): Promise<BudgetRow[]> {
  const budgets = await db.budget.findMany({ where: { organizationId: ctx.orgId }, include: { category: true, project: true }, orderBy: { createdAt: "asc" } });
  const out: BudgetRow[] = [];
  for (const b of budgets) {
    const range = currentWindow(b.period);
    const [r] = await db.$queryRaw<{ total: unknown }[]>`SELECT COALESCE(SUM(e."baseAmount"),0) AS total FROM "Expense" e WHERE ${scopeSql(ctx, { category: b.categoryId ?? undefined, project: b.projectId ?? undefined }, range)}`;
    const spent = dec(s(r.total));
    const amount = dec(b.amount.toString());
    out.push({ id: b.id, name: b.name, period: b.period, amount: amount.toFixed(2), currency: b.currency, spent: spent.toFixed(2), pct: amount.isZero() ? 0 : spent.div(amount).mul(100).toDecimalPlaces(1).toNumber(), alertAtPercent: b.alertAtPercent, categoryId: b.categoryId, projectId: b.projectId, categoryName: b.category?.name ?? null, projectName: b.project?.name ?? null });
  }
  return out;
}
