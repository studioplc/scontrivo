import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { db } from "../db";
import type { Ctx } from "../tenancy";
import { dec } from "@/lib/money";
import { previousRange } from "@/components/shell/period";
import type { AnalyticsFilters } from "./filters";
import { scopeSql, scopeWhere, s, type Range } from "./sql";

export type { Range } from "./sql";
export { getInsights, type Insight } from "./insights";
export { detectSubscriptions } from "./subscriptions";

export type Kpis = {
  baseCurrency: string;
  total: string;
  previousTotal: string;
  deltaPct: number | null;
  ytd: string;
  count: number;
  receiptsCount: number;
  average: string;
  toReimburse: string;
  reimbursed: string;
  needsReview: number;
  processing: number;
  business: string;
  personal: string;
};

export async function getKpis(ctx: Ctx, range: Range, f: AnalyticsFilters = {}): Promise<Kpis> {
  const prev = previousRange(range);
  const yStart = new Date(Date.UTC(new Date().getUTCFullYear(), 0, 1));
  const tomorrow = new Date(Date.now() + 86400_000);
  const docScope: Prisma.DocumentWhereInput = { organizationId: ctx.orgId, isPrimary: true, ...(ctx.can("expense:read:all") ? {} : { uploadedById: ctx.userId }) };
  const [cur] = await db.$queryRaw<{ total: unknown; n: bigint; business: unknown; personal: unknown; withDocs: bigint }[]>`
    SELECT COALESCE(SUM(e."baseAmount"),0) AS total, COUNT(*) AS n,
      COALESCE(SUM(e."baseAmount") FILTER (WHERE NOT e."isPersonal"),0) AS business,
      COALESCE(SUM(e."baseAmount") FILTER (WHERE e."isPersonal"),0) AS personal,
      COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM "Document" d WHERE d."expenseId" = e.id)) AS "withDocs"
    FROM "Expense" e WHERE ${scopeSql(ctx, f, range)}`;
  const [p] = await db.$queryRaw<{ total: unknown }[]>`SELECT COALESCE(SUM(e."baseAmount"),0) AS total FROM "Expense" e WHERE ${scopeSql(ctx, f, prev)}`;
  const [y] = await db.$queryRaw<{ total: unknown }[]>`SELECT COALESCE(SUM(e."baseAmount"),0) AS total FROM "Expense" e WHERE ${scopeSql(ctx, f, { from: yStart, to: tomorrow })}`;
  // Reimbursement figures are all-time (outstanding balance), not period-bound.
  const [r] = await db.$queryRaw<{ pending: unknown; paid: unknown }[]>`
    SELECT COALESCE(SUM(e."baseAmount" - e."reimbursedAmount") FILTER (WHERE e."reimbursementStatus" IN ('PENDING','IN_REPORT','APPROVED','PARTIALLY_PAID')),0) AS pending,
           COALESCE(SUM(e."reimbursedAmount"),0) AS paid
    FROM "Expense" e WHERE ${scopeSql(ctx, f)}`;
  const [needsReview, processing] = await Promise.all([
    db.document.count({ where: { ...docScope, status: { in: ["NEEDS_REVIEW", "DUPLICATE_SUSPECTED"] } } }),
    db.document.count({ where: { ...docScope, status: { in: ["RECEIVED", "PROCESSING"] } } }),
  ]);
  const total = dec(s(cur.total));
  const prevTotal = dec(s(p.total));
  const n = Number(cur.n);
  return {
    baseCurrency: ctx.org.baseCurrency,
    total: total.toFixed(2),
    previousTotal: prevTotal.toFixed(2),
    deltaPct: prevTotal.isZero() ? null : total.minus(prevTotal).div(prevTotal).mul(100).toDecimalPlaces(1).toNumber(),
    ytd: s(y.total),
    count: n,
    receiptsCount: Number(cur.withDocs),
    average: n ? total.div(n).toFixed(2) : "0.00",
    toReimburse: s(r.pending),
    reimbursed: s(r.paid),
    needsReview,
    processing,
    business: s(cur.business),
    personal: s(cur.personal),
  };
}

export type MonthPoint = { month: string; label: string; total: string; count: number; previousYear: string };

