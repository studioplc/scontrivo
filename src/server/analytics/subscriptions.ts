import "server-only";
import { db } from "../db";
import { dec } from "@/lib/money";
import type { Prisma } from "@/generated/prisma/client";

const CADENCES = [
  { id: "weekly", days: 7, perMonth: 52 / 12 },
  { id: "monthly", days: 30.4, perMonth: 1 },
  { id: "quarterly", days: 91.3, perMonth: 1 / 3 },
  { id: "yearly", days: 365, perMonth: 1 / 12 },
] as const;

/**
 * Detects recurring charges: ≥3 charges from the same merchant (in the same currency) whose intervals
 * match a known cadence within ±20%. Upserts Subscription rows as DETECTED (user confirms/dismisses).
 * Never touches DISMISSED/CANCELLED rows' status.
 */
export async function detectSubscriptions(orgId: string) {
  const since = new Date(Date.now() - 2 * 365 * 86400_000);
  const rows = await db.expense.findMany({
    where: { organizationId: orgId, deletedAt: null, merchantId: { not: null }, transactionDate: { gte: since } },
    select: { id: true, merchantId: true, currency: true, total: true, baseAmount: true, transactionDate: true },
    orderBy: { transactionDate: "asc" },
  });
  const byMerchant = new Map<string, typeof rows>();
  for (const r of rows) {
    const k = `${r.merchantId}|${r.currency}`;
    byMerchant.set(k, [...(byMerchant.get(k) ?? []), r]);
  }
  let found = 0;
  for (const [key, list] of byMerchant) {
    // Collapse same-day charges.
    const charges = list.filter((r, i) => i === 0 || r.transactionDate.getTime() !== list[i - 1].transactionDate.getTime());
    if (charges.length < 3) continue;
    const intervals = charges.slice(1).map((c, i) => (c.transactionDate.getTime() - charges[i].transactionDate.getTime()) / 86400_000);
    const recent = intervals.slice(-6);
    const avg = recent.reduce((a, b) => a + b, 0) / recent.length;
    const cadence = CADENCES.find((c) => Math.abs(avg - c.days) <= c.days * 0.2 && recent.every((iv) => Math.abs(iv - c.days) <= c.days * 0.2));
    if (!cadence) continue;
    // Amounts should be in a similar range (price changes allowed, not random spend).
    const amounts = charges.slice(-6).map((c) => Number(c.total));
    const med = [...amounts].sort((a, b) => a - b)[Math.floor(amounts.length / 2)];
    if (amounts.some((a) => a > med * 2 || a < med * 0.5)) continue;

    const [merchantId, currency] = key.split("|");
    const last = charges[charges.length - 1];
    const next = new Date(last.transactionDate.getTime() + cadence.days * 86400_000);
    const monthlyBase = dec(last.baseAmount.toString()).mul(cadence.perMonth).toFixed(2);
    const priceHistory: { date: string; amount: string }[] = [];
    for (const c of charges) {
      const a = c.total.toFixed(2);
      if (!priceHistory.length || priceHistory[priceHistory.length - 1].amount !== a) priceHistory.push({ date: c.transactionDate.toISOString().slice(0, 10), amount: a });
    }
    const sub = await db.subscription.upsert({
      where: { organizationId_merchantId: { organizationId: orgId, merchantId } },
      create: { organizationId: orgId, merchantId, frequency: cadence.id, currency, lastAmount: last.total.toFixed(2), monthlyBase, nextExpectedAt: next, priceHistory: priceHistory as unknown as Prisma.InputJsonValue },
      update: { frequency: cadence.id, currency, lastAmount: last.total.toFixed(2), monthlyBase, nextExpectedAt: next, priceHistory: priceHistory as unknown as Prisma.InputJsonValue },
    });
    await db.expense.updateMany({ where: { id: { in: charges.map((c) => c.id) }, subscriptionId: null }, data: { subscriptionId: sub.id } });
    found++;
  }
  return { found };
}
