import "server-only";
import { z } from "zod";
import { db } from "../db";
import type { Ctx } from "../tenancy";
import type { Prisma } from "@/generated/prisma/client";
import { dec } from "@/lib/money";
import { parseSearchQuery } from "../search/parse";
import { searchWhere } from "../search/query";
import { scopeWhere } from "../analytics/sql";
import { expenseRef } from "../expenses/service";

/**
 * Deterministic, read-only, tenant-scoped functions. The model never computes figures:
 * every number it reports comes from these results.
 */
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const Filters = z.object({
  from: date.optional(),
  to: date.optional().describe("inclusive"),
  category: z.string().max(80).optional().describe("category name, e.g. 'Software & SaaS' or 'Travel'"),
  supplier: z.string().max(80).optional().describe("supplier name or part of it"),
  country: z.string().length(2).optional().describe("ISO country code, e.g. HK"),
  currency: z.string().length(3).optional().describe("original currency code"),
  project: z.string().max(80).optional(),
  personal: z.boolean().optional(),
  reimbursement: z.enum(["unreimbursed", "reimbursed", "not_reimbursable"]).optional(),
});
type Filters = z.infer<typeof Filters>;

async function filterWhere(ctx: Ctx, f: Filters): Promise<Prisma.ExpenseWhereInput> {
  const and: Prisma.ExpenseWhereInput[] = [scopeWhere(ctx)];
  if (f.from) and.push({ transactionDate: { gte: new Date(`${f.from}T00:00:00Z`) } });
  if (f.to) and.push({ transactionDate: { lte: new Date(`${f.to}T00:00:00Z`) } });
  if (f.category) {
    const cats = await db.category.findMany({ where: { organizationId: ctx.orgId, OR: [{ name: { contains: f.category, mode: "insensitive" } }, { parent: { name: { contains: f.category, mode: "insensitive" } } }] }, select: { id: true } });
    const ids = cats.map((c) => c.id);
    and.push({ OR: [{ categoryId: { in: ids } }, { subcategoryId: { in: ids } }] });
  }
  if (f.supplier) and.push({ OR: [{ merchantName: { contains: f.supplier, mode: "insensitive" } }, { merchant: { OR: [{ name: { contains: f.supplier, mode: "insensitive" } }, { aliases: { some: { alias: { contains: f.supplier, mode: "insensitive" } } } }] } }] });
  if (f.country) and.push({ country: f.country.toUpperCase() });
  if (f.currency) and.push({ currency: f.currency.toUpperCase() });
  if (f.project) and.push({ project: { name: { contains: f.project, mode: "insensitive" } } });
  if (f.personal !== undefined) and.push({ isPersonal: f.personal });
  if (f.reimbursement === "unreimbursed") and.push({ reimbursementStatus: { in: ["PENDING", "IN_REPORT", "APPROVED", "PARTIALLY_PAID"] } });
  if (f.reimbursement === "reimbursed") and.push({ reimbursementStatus: "PAID" });
  if (f.reimbursement === "not_reimbursable") and.push({ reimbursementStatus: "NOT_REIMBURSABLE" });
  return { AND: and };
}

const expenseRow = (e: { id: string; number: number; transactionDate: Date; merchantName: string | null; description: string | null; total: { toString(): string }; currency: string; baseAmount: { toString(): string }; category?: { name: string } | null; reimbursementStatus: string; country?: string | null }) => ({
  id: e.id,
  ref: expenseRef(e.number),
  date: e.transactionDate.toISOString().slice(0, 10),
  supplier: e.merchantName,
  description: e.description,
  amount: `${dec(e.total.toString()).toFixed(2)} ${e.currency}`,
  base_amount: dec(e.baseAmount.toString()).toFixed(2),
  category: e.category?.name ?? null,
  country: e.country ?? null,
  reimbursement: e.reimbursementStatus,
});

export type Proposal = { kind: "create_report"; title: string; expenseIds: string[]; total: string; currency: string; count: number; periodStart: string | null; periodEnd: string | null };

type ToolDef = { name: string; description: string; schema: z.ZodTypeAny; run: (ctx: Ctx, input: never, out: { proposals: Proposal[] }) => Promise<unknown> };