/** Last N calendar months (inclusive of current), with same month previous year for comparison. */
export async function getMonthlyTrend(ctx: Ctx, months = 12, f: AnalyticsFilters = {}): Promise<MonthPoint[]> {
  const now = new Date();
  const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (months - 1), 1));
  const to = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  const pyFrom = new Date(Date.UTC(from.getUTCFullYear() - 1, from.getUTCMonth(), 1));
  const rows = await db.$queryRaw<{ m: string; total: unknown; n: bigint }[]>`
    SELECT to_char(date_trunc('month', e."transactionDate"), 'YYYY-MM') AS m, SUM(e."baseAmount") AS total, COUNT(*) AS n
    FROM "Expense" e WHERE ${scopeSql(ctx, f, { from: pyFrom, to })} GROUP BY 1`;
  const map = new Map(rows.map((r) => [r.m, r]));
  const out: MonthPoint[] = [];
  for (let i = 0; i < months; i++) {
    const d = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + i, 1));
    const key = d.toISOString().slice(0, 7);
    const pyKey = `${d.getUTCFullYear() - 1}-${key.slice(5)}`;
    const r = map.get(key);
    out.push({
      month: key,
      label: new Intl.DateTimeFormat("fr-FR", { month: "short", timeZone: "UTC" }).format(d) + (d.getUTCMonth() === 0 || i === 0 ? ` ${String(d.getUTCFullYear()).slice(2)}` : ""),
      total: r ? s(r.total) : "0.00",
      count: r ? Number(r.n) : 0,
      previousYear: map.get(pyKey) ? s(map.get(pyKey)!.total) : "0.00",
    });
  }
  return out;
}

export type TrendPoint = { key: string; label: string; total: string; count: number; previousYear: string; from: string; to: string; href: string };

/**
 * Spending over the selected period (dashboard and analytics charts): one point per day for short periods
 * (≤ 62 days: this month, this quarter…), one per month otherwise. "Depuis le début" starts at the first expense.
 * previousYear = same day / month one year earlier.
 */
export async function getPeriodTrend(ctx: Ctx, range: Range, f: AnalyticsFilters = {}): Promise<{ unit: "day" | "month"; points: TrendPoint[] }> {
  const DAY = 86_400_000;
  let from = range.from;
  if (from.getUTCFullYear() <= 2000) {
    const first = await db.$queryRaw<{ d: Date | null }[]>`SELECT MIN(e."transactionDate") AS d FROM "Expense" e WHERE ${scopeSql(ctx, f)}`;
    const now = new Date();
    from = first[0]?.d ?? new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  }
  const to = range.to;
  const unit: "day" | "month" = (to.getTime() - from.getTime()) / DAY <= 62 ? "day" : "month";
  let start = unit === "day" ? new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate())) : new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), 1));
  const step = (d: Date, k = 1) => (unit === "day" ? new Date(d.getTime() + k * DAY) : new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + k, 1)));
  if (unit === "month") {
    let n = 0;
    for (let d = start; d < to; d = step(d)) n++;
    if (n > 60) start = step(start, n - 60); // at most 5 years of bars
  }
  const fmt = unit === "day" ? "YYYY-MM-DD" : "YYYY-MM";
  const pyFrom = new Date(Date.UTC(start.getUTCFullYear() - 1, start.getUTCMonth(), start.getUTCDate()));
  const rows = await db.$queryRaw<{ k: string; total: unknown; n: bigint }[]>`
    SELECT to_char(date_trunc(${unit}, e."transactionDate"), ${fmt}) AS k, SUM(e."baseAmount") AS total, COUNT(*) AS n
    FROM "Expense" e WHERE ${scopeSql(ctx, f, { from: pyFrom, to })} GROUP BY 1`;
  const map = new Map(rows.map((r) => [r.k, r]));
  const day = (d: Date) => d.toISOString().slice(0, 10);
  const points: TrendPoint[] = [];
  for (let d = start, i = 0; d < to; d = step(d), i++) {
    const key = unit === "day" ? day(d) : day(d).slice(0, 7);
    const pyKey = `${d.getUTCFullYear() - 1}${key.slice(4)}`;
    const r = map.get(key);
    const label = unit === "day"
      ? new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", timeZone: "UTC" }).format(d)
      : new Intl.DateTimeFormat("fr-FR", { month: "short", timeZone: "UTC" }).format(d) + (d.getUTCMonth() === 0 || i === 0 ? ` ${String(d.getUTCFullYear()).slice(2)}` : "");
    const last = unit === "day" ? d : new Date(step(d).getTime() - DAY);
    points.push({ key, label, total: r ? s(r.total) : "0.00", count: r ? Number(r.n) : 0, previousYear: map.get(pyKey) ? s(map.get(pyKey)!.total) : "0.00", from: day(d), to: day(last), href: `/expenses?from=${day(d)}&to=${day(last)}` });
  }
  return { unit, points };
}

