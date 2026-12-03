import "server-only";
import type { BillingInterval, PlanId } from "@/lib/plans";

/**
 * Provider price IDs — server-side only (env), never sent to the browser.
 * Amounts configured in Stripe must match src/lib/plans.ts (see docs/BILLING.md).
 */
const ENV_KEYS: Record<Exclude<PlanId, "free">, Record<BillingInterval, string>> = {
  starter: { month: "STRIPE_PRICE_STARTER_MONTHLY", year: "STRIPE_PRICE_STARTER_YEARLY" },
  pro: { month: "STRIPE_PRICE_PRO_MONTHLY", year: "STRIPE_PRICE_PRO_YEARLY" },
  business: { month: "STRIPE_PRICE_BUSINESS_MONTHLY", year: "STRIPE_PRICE_BUSINESS_YEARLY" },
};

export const PRICE_ENV_KEYS = Object.values(ENV_KEYS).flatMap((x) => Object.values(x));

export function priceIdFor(planId: PlanId, interval: BillingInterval): string | null {
  if (planId === "free") return null;
  return process.env[ENV_KEYS[planId][interval]] || null;
}

export function planFromPriceId(priceId: string | null | undefined): { planId: PlanId; interval: BillingInterval } | null {
  if (!priceId) return null;
  for (const [planId, byInterval] of Object.entries(ENV_KEYS) as [PlanId, Record<BillingInterval, string>][])
    for (const [interval, key] of Object.entries(byInterval) as [BillingInterval, string][])
      if (process.env[key] && process.env[key] === priceId) return { planId, interval };
  return null;
}
