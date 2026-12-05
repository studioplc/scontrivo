import { describe, expect, it } from "vitest";
import { changeKind, crossedThresholds, effectivePlan, parsePlanSelection, seatsAvailable, storageAllows, usageLevel, usageWindow } from "@/server/billing/rules";
import { PLANS, getPlan, scansForPages } from "@/lib/plans";

const d = (s: string) => new Date(s);
const sub = (over: Partial<Parameters<typeof effectivePlan>[0] & object> = {}) => ({
  planId: "pro", planVersion: "2026-12", interval: "year", status: "active",
  currentPeriodStart: d("2026-01-31T10:00:00Z"), currentPeriodEnd: d("2027-01-31T10:00:00Z"), cancelAtPeriodEnd: false, ...over,
});

describe("effective plan", () => {
  it("no subscription = Free", () => {
    expect(effectivePlan(null).plan.id).toBe("free");
    expect(effectivePlan(null).plan.scansPerMonth).toBe(20);
  });
  it("active / trialing / past_due grant the paid plan", () => {
    for (const status of ["active", "trialing", "past_due"]) expect(effectivePlan(sub({ status }), d("2026-06-01T00:00:00Z")).plan.id).toBe("pro");
  });
  it("incomplete, canceled, unpaid do not grant rights (never activated on the success page)", () => {
    for (const status of ["incomplete", "incomplete_expired", "canceled", "unpaid", "paused"]) expect(effectivePlan(sub({ status }), d("2026-06-01T00:00:00Z")).plan.id).toBe("free");
  });
  it("cancel at period end keeps paid access until the end, then Free", () => {
    const s = sub({ cancelAtPeriodEnd: true });
    expect(effectivePlan(s, d("2027-01-30T00:00:00Z")).paid).toBe(true);
    expect(effectivePlan(s, d("2027-02-05T00:00:00Z")).plan.id).toBe("free");
  });
  it("unknown legacy version falls back to the current version of the plan", () => {
    expect(effectivePlan(sub({ planVersion: "1999-01" }), d("2026-06-01T00:00:00Z")).plan).toBe(PLANS.pro);
  });
});

describe("monthly quota window (renewed monthly, also on yearly plans)", () => {
  it("calendar month without anchor", () => {
    const w = usageWindow(null, d("2026-12-03T12:00:00Z"));
    expect(w.start.toISOString()).toBe("2026-12-01T00:00:00.000Z");
    expect(w.end.toISOString()).toBe("2027-01-01T00:00:00.000Z");
  });
  it("anchored on the subscription start, every month of a yearly plan", () => {
    const anchor = d("2026-03-15T09:30:00Z");
    expect(usageWindow(anchor, d("2026-03-15T09:30:00Z")).start.toISOString()).toBe("2026-03-15T09:30:00.000Z");
    expect(usageWindow(anchor, d("2026-03-15T09:29:59Z")).start.toISOString()).toBe("2026-02-15T09:30:00.000Z");
    const w = usageWindow(anchor, d("2026-11-20T00:00:00Z"));
    expect(w.start.toISOString()).toBe("2026-11-15T09:30:00.000Z");
    expect(w.end.toISOString()).toBe("2026-12-15T09:30:00.000Z");
  });
  it("clamps month-end anchors (31st → 28/29 Feb)", () => {
    const anchor = d("2026-01-31T00:00:00Z");
    const feb = usageWindow(anchor, d("2026-03-01T00:00:00Z"));
    expect(feb.start.toISOString()).toBe("2026-02-28T00:00:00.000Z");
    expect(feb.end.toISOString()).toBe("2026-03-31T00:00:00.000Z");
  });
  it("windows are contiguous and contain now", () => {
    const anchor = d("2025-08-31T23:59:00Z");
    for (let t = d("2025-09-01T00:00:00Z").getTime(); t < d("2027-09-01T00:00:00Z").getTime(); t += 86_400_000 * 3.7) {
      const w = usageWindow(anchor, new Date(t));
      expect(w.start.getTime()).toBeLessThanOrEqual(t);
      expect(w.end.getTime()).toBeGreaterThan(t);
      expect(usageWindow(anchor, w.end).start.getTime()).toBe(w.end.getTime());
    }
  });
});

describe("alerts and levels", () => {
  it("fires 80 % and 100 % once when crossed", () => {
    expect(crossedThresholds(7, 8, 10)).toEqual([80]);
    expect(crossedThresholds(8, 9, 10)).toEqual([]);
    expect(crossedThresholds(9, 10, 10)).toEqual([100]);
    expect(crossedThresholds(0, 10, 10)).toEqual([80, 100]);
    expect(crossedThresholds(199, 200, 250)).toEqual([80]);
    expect(crossedThresholds(0, 5, 0)).toEqual([]);
  });
  it("levels", () => {
    expect(usageLevel(0, 10)).toBe("ok");
    expect(usageLevel(8, 10)).toBe("warning");
    expect(usageLevel(10, 10)).toBe("exhausted");
    expect(usageLevel(0, 0)).toBe("ok");
  });
});

describe("plan changes", () => {
  it("upgrade immediate, downgrade at renewal", () => {
    expect(changeKind({ planId: "free", interval: "month" }, { planId: "pro", interval: "month" })).toBe("upgrade");
    expect(changeKind({ planId: "pro", interval: "year" }, { planId: "ultra", interval: "month" })).toBe("upgrade");
    expect(changeKind({ planId: "pro", interval: "month" }, { planId: "pro", interval: "year" })).toBe("upgrade");
    expect(changeKind({ planId: "pro", interval: "year" }, { planId: "pro", interval: "month" })).toBe("downgrade");
    expect(changeKind({ planId: "ultra", interval: "month" }, { planId: "pro", interval: "year" })).toBe("downgrade");
    expect(changeKind({ planId: "pro", interval: "month" }, { planId: "free", interval: "month" })).toBe("downgrade");
    expect(changeKind({ planId: "pro", interval: "month" }, { planId: "pro", interval: "month" })).toBe("none");
  });
  it("parses ?plan=&interval=", () => {
    expect(parsePlanSelection("pro", "year")).toEqual({ planId: "pro", interval: "year" });
    expect(parsePlanSelection("ultra", null)).toEqual({ planId: "ultra", interval: "month" });
    expect(parsePlanSelection("business", "month")).toBeNull(); // retired plan
    expect(parsePlanSelection("gold", "year")).toBeNull();
    expect(parsePlanSelection("pro", "weekly")).toBeNull();
  });
});

describe("seats, storage, scans", () => {
  it("members + pending invitations fit in maxUsers", () => {
    expect(seatsAvailable(getPlan("free"), 1, 0)).toBe(0);
    expect(seatsAvailable(getPlan("pro"), 1, 1)).toBe(1);
    expect(seatsAvailable(getPlan("pro"), 3, 2)).toBe(0);
  });
  it("storage quota in MB of originals", () => {
    const free = getPlan("free");
    expect(storageAllows(free, 249 * 1024 * 1024, 1024 * 1024)).toBe(true);
    expect(storageAllows(free, 250 * 1024 * 1024, 1)).toBe(false);
  });
  it("a scan covers up to 3 pages", () => {
    expect([1, 2, 3, 4, 6, 7, 30].map(scansForPages)).toEqual([1, 1, 1, 2, 2, 3, 10]);
  });
});