export type Slice = { id: string | null; name: string; color?: string; total: string; count: number; share: number };

function withShare(rows: { id: string | null; name: string | null; color?: string | null; total: unknown; n: bigint }[], fallback: string): Slice[] {
  const sum = rows.reduce((a, r) => a.plus(dec(s(r.total))), dec(0));
  return rows.map((r) => ({
    id: r.id,
    name: r.name ?? fallback,
    color: r.color ?? undefined,
    total: s(r.total),
    count: Number(r.n),
    share: sum.isZero() ? 0 : dec(s(r.total)).div(sum).toNumber(),
  }));
}

export async function getByCategory(ctx: Ctx, range: Range, f: AnalyticsFilters = {}): Promise<Slice[]> {
  const rows = await db.$queryRaw<{ id: string | null; name: string | null; color: string | null; total: unknown; n: bigint }[]>`
    SELECT c.id, c.name, c.color, SUM(e."baseAmount") AS total, COUNT(*) AS n
    FROM "Expense" e LEFT JOIN "Category" c ON c.id = e."categoryId"
    WHERE ${scopeSql(ctx, f, range)} GROUP BY c.id, c.name, c.color ORDER BY total DESC`;
  return withShare(rows, "Sans catégorie");
}

export type CurrencySlice = { currency: string; original: string; base: string; count: number; share: number; avgRate: string | null };

export async function getByCurrency(ctx: Ctx, range: Range, f: AnalyticsFilters = {}): Promise<CurrencySlice[]> {
  const rows = await db.$queryRaw<{ currency: string; original: unknown; base: unknown; n: bigint }[]>`
    SELECT e.currency, SUM(e.total) AS original, SUM(e."baseAmount") AS base, COUNT(*) AS n
    FROM "Expense" e WHERE ${scopeSql(ctx, f, range)} GROUP BY e.currency ORDER BY base DESC`;
  const sum = rows.reduce((a, r) => a.plus(dec(s(r.base))), dec(0));
  return rows.map((r) => ({
    currency: r.currency,
    original: s(r.original),
    base: s(r.base),
    count: Number(r.n),
    share: sum.isZero() ? 0 : dec(s(r.base)).div(sum).toNumber(),
    avgRate: dec(s(r.original)).isZero() ? null : dec(s(r.base)).div(dec(s(r.original))).toSignificantDigits(6).toString(),
  }));
}

export type SupplierRow = { id: string | null; name: string; total: string; count: number; share: number; lastDate: string | null; country: string | null };

export async function getTopSuppliers(ctx: Ctx, range: Range, n = 8, f: AnalyticsFilters = {}): Promise<SupplierRow[]> {
  const rows = await db.$queryRaw<{ id: string | null; name: string | null; total: unknown; n: bigint; last: Date | null; country: string | null }[]>`
    SELECT m.id, COALESCE(m.name, e."merchantName") AS name, SUM(e."baseAmount") AS total, COUNT(*) AS n, MAX(e."transactionDate") AS last, m.country
    FROM "Expense" e LEFT JOIN "Merchant" m ON m.id = e."merchantId"
    WHERE ${scopeSql(ctx, f, range)} GROUP BY m.id, COALESCE(m.name, e."merchantName"), m.country ORDER BY total DESC LIMIT ${n}`;
  const [all] = await db.$queryRaw<{ total: unknown }[]>`SELECT COALESCE(SUM(e."baseAmount"),0) AS total FROM "Expense" e WHERE ${scopeSql(ctx, f, range)}`;
  const sum = dec(s(all.total));
  return rows.map((r) => ({ id: r.id, name: r.name ?? "Inconnu", total: s(r.total), count: Number(r.n), share: sum.isZero() ? 0 : dec(s(r.total)).div(sum).toNumber(), lastDate: r.last ? r.last.toISOString().slice(0, 10) : null, country: r.country }));
}

