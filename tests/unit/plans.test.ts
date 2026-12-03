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
  it("has the four plans in order, Free without charge", () => {
    expect(PLAN_IDS).toEqual(["free", "starter", "pro", "business"]);
    expect(isPaidPlan("free")).toBe(false);
    expect(isPaidPlan("pro")).toBe(true);
    expect(getPlan("nope").id).toBe("free");
  });

  it("formats euro cents per locale", () => {
    expect(formatPrice(0)).toBe("0\u00a0€");
    expect(formatPrice(399)).toBe("3,99\u00a0€");
    expect(formatPrice(12999, "fr")).toBe("129,99\u00a0€");
    expect(formatPrice(34999, "en")).toBe("€349.99");
  });

  it("computes the yearly monthly equivalents shown on the pricing page", () => {
    expect(formatPrice(yearlyMonthlyEquivalent("starter"), "en")).toBe("€3.33");
    expect(formatPrice(yearlyMonthlyEquivalent("pro"), "en")).toBe("€6.67");
    expect(formatPrice(yearlyMonthlyEquivalent("business"), "en")).toBe("€16.67");
    expect(yearlyMonthlyEquivalent("free")).toBe(0);
  });

  it("yearly billing saves about 16.5 %", () => {
    for (const id of ["starter", "pro", "business"] as const) {
      expect(yearlySavingPct(id)).toBeGreaterThanOrEqual(16.4);
      expect(yearlySavingPct(id)).toBeLessThanOrEqual(16.7);
    }
    expect(yearlySavingPct("starter")).toBe(16.5);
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

  it("matches the 2026-12 grid", () => {
    const grid = PLAN_IDS.map((id) => [PLANS[id].price.month, PLANS[id].price.year, PLANS[id].scansPerMonth]);
    expect(grid).toEqual([[0, 0, 20], [399, 3999, 100], [799, 7999, 500], [1999, 19999, 2000]]);
  });

  it("every paid plan includes at least twice the benchmark scans for a lower list price", () => {
    for (const row of COMPETITOR_BENCHMARK.rows) {
      expect(PLANS[row.plan].scansPerMonth).toBeGreaterThanOrEqual(row.scans * 2);
      expect(benchmarkSavingPct(row, "month")).toBeGreaterThan(55);
      expect(benchmarkSavingPct(row, "year")).toBeGreaterThan(55);
    }
  });
});