export const TOOLS: ToolDef[] = [
  {
    name: "sum_expenses",
    description: "Total and count of expenses matching filters, in the organization's base currency, plus a breakdown by category. Use for any 'how much' question.",
    schema: Filters,
    run: async (ctx, f: Filters) => {
      const where = await filterWhere(ctx, f);
      const agg = await db.expense.aggregate({ where, _sum: { baseAmount: true }, _count: true });
      const byCat = await db.expense.groupBy({ by: ["categoryId"], where, _sum: { baseAmount: true }, _count: true, orderBy: { _sum: { baseAmount: "desc" } }, take: 10 });
      const names = new Map((await db.category.findMany({ where: { id: { in: byCat.map((b) => b.categoryId).filter(Boolean) as string[] } } })).map((c) => [c.id, c.name]));
      return {
        base_currency: ctx.org.baseCurrency,
        total: dec(agg._sum.baseAmount?.toString() ?? 0).toFixed(2),
        count: agg._count,
        by_category: byCat.map((b) => ({ category: b.categoryId ? names.get(b.categoryId) : "Uncategorized", total: dec(b._sum.baseAmount?.toString() ?? 0).toFixed(2), count: b._count })),
        filters_applied: f,
      };
    },
  },
  {
    name: "top_suppliers",
    description: "Top suppliers by total spend (base currency) for a date range.",
    schema: Filters.extend({ limit: z.number().int().min(1).max(25).default(10) }),
    run: async (ctx, f: Filters & { limit: number }) => {
      const where = await filterWhere(ctx, f);
      const rows = await db.expense.groupBy({ by: ["merchantId", "merchantName"], where, _sum: { baseAmount: true }, _count: true, orderBy: { _sum: { baseAmount: "desc" } }, take: f.limit });
      return { base_currency: ctx.org.baseCurrency, suppliers: rows.map((r) => ({ supplier: r.merchantName ?? "Unknown", total: dec(r._sum.baseAmount?.toString() ?? 0).toFixed(2), count: r._count })) };
    },
  },
  {
    name: "list_subscriptions",
    description: "Recurring charges/subscriptions (detected or confirmed) with frequency, last amount, monthly and annual cost estimates.",
    schema: z.object({ include_dismissed: z.boolean().default(false) }),
    run: async (ctx, i: { include_dismissed: boolean }) => {
      const subs = await db.subscription.findMany({ where: { organizationId: ctx.orgId, ...(i.include_dismissed ? {} : { status: { in: ["DETECTED", "CONFIRMED"] } }) }, include: { merchant: true }, orderBy: { monthlyBase: "desc" } });
      const monthly = subs.filter((s) => s.status !== "DISMISSED" && s.status !== "CANCELLED").reduce((a, s) => a.plus(dec(s.monthlyBase.toString())), dec(0));
      return {
        base_currency: ctx.org.baseCurrency,
        total_monthly_estimate: monthly.toFixed(2),
        total_annual_estimate: monthly.mul(12).toFixed(2),
        subscriptions: subs.map((s) => ({ supplier: s.merchant.name, status: s.status === "DETECTED" ? "detected (unconfirmed)" : s.status.toLowerCase(), frequency: s.frequency, last_amount: `${s.lastAmount.toFixed(2)} ${s.currency}`, monthly_base: s.monthlyBase.toFixed(2), next_expected: s.nextExpectedAt?.toISOString().slice(0, 10) ?? null })),
      };
    },
  },
  {
    name: "list_unreimbursed",
    description: "Expenses still awaiting reimbursement, with the outstanding total.",
    schema: z.object({ limit: z.number().int().min(1).max(100).default(30) }),
    run: async (ctx, i: { limit: number }) => {
      const where: Prisma.ExpenseWhereInput = { ...scopeWhere(ctx), reimbursementStatus: { in: ["PENDING", "IN_REPORT", "APPROVED", "PARTIALLY_PAID"] } };
      const [rows, agg] = await Promise.all([
        db.expense.findMany({ where, orderBy: { transactionDate: "desc" }, take: i.limit, include: { category: { select: { name: true } } } }),
        db.expense.aggregate({ where, _sum: { baseAmount: true, reimbursedAmount: true }, _count: true }),
      ]);
      return { base_currency: ctx.org.baseCurrency, outstanding_total: dec(agg._sum.baseAmount?.toString() ?? 0).minus(dec(agg._sum.reimbursedAmount?.toString() ?? 0)).toFixed(2), count: agg._count, expenses: rows.map(expenseRow) };
    },
  },
  {
    name: "compare_periods",
    description: "Compare total spend between two date ranges (optionally filtered, e.g. category 'Travel'). Returns both totals, absolute and % difference.",
    schema: z.object({ a_from: date, a_to: date, b_from: date, b_to: date, filters: Filters.omit({ from: true, to: true }).optional() }),
    run: async (ctx, i: { a_from: string; a_to: string; b_from: string; b_to: string; filters?: Filters }) => {
      const sum = async (from: string, to: string) => {
        const a = await db.expense.aggregate({ where: await filterWhere(ctx, { ...(i.filters ?? {}), from, to }), _sum: { baseAmount: true }, _count: true });
        return { total: dec(a._sum.baseAmount?.toString() ?? 0), count: a._count };
      };
      const [a, b] = await Promise.all([sum(i.a_from, i.a_to), sum(i.b_from, i.b_to)]);
      return {
        base_currency: ctx.org.baseCurrency,
        period_a: { from: i.a_from, to: i.a_to, total: a.total.toFixed(2), count: a.count },
        period_b: { from: i.b_from, to: i.b_to, total: b.total.toFixed(2), count: b.count },
        difference_a_minus_b: a.total.minus(b.total).toFixed(2),
        change_pct_vs_b: b.total.isZero() ? null : a.total.minus(b.total).div(b.total).mul(100).toFixed(1),
      };
    },
  },
  {
    name: "find_expenses",
    description: "Find individual expenses. 'query' accepts free text and natural filters (supplier, 'unreimbursed', '> 500 HKD', month names). Returns up to 'limit' rows with ids.",
    schema: Filters.extend({ query: z.string().max(200).optional(), limit: z.number().int().min(1).max(100).default(25) }),
    run: async (ctx, i: Filters & { query?: string; limit: number }) => {
      const base = await filterWhere(ctx, i);
      const where: Prisma.ExpenseWhereInput = i.query ? { AND: [base, searchWhere(ctx, parseSearchQuery(i.query))] } : base;
      const [rows, agg] = await Promise.all([
        db.expense.findMany({ where, orderBy: { transactionDate: "desc" }, take: i.limit, include: { category: { select: { name: true } } } }),
        db.expense.aggregate({ where, _sum: { baseAmount: true }, _count: true }),
      ]);
      return { base_currency: ctx.org.baseCurrency, total_matching: agg._count, total_amount: dec(agg._sum.baseAmount?.toString() ?? 0).toFixed(2), expenses: rows.map(expenseRow) };
    },
  },
  {
    name: "propose_expense_report",
    description: "Propose creating a DRAFT expense report from specific expense ids (found with find_expenses). This does NOT create anything: the user must confirm the proposal card in the UI.",
    schema: z.object({ title: z.string().min(1).max(120), expense_ids: z.array(z.string().uuid()).min(1).max(200) }),
    run: async (ctx, i: { title: string; expense_ids: string[] }, out) => {
      const rows = await db.expense.findMany({ where: { ...scopeWhere(ctx), id: { in: i.expense_ids }, ownerId: ctx.userId }, select: { id: true, baseAmount: true, transactionDate: true } });
      if (!rows.length) return { error: "None of these expenses belong to you." };
      const dates = rows.map((r) => r.transactionDate.getTime());
      const p: Proposal = {
        kind: "create_report",
        title: i.title,
        expenseIds: rows.map((r) => r.id),
        total: rows.reduce((a, r) => a.plus(dec(r.baseAmount.toString())), dec(0)).toFixed(2),
        currency: ctx.org.baseCurrency,
        count: rows.length,
        periodStart: new Date(Math.min(...dates)).toISOString().slice(0, 10),
        periodEnd: new Date(Math.max(...dates)).toISOString().slice(0, 10),
      };
      out.proposals.push(p);
      return { status: "proposal shown to the user, awaiting their confirmation", expenses_included: rows.length, skipped_not_owned: i.expense_ids.length - rows.length, total: p.total };
    },
  },
];


/** Provider-neutral JSON schema of a tool's input (used for Mistral function calling). */
export function toolJsonSchema(schema: z.ZodTypeAny): Record<string, unknown> {
  const { $schema: _ignored, ...rest } = z.toJSONSchema(schema, { io: "input" }) as Record<string, unknown>;
  return rest;
}