export async function getByProject(ctx: Ctx, range: Range, f: AnalyticsFilters = {}): Promise<Slice[]> {
  const rows = await db.$queryRaw<{ id: string | null; name: string | null; color: string | null; total: unknown; n: bigint }[]>`
    SELECT p.id, p.name, p.color, SUM(e."baseAmount") AS total, COUNT(*) AS n
    FROM "Expense" e LEFT JOIN "Project" p ON p.id = e."projectId"
    WHERE ${scopeSql(ctx, f, range)} GROUP BY p.id, p.name, p.color ORDER BY total DESC`;
  return withShare(rows, "Sans projet");
}

export async function getByUser(ctx: Ctx, range: Range, f: AnalyticsFilters = {}): Promise<Slice[]> {
  const rows = await db.$queryRaw<{ id: string | null; name: string | null; total: unknown; n: bigint }[]>`
    SELECT u.id, u.name, SUM(e."baseAmount") AS total, COUNT(*) AS n
    FROM "Expense" e JOIN "user" u ON u.id = e."ownerId"
    WHERE ${scopeSql(ctx, f, range)} GROUP BY u.id, u.name ORDER BY total DESC`;
  return withShare(rows, "Inconnu");
}

/** Generic breakdown on a plain expense column (country, paymentType). */
export async function getByField(ctx: Ctx, range: Range, field: "country" | "paymentType" | "documentType", f: AnalyticsFilters = {}): Promise<Slice[]> {
  const col = Prisma.raw(`e."${field}"`); // whitelisted literal, not user input
  const rows = await db.$queryRaw<{ id: string | null; total: unknown; n: bigint }[]>`
    SELECT ${col} AS id, SUM(e."baseAmount") AS total, COUNT(*) AS n FROM "Expense" e
    WHERE ${scopeSql(ctx, f, range)} GROUP BY 1 ORDER BY total DESC`;
  return withShare(rows.map((r) => ({ ...r, name: r.id })), "Inconnu");
}

/** Breakdown by payment method; expenses without one are grouped under "Non renseigné". */
export async function getByPaymentMethod(ctx: Ctx, range: Range, f: AnalyticsFilters = {}): Promise<Slice[]> {
  const rows = await db.$queryRaw<{ id: string | null; name: string | null; color: string | null; total: unknown; n: bigint }[]>`
    SELECT pm.id, pm.label AS name, pm.color, SUM(e."baseAmount") AS total, COUNT(*) AS n
    FROM "Expense" e LEFT JOIN "PaymentMethod" pm ON pm.id = e."paymentMethodId"
    WHERE ${scopeSql(ctx, f, range)} GROUP BY pm.id, pm.label, pm.color ORDER BY total DESC`;
  return withShare(rows, "Non renseigné");
}

export type ReimbursementPoint = { month: string; label: string; claimed: string; reimbursed: string };

export async function getReimbursementTrend(ctx: Ctx, months = 12): Promise<ReimbursementPoint[]> {
  const now = new Date();
  const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (months - 1), 1));
  const to = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  const claimed = await db.$queryRaw<{ m: string; total: unknown }[]>`
    SELECT to_char(date_trunc('month', e."transactionDate"), 'YYYY-MM') AS m, SUM(e."baseAmount") AS total
    FROM "Expense" e WHERE ${scopeSql(ctx, {}, { from, to })} AND e."reimbursementStatus" <> 'NOT_REIMBURSABLE' GROUP BY 1`;
  const paidWhere = ctx.can("expense:read:all") ? Prisma.sql`TRUE` : Prisma.sql`er."ownerId" = ${ctx.userId}`;
  const paid = await db.$queryRaw<{ m: string; total: unknown }[]>`
    SELECT to_char(date_trunc('month', r."paidAt"), 'YYYY-MM') AS m, SUM(r.amount) AS total
    FROM "Reimbursement" r JOIN "ExpenseReport" er ON er.id = r."reportId"
    WHERE r."organizationId" = ${ctx.orgId} AND r."paidAt" >= ${from}::date AND r."paidAt" < ${to}::date AND ${paidWhere}
    GROUP BY 1`;
  const cm = new Map(claimed.map((r) => [r.m, s(r.total)]));
  const pm = new Map(paid.map((r) => [r.m, s(r.total)]));
  return Array.from({ length: months }, (_, i) => {
    const d = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + i, 1));
    const k = d.toISOString().slice(0, 7);
    return { month: k, label: new Intl.DateTimeFormat("fr-FR", { month: "short", timeZone: "UTC" }).format(d), claimed: cm.get(k) ?? "0.00", reimbursed: pm.get(k) ?? "0.00" };
  });
}

