import { describe, expect, it } from "vitest";
import {
  COMPETITOR_BENCHMARK,
  PLANS,
  PLAN_IDS,
  benchmarkSavingPct,
  formatPrice,
  getPlan,
  isPaidPlan,
  scansForPages,
  yearlyMonthlyEquivalent,
  yearlySavingPct,
} from "@/lib/plans";

describe("plans", () => {
  it("has the three plans in order, Free without charge", () => {
    expect(PLAN_IDS).toEqual(["free", "pro", "ultra"]);
    expect(isPaidPlan("free")).toBe(false);
    expect(isPaidPlan("pro")).toBe(true);
    expect(getPlan("nope").id).toBe("free");
  });

  it("formats euro cents per locale", () => {
    expect(formatPrice(0)).toBe("0\u00a0€");
    expect(formatPrice(499)).toBe("4,99\u00a0€");
    expect(formatPrice(12999, "fr")).toBe("129,99\u00a0€");
    expect(formatPrice(34999, "en")).toBe("€349.99");
  });

  it("computes the yearly monthly equivalents shown on the pricing page", () => {
    expect(formatPrice(yearlyMonthlyEquivalent("pro"), "en")).toBe("€4.17");
    expect(formatPrice(yearlyMonthlyEquivalent("ultra"), "en")).toBe("€8.33");
    expect(yearlyMonthlyEquivalent("free")).toBe(0);
  });

  it("yearly billing saves about 16.5 %", () => {
    for (const id of ["pro", "ultra"] as const) {
      expect(yearlySavingPct(id)).toBeGreaterThanOrEqual(16.4);
      expect(yearlySavingPct(id)).toBeLessThanOrEqual(16.7);
    }
    expect(yearlySavingPct("pro")).toBe(16.5);
    expect(yearlySavingPct("free")).toBe(0);
  });

  it("counts one scan per started group of 3 pages", () => {
    expect(scansForPages(0)).toBe(1);
    expect(scansForPages(1)).toBe(1);
    expect(scansForPages(3)).toBe(1);
    expect(scansForPages(4)).toBe(2);
    expect(scansForPages(6)).toBe(2);
    expect(scansForPages(30)).toBe(10);
  });

  it("matches the 2026-12b grid", () => {
    const grid = PLAN_IDS.map((id) => [PLANS[id].price.month, PLANS[id].price.year, PLANS[id].scansPerMonth]);
    expect(grid).toEqual([[0, 0, 20], [499, 4999, 300], [999, 9999, 1000]]);
  });

  it("every paid plan includes at least the benchmark scans for a much lower list price", () => {
    for (const row of COMPETITOR_BENCHMARK.rows) {
      expect(PLANS[row.plan].scansPerMonth).toBeGreaterThanOrEqual(row.scans);
      expect(benchmarkSavingPct(row, "month")).toBeGreaterThan(80);
      expect(benchmarkSavingPct(row, "year")).toBeGreaterThan(80);
    }
  });
});
