import { describe, expect, it } from "vitest";
import { runChecks } from "@/server/ai/checks";
import type { Extraction } from "@/server/ai/schema";

const base = (t: Partial<Extraction["transaction"]>, extra: Partial<Extraction> = {}): Extraction => ({
  is_expense_document: true,
  document_type: "receipt",
  line_items: [],
  warnings: [],
  confidence: { overall: 0.95, currency: 0.95 },
  transaction: { date: "2026-11-20", currency: "HKD", total: "110.00", subtotal: "100.00", tax_total: null, service_charge: "10.00", tip: null, discount: null, card_last_four: null, ...t },
  ...extra,
} as unknown as Extraction);
const today = new Date("2026-12-03T00:00:00Z");
const ids = (x: Extraction) => runChecks(x, { reviewThreshold: 0.85, today }).checks.filter((c) => !c.ok).map((c) => c.id);

describe("deterministic extraction checks", () => {
  it("accepts a consistent HK receipt with 10% service charge", () => {
    const r = runChecks(base({}), { reviewThreshold: 0.85, today });
    expect(r.checks.filter((c) => !c.ok)).toEqual([]);
    expect(r.reviewRequired).toBe(false);
  });
  it("flags amounts that don't add up", () => expect(ids(base({ total: "150.00" }))).toContain("arithmetic"));
  it("flags missing total, currency and date", () => expect(ids(base({ total: null, currency: null, date: null }))).toEqual(expect.arrayContaining(["total", "currency", "date"])));
  it("flags VAT on a HKD receipt (Hong Kong has no VAT)", () => expect(ids(base({ tax_total: "5.00", total: "115.00" }))).toContain("hk_tax"));
  it("flags future dates", () => expect(ids(base({ date: "2027-01-15" }))).toContain("date"));
  it("flags card numbers that are not exactly 4 digits", () => expect(ids(base({ card_last_four: "4111111111111111" }))).toContain("card"));
  it("requires review on low confidence", () => {
    const r = runChecks(base({}, { confidence: { overall: 0.5, currency: 0.9 } } as Partial<Extraction>), { reviewThreshold: 0.85, today });
    expect(r.reviewRequired).toBe(true);
  });
  it("flags non-expense documents", () => expect(ids(base({}, { is_expense_document: false }))).toContain("not_expense"));
});