export type DayCell = { date: string; total: string; count: number };

export async function getActivityCalendar(ctx: Ctx, days = 365): Promise<DayCell[]> {
  const to = new Date(Date.now() + 86400_000);
  const from = new Date(to.getTime() - days * 86400_000);
  const rows = await db.$queryRaw<{ d: Date; total: unknown; n: bigint }[]>`
    SELECT e."transactionDate" AS d, SUM(e."baseAmount") AS total, COUNT(*) AS n
    FROM "Expense" e WHERE ${scopeSql(ctx, {}, { from, to })} GROUP BY 1 ORDER BY 1`;
  return rows.map((r) => ({ date: r.d.toISOString().slice(0, 10), total: s(r.total), count: Number(r.n) }));
}

export type RecentExpense = { id: string; merchantName: string | null; description: string | null; date: string; total: string; currency: string; baseAmount: string; categoryName: string | null; categoryColor: string | null; status: string };

export async function getRecentExpenses(ctx: Ctx, n = 8): Promise<RecentExpense[]> {
  const rows = await db.expense.findMany({ where: scopeWhere(ctx), orderBy: [{ transactionDate: "desc" }, { createdAt: "desc" }], take: n, include: { category: { select: { name: true, color: true } } } });
  return rows.map((e) => ({ id: e.id, merchantName: e.merchantName, description: e.description, date: e.transactionDate.toISOString().slice(0, 10), total: e.total.toFixed(2), currency: e.currency, baseAmount: e.baseAmount.toFixed(2), categoryName: e.category?.name ?? null, categoryColor: e.category?.color ?? null, status: e.status }));
}

/** Indicative forecast: average of a linear trend over the last 6 complete months and the same month last year (seasonal naive). */
export function forecastNext(points: MonthPoint[], horizon = 3): { month: string; label: string; forecast: string }[] {
  const complete = points.slice(0, -1).slice(-6).map((p) => Number(p.total));
  if (complete.length < 3) return [];
  const n = complete.length;
  const xs = complete.map((_, i) => i);
  const mx = xs.reduce((a, b) => a + b, 0) / n, my = complete.reduce((a, b) => a + b, 0) / n;
  const slope = xs.reduce((a, x, i) => a + (x - mx) * (complete[i] - my), 0) / Math.max(xs.reduce((a, x) => a + (x - mx) ** 2, 0), 1);
  const last = points[points.length - 1].month;
  const out = [];
  for (let h = 1; h <= horizon; h++) {
    const d = new Date(`${last}-01T00:00:00Z`);
    d.setUTCMonth(d.getUTCMonth() + h);
    const linear = Math.max(0, my + slope * (n - 1 + h - mx));
    const key = d.toISOString().slice(0, 7);
    const seasonal = points.find((p) => p.month === key.replace(/^\d{4}/, String(d.getUTCFullYear() - 1)));
    const pyGuess = points.find((p) => p.month.slice(5) === key.slice(5))?.previousYear;
    const sv = seasonal ? Number(seasonal.total) : pyGuess ? Number(pyGuess) : null;
    const v = sv && sv > 0 ? (linear + sv) / 2 : linear;
    out.push({ month: key, label: new Intl.DateTimeFormat("fr-FR", { month: "short", timeZone: "UTC" }).format(d), forecast: v.toFixed(2) });
  }
  return out;
}

/** Forecast for a period chart: only month bars ending on the current month (a projection of past days makes no sense). */
export function forecastForTrend(t: { unit: "day" | "month"; points: TrendPoint[] }, horizon: number, now = new Date()) {
  if (t.unit !== "month" || t.points.length < 4 || t.points.at(-1)!.key !== now.toISOString().slice(0, 7)) return [];
  return forecastNext(t.points.map((p) => ({ month: p.key, label: p.label, total: p.total, count: p.count, previousYear: p.previousYear })), horizon);
}
