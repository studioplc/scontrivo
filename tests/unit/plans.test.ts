import { describe, expect, it } from "vitest";
import {
  COMPETITOR_BENCHMARK,
  PLANS,
  PLAN_IDS,
  benchmarkSavingPct,
  formatUsd,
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

  it("formats USD cents", () => {
    expect(formatUsd(0)).toBe("$0");
    expect(formatUsd(399)).toBe("$3.99");
    expect(formatUsd(12999)).toBe("$129.99");
    expect(formatUsd(34999)).toBe("$349.99");
  });

  it("computes the yearly monthly equivalents shown on the pricing page", () => {
    expect(formatUsd(yearlyMonthlyEquivalent("starter"))).toBe("$3.33");
    expect(formatUsd(yearlyMonthlyEquivalent("pro"))).toBe("$10.83");
    expect(formatUsd(yearlyMonthlyEquivalent("business"))).toBe("$29.17");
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

  it("benchmark savings are between 55 % and 59 % at equal scan volumes", () => {
    const expected = { starter: [55.7, 58.8], pro: [55.2, 56.2], business: [55.7, 56.1] } as const;
    for (const row of COMPETITOR_BENCHMARK.rows) {
      expect(row.scans).toBe(PLANS[row.plan].scansPerMonth);
      expect(row.users).toBe(PLANS[row.plan].maxUsers);
      const m = benchmarkSavingPct(row, "month");
      const y = benchmarkSavingPct(row, "year");
      expect([m, y]).toEqual(expected[row.plan as keyof typeof expected]);
      expect(m).toBeGreaterThanOrEqual(55);
      expect(y).toBeLessThanOrEqual(59);
    }
  });
});
