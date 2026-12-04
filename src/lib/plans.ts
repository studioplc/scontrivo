/**
 * DolceBazar commercial offer — the single source of truth for plans, prices, quotas and features.
 * Used by the landing page, /pricing, /checkout, Settings → Billing and the server-side entitlement checks.
 * Never hard-code a price or quota elsewhere.
 *
 * Prices are in euro cents, excluding applicable taxes.
 * Payment-provider price IDs live server-side only (src/server/billing/prices.ts), never here.
 *
 * Versioning: when prices or quotas change, add a new PlanVersion entry (new `version` string) and keep the
 * previous one: existing subscriptions keep the version they subscribed to (BillingSubscription.planVersion).
 */

export const PLAN_IDS = ["free", "starter", "pro", "business"] as const;
export type PlanId = (typeof PLAN_IDS)[number];
export type BillingInterval = "month" | "year";

export type ReportsLevel = "basic" | "full";
export type SupportLevel = "docs" | "email" | "priority_email";

export interface PlanVersion {
  id: PlanId;
  version: string;
  /** Euro cents, excluding taxes. */
  price: { month: number; year: number };
  /** AI scans per monthly cycle (pooled per organization, renewed monthly even on yearly billing, no rollover). */
  scansPerMonth: number;
  maxUsers: number;
  /** Original-document storage quota in MB. */
  storageMb: number;
  /** AI assistant requests per month (separate from scans). 0 = not included. */
  assistantPerMonth: number;
  features: {
    mobileCapture: boolean;
    manualEntry: boolean;
    multiCurrency: boolean;
    duplicateDetection: boolean;
    reports: ReportsLevel; // basic = reports + CSV/PDF with limits; full = all report features
    xlsxAdvancedAnalytics: boolean;
    approvalsAdvancedRoles: boolean;
  };
  support: SupportLevel;
  highlighted?: boolean;
}

export const CURRENT_PLAN_VERSION = "2026-12";

export const PLANS: Record<PlanId, PlanVersion> = {
  free: {
    id: "free",
    version: CURRENT_PLAN_VERSION,
    price: { month: 0, year: 0 },
    scansPerMonth: 20,
    maxUsers: 1,
    storageMb: 250,
    assistantPerMonth: 0,
    features: { mobileCapture: true, manualEntry: true, multiCurrency: true, duplicateDetection: true, reports: "basic", xlsxAdvancedAnalytics: false, approvalsAdvancedRoles: false },
    support: "docs",
  },
  starter: {
    id: "starter",
    version: CURRENT_PLAN_VERSION,
    price: { month: 399, year: 3999 },
    scansPerMonth: 100,
    maxUsers: 3,
    storageMb: 2048,
    assistantPerMonth: 0,
    features: { mobileCapture: true, manualEntry: true, multiCurrency: true, duplicateDetection: true, reports: "full", xlsxAdvancedAnalytics: false, approvalsAdvancedRoles: false },
    support: "email",
  },
  pro: {
    id: "pro",
    version: CURRENT_PLAN_VERSION,
    price: { month: 799, year: 7999 },
    scansPerMonth: 500,
    maxUsers: 5,
    storageMb: 10240,
    assistantPerMonth: 30,
    features: { mobileCapture: true, manualEntry: true, multiCurrency: true, duplicateDetection: true, reports: "full", xlsxAdvancedAnalytics: true, approvalsAdvancedRoles: false },
    support: "email",
    highlighted: true,
  },
  business: {
    id: "business",
    version: CURRENT_PLAN_VERSION,
    price: { month: 1999, year: 19999 },
    scansPerMonth: 2000,
    maxUsers: 10,
    storageMb: 40960,
    assistantPerMonth: 100,
    features: { mobileCapture: true, manualEntry: true, multiCurrency: true, duplicateDetection: true, reports: "full", xlsxAdvancedAnalytics: true, approvalsAdvancedRoles: true },
    support: "priority_email",
  },
};

/** Previous plan versions, kept so existing subscribers keep their terms. Empty at launch. */
export const LEGACY_PLAN_VERSIONS: PlanVersion[] = [];

