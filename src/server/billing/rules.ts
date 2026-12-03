/**
 * Pure billing rules (no I/O) — unit-tested in tests/unit/billing-rules.test.ts.
 * Prices, quotas and features come from src/lib/plans.ts only.
 */
import { PLAN_IDS, USAGE_ALERT_THRESHOLDS, getPlan, type BillingInterval, type PlanId, type PlanVersion } from "@/lib/plans";

export type UsageKind = "scan" | "assistant";

/** Provider statuses that grant the paid plan's rights. past_due = grace period while the provider retries. */
const ENTITLED_STATUSES = new Set(["active", "trialing", "past_due"]);

export type SubscriptionLike = {
  planId: string;
  planVersion: string;
  interval: string;
  status: string;
  currentPeriodStart: Date;
  currentPeriodEnd: Date;
  cancelAtPeriodEnd: boolean;
};

/** The plan an organization is entitled to right now. No subscription / ended subscription = Free. */
export function effectivePlan(sub: SubscriptionLike | null | undefined, now = new Date()): { plan: PlanVersion; paid: boolean } {
  if (!sub || !ENTITLED_STATUSES.has(sub.status)) return { plan: getPlan("free"), paid: false };
  // Safety net if a "deleted" webhook was missed: paid access ends with the period (+1 day grace for clock skew / renewal latency).
  if (sub.currentPeriodEnd.getTime() + 86_400_000 < now.getTime()) return { plan: getPlan("free"), paid: false };
  const plan = getPlan(sub.planId, sub.planVersion);
  return { plan, paid: plan.id !== "free" };
}

function addMonthsClamped(anchor: Date, months: number) {
  const y = anchor.getUTCFullYear();
  const m = anchor.getUTCMonth() + months;
  const target = new Date(Date.UTC(y, m, 1, anchor.getUTCHours(), anchor.getUTCMinutes(), anchor.getUTCSeconds(), anchor.getUTCMilliseconds()));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(anchor.getUTCDate(), lastDay));
  return target;
}

/**
 * Monthly quota window containing `now`, anchored on `anchor` (the subscription's period start, so a yearly
 * plan still renews quotas every month on the same day). Without an anchor: calendar month (UTC).
 * No rollover: each window has its own counter.
 */
export function usageWindow(anchor: Date | null | undefined, now = new Date()): { start: Date; end: Date } {
  if (!anchor) {
    const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    return { start, end: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)) };
  }
  let k = (now.getUTCFullYear() - anchor.getUTCFullYear()) * 12 + (now.getUTCMonth() - anchor.getUTCMonth());
  let start = addMonthsClamped(anchor, k);
  while (start.getTime() > now.getTime()) start = addMonthsClamped(anchor, --k);
  let end = addMonthsClamped(anchor, k + 1);
  while (end.getTime() <= now.getTime()) {
    start = end;
    end = addMonthsClamped(anchor, ++k + 1);
  }
  return { start, end };
}

export function limitFor(plan: PlanVersion, kind: UsageKind) {
  return kind === "scan" ? plan.scansPerMonth : plan.assistantPerMonth;
}

/** Thresholds (80, 100) newly crossed when usage goes from `before` to `after`. */
export function crossedThresholds(before: number, after: number, limit: number): number[] {
  if (limit <= 0) return [];
  return USAGE_ALERT_THRESHOLDS.filter((t) => before * 100 < t * limit && after * 100 >= t * limit);
}

export function usageLevel(used: number, limit: number): "ok" | "warning" | "exhausted" {
  if (limit <= 0) return used > 0 ? "exhausted" : "ok";
  if (used >= limit) return "exhausted";
  if (used * 100 >= USAGE_ALERT_THRESHOLDS[0] * limit) return "warning";
  return "ok";
}

const RANK: Record<PlanId, number> = { free: 0, starter: 1, pro: 2, business: 3 };

/**
 * upgrade  = immediate, prorated (higher plan, or same plan monthly → yearly);
 * downgrade = at the next renewal (lower plan, or same plan yearly → monthly; to Free = cancellation at period end);
 * none = same plan and interval.
 */
export function changeKind(from: { planId: PlanId; interval: BillingInterval }, to: { planId: PlanId; interval: BillingInterval }): "upgrade" | "downgrade" | "none" {
  if (RANK[to.planId] > RANK[from.planId]) return "upgrade";
  if (RANK[to.planId] < RANK[from.planId]) return "downgrade";
  if (to.planId === "free" || to.interval === from.interval) return "none";
  return to.interval === "year" ? "upgrade" : "downgrade";
}

export function parsePlanSelection(plan?: string | null, interval?: string | null): { planId: PlanId; interval: BillingInterval } | null {
  if (!plan || !(PLAN_IDS as readonly string[]).includes(plan)) return null;
  const iv = interval === "year" || interval === "yearly" || interval === "annual" ? "year" : interval === "month" || interval === "monthly" || !interval ? "month" : null;
  if (!iv) return null;
  return { planId: plan as PlanId, interval: iv };
}

/** Members + pending invitations must fit in maxUsers. */
export function seatsAvailable(plan: PlanVersion, activeMembers: number, pendingInvites: number) {
  return Math.max(0, plan.maxUsers - activeMembers - pendingInvites);
}

export function storageAllows(plan: PlanVersion, usedBytes: number, incomingBytes: number) {
  return usedBytes + incomingBytes <= plan.storageMb * 1024 * 1024;
}
