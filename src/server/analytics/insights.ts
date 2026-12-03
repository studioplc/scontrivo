import "server-only";
import { db } from "../db";
import type { Ctx } from "../tenancy";
import { dec } from "@/lib/money";
import { scopeSql, s } from "./sql";

export type Insight = {
  id: string;
  kind: "unusual_expense" | "category_increase" | "unused_subscription" | "recurring_supplier" | "duplicate" | "missing_receipt" | "trend";
  severity: "info" | "warning";
  title: string;
  detail: string;
  href?: string;
  /** Always shown in UI — insights are heuristics, not verified facts. */
  disclaimer: "Suggestion — à vérifier";
};

const DISCLAIMER = "Suggestion — à vérifier" as const;
const median = (a: number[]) => {
  const b = [...a].sort((x, y) => x - y);
  const m = Math.floor(b.length / 2);
  return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2;
};

/** Deterministic detectors over the user's visible data. No LLM involved. */
export async function getInsights(ctx: Ctx, limit = 8): Promise<Insight[]> {
  const out: Insight[] = [];
  const cur = ctx.org.baseCurrency;
  const fmt = (v: string | number) => `${Number(v).toLocaleString("fr-FR", { maximumFractionDigits: 0 })}\u00a0${cur}`;
  const pct = (n: number) => `${n}\u00a0%`;
  const day = (d: Date) => new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(d);
  const now = new Date();
  const d90 = new Date(now.getTime() - 90 * 86400_000);
  const d365 = new Date(now.getTime() - 365 * 86400_000);
  const tomorrow = new Date(now.getTime() + 86400_000);

  // 1) Unusual expenses: last 90 days vs the merchant's (or category's) history, robust z-score using MAD.
  const hist = await db.$queryRaw<{ id: string; key: string; label: string; amount: unknown; d: Date }[]>`
    SELECT e.id, COALESCE(e."merchantId", e."categoryId", 'none') AS key, COALESCE(e."merchantName", 'Inconnu') AS label, e."baseAmount" AS amount, e."transactionDate" AS d
    FROM "Expense" e WHERE ${scopeSql(ctx, {}, { from: d365, to: tomorrow })}`;
  const groups = new Map<string, { id: string; label: string; v: number; d: Date }[]>();
  for (const r of hist) {
    const g = groups.get(r.key) ?? [];
    g.push({ id: r.id, label: r.label, v: Number(s(r.amount)), d: r.d });
    groups.set(r.key, g);
  }
  const unusual: { id: string; label: string; v: number; med: number; z: number }[] = [];
  for (const g of groups.values()) {
    if (g.length < 5) continue;
    const vals = g.map((x) => x.v);
    const med = median(vals);
    const mad = median(vals.map((v) => Math.abs(v - med))) || med * 0.1 || 1;
    for (const x of g) {
      if (x.d < d90) continue;
      const z = (0.6745 * (x.v - med)) / mad;
      if (z > 3.5 && x.v > med * 1.8) unusual.push({ ...x, med, z });
    }
  }
  unusual.sort((a, b) => b.z - a.z).slice(0, 2).forEach((u) =>
    out.push({ id: `unusual-${u.id}`, kind: "unusual_expense", severity: "warning", title: `Montant inhabituellement élevé\u00a0: ${u.label}`, detail: `${fmt(u.v)} contre ${fmt(u.med)} habituellement pour ce fournisseur.`, href: `/expenses/${u.id}`, disclaimer: DISCLAIMER }),
  );

  // 2) Category month-over-month increases (current month-to-date vs same span last month).
  const mStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const pStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
  const pSameDay = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, now.getUTCDate() + 1));
  const cat = await db.$queryRaw<{ id: string; name: string; cur: unknown; prev: unknown }[]>`
    SELECT c.id, c.name,
      COALESCE(SUM(e."baseAmount") FILTER (WHERE e."transactionDate" >= ${mStart}::date),0) AS cur,
      COALESCE(SUM(e."baseAmount") FILTER (WHERE e."transactionDate" >= ${pStart}::date AND e."transactionDate" < ${pSameDay}::date),0) AS prev
    FROM "Expense" e JOIN "Category" c ON c.id = e."categoryId"
    WHERE ${scopeSql(ctx, {}, { from: pStart, to: tomorrow })} GROUP BY c.id, c.name`;
  cat
    .map((c) => ({ ...c, cv: Number(s(c.cur)), pv: Number(s(c.prev)) }))
    .filter((c) => c.pv > 0 && c.cv > c.pv * 1.5 && c.cv - c.pv > 500)
    .sort((a, b) => b.cv - b.pv - (a.cv - a.pv))
    .slice(0, 2)
    .forEach((c) =>
      out.push({ id: `cat-${c.id}`, kind: "category_increase", severity: "info", title: `${c.name}\u00a0: +${pct(Math.round(((c.cv - c.pv) / c.pv) * 100))}`, detail: `${fmt(c.cv)} depuis le début du mois, contre ${fmt(c.pv)} à la même date le mois dernier.`, href: `/expenses?category=${c.id}&period=this-month`, disclaimer: DISCLAIMER }),
    );

  // 3) Subscriptions that look inactive (expected date passed by > 1 cycle) — possibly unused/cancelled.
  const subs = await db.subscription.findMany({ where: { organizationId: ctx.orgId, status: { in: ["CONFIRMED", "DETECTED"] }, nextExpectedAt: { lt: new Date(now.getTime() - 20 * 86400_000) } }, include: { merchant: true }, take: 3 });
  for (const sub of subs)
    out.push({ id: `sub-${sub.id}`, kind: "unused_subscription", severity: "info", title: `${sub.merchant.name}\u00a0: aucun prélèvement récent`, detail: `Attendu vers le ${sub.nextExpectedAt ? day(sub.nextExpectedAt) : "—"}. Abonnement résilié ou justificatif manquant\u00a0?`, href: `/suppliers/${sub.merchantId}`, disclaimer: DISCLAIMER });

  // 4) Price increases on subscriptions.
  const priced = await db.subscription.findMany({ where: { organizationId: ctx.orgId, status: { in: ["CONFIRMED", "DETECTED"] } }, include: { merchant: true } });
  for (const sub of priced) {
    const h = (sub.priceHistory as { date: string; amount: string }[] | null) ?? [];
    if (h.length >= 2 && dec(h[h.length - 1].amount).gt(dec(h[h.length - 2].amount).mul(1.05)))
      out.push({ id: `price-${sub.id}`, kind: "trend", severity: "warning", title: `Hausse de prix chez ${sub.merchant.name}`, detail: `${h[h.length - 2].amount.replace(".", ",")} → ${h[h.length - 1].amount.replace(".", ",")}\u00a0${sub.currency}.`, href: `/suppliers/${sub.merchantId}`, disclaimer: DISCLAIMER });
  }

  // 5) Open duplicate candidates.
  const dupCount = await db.duplicateCandidate.count({ where: { organizationId: ctx.orgId, resolution: "OPEN" } });
  if (dupCount) out.push({ id: "dups", kind: "duplicate", severity: "warning", title: `${dupCount} doublon${dupCount > 1 ? "s" : ""} possible${dupCount > 1 ? "s" : ""}`, detail: "Comparez-les côte à côte, puis confirmez ou conservez les deux.", href: "/inbox?filter=duplicates", disclaimer: DISCLAIMER });

  // 6) Expenses without any document (missing receipts), last 90 days.
  const [missing] = await db.$queryRaw<{ n: bigint; total: unknown }[]>`
    SELECT COUNT(*) AS n, COALESCE(SUM(e."baseAmount"),0) AS total FROM "Expense" e
    WHERE ${scopeSql(ctx, {}, { from: d90, to: tomorrow })} AND NOT EXISTS (SELECT 1 FROM "Document" d WHERE d."expenseId" = e.id)`;
  if (Number(missing.n) > 0)
    out.push({ id: "missing", kind: "missing_receipt", severity: "info", title: `${missing.n} dépense${Number(missing.n) > 1 ? "s" : ""} sans justificatif`, detail: `${fmt(s(missing.total))} de dépenses sur les 90 derniers jours sans pièce justificative.`, href: "/expenses?receipt=0", disclaimer: DISCLAIMER });

  // 7) Recurring suppliers not yet tracked as subscriptions.
  const rec = await db.$queryRaw<{ id: string; name: string; months: bigint }[]>`
    SELECT m.id, m.name, COUNT(DISTINCT date_trunc('month', e."transactionDate")) AS months
    FROM "Expense" e JOIN "Merchant" m ON m.id = e."merchantId"
    WHERE ${scopeSql(ctx, {}, { from: new Date(now.getTime() - 180 * 86400_000), to: tomorrow })}
      AND NOT EXISTS (SELECT 1 FROM "Subscription" s WHERE s."merchantId" = m.id)
    GROUP BY m.id, m.name HAVING COUNT(DISTINCT date_trunc('month', e."transactionDate")) >= 4 ORDER BY months DESC LIMIT 2`;
  for (const r of rec) out.push({ id: `rec-${r.id}`, kind: "recurring_supplier", severity: "info", title: `${r.name} semble récurrent`, detail: `Facturé ${r.months} mois sur les 6 derniers. Le suivre comme abonnement\u00a0?`, href: `/suppliers/${r.id}`, disclaimer: DISCLAIMER });

  // 8) Overall trend: last 3 complete months vs previous 3.
  const [tr] = await db.$queryRaw<{ a: unknown; b: unknown }[]>`
    SELECT COALESCE(SUM(e."baseAmount") FILTER (WHERE e."transactionDate" >= ${new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 3, 1))}::date),0) AS a,
           COALESCE(SUM(e."baseAmount") FILTER (WHERE e."transactionDate" < ${new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 3, 1))}::date),0) AS b
    FROM "Expense" e WHERE ${scopeSql(ctx, {}, { from: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 6, 1)), to: mStart })}`;
  const a = Number(s(tr.a)), b = Number(s(tr.b));
  if (b > 0 && Math.abs(a - b) / b > 0.15)
    out.push({ id: "trend", kind: "trend", severity: "info", title: `Dépenses en ${a > b ? "hausse" : "baisse"} de ${pct(Math.round((Math.abs(a - b) / b) * 100))} sur 3 mois`, detail: `${fmt(a)} sur les 3 derniers mois complets, contre ${fmt(b)} sur les 3 précédents.`, href: "/analytics?period=last-12m", disclaimer: DISCLAIMER });

  return out.slice(0, limit);
}