export function getPlan(id: string | null | undefined, version?: string | null): PlanVersion {
  const pid = (PLAN_IDS as readonly string[]).includes(id ?? "") ? (id as PlanId) : "free";
  if (version && version !== CURRENT_PLAN_VERSION) {
    const legacy = LEGACY_PLAN_VERSIONS.find((p) => p.id === pid && p.version === version);
    if (legacy) return legacy;
  }
  return PLANS[pid];
}

export function isPaidPlan(id: PlanId) {
  return PLANS[id].price.month > 0;
}

/** Monthly equivalent of the yearly price, in cents, rounded to the nearest cent (3999 → 333, 19999 → 1667). */
export function yearlyMonthlyEquivalent(id: PlanId) {
  return Math.round(PLANS[id].price.year / 12);
}

/** Yearly saving vs. twelve monthly payments, as a percentage (≈ 16.5 %). */
export function yearlySavingPct(id: PlanId) {
  const p = PLANS[id].price;
  if (!p.month) return 0;
  return Math.round((1 - p.year / (p.month * 12)) * 1000) / 10;
}

/** Plan prices are in euros: "12,99 €" (fr) / "€12.99" (en) — distinct from the expense currency. */
export function formatPrice(cents: number, locale: string = "fr") {
  const fr = !locale.startsWith("en");
  const v = cents / 100;
  const n = cents === 0 ? "0" : fr ? v.toFixed(2).replace(".", ",") : v.toFixed(2);
  return fr ? `${n}\u00a0€` : `€${n}`;
}

/** Scan accounting: one credit per started group of 3 pages (a 1–3 page receipt = 1 scan). */
export const PAGES_PER_SCAN = 3;
export function scansForPages(pages: number) {
  return Math.max(1, Math.ceil(Math.max(1, pages) / PAGES_PER_SCAN));
}

/** Upload limits shown before payment. */
export const UPLOAD_LIMITS = { maxFileMb: 20, maxPdfPages: 30 } as const;

/** Usage alert thresholds (percent of the monthly scan quota). No overage is ever billed automatically. */
export const USAGE_ALERT_THRESHOLDS = [80, 100] as const;

/**
 * Optional credit packs — NOT active: prices must be validated against real costs first.
 * Kept here so the UI can mention them as "coming later" without inventing availability.
 */
export const CREDIT_PACKS = [
  { id: "pack-50", scans: 50, priceCents: 299, enabled: false },
  { id: "pack-250", scans: 250, priceCents: 1199, enabled: false },
] as const;

/**
 * Competitor benchmark — digital scan volumes and list prices only, in USD (the competitor's own currency).
 * Not shown on the site since DolceBazar prices moved to euros (no like-for-like currency comparison).
 * Rows are the competitor tier closest to each DolceBazar plan; since the 2026-12 grid DolceBazar includes twice the scans.
 * Source checked on the date below; re-check the canonical page before any campaign.
 */
export const COMPETITOR_BENCHMARK = {
  name: "Shoeboxed",
  source: "https://www.shoeboxed.com/pricing",
  checkedOn: "2026-12-03",
  rows: [
    // Matched tier by tier at equal digital-scan volume; competitor tier names are not reproduced.
    { plan: "starter" as PlanId, monthly: 900, yearly: 9700, scans: 50, users: 3 },
    { plan: "pro" as PlanId, monthly: 2900, yearly: 29700, scans: 250, users: 5 },
    { plan: "business" as PlanId, monthly: 7900, yearly: 79700, scans: 1000, users: 10 },
  ],
};

/** Saving of a DolceBazar plan vs. its benchmark row, as a percentage with one decimal (e.g. 55.7). */
export function benchmarkSavingPct(row: (typeof COMPETITOR_BENCHMARK.rows)[number], interval: BillingInterval) {
  const ours = PLANS[row.plan].price[interval];
  const theirs = interval === "month" ? row.monthly : row.yearly;
  return Math.round((1 - ours / theirs) * 1000) / 10;
}
