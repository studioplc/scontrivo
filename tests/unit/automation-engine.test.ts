import { describe, expect, it } from "vitest";
import { evaluate, reliabilityScore, DEFAULT_ENGINE_SETTINGS, type Facts, type EngineSettings } from "@/server/automation/engine";

const today = new Date("2026-12-03T12:00:00Z");

/** A perfectly legible HKD restaurant receipt (scenario 1 + service charge, scenario 4). */
function facts(p: Partial<Facts> = {}): Facts {
  return {
    isExpenseDocument: true,
    documentType: "restaurant_bill",
    merchantName: "Lotus Garden Kitchen",
    merchantId: "m1",
    date: "2026-11-28",
    currency: "HKD",
    total: "495.00",
    subtotal: "450.00",
    taxTotal: null,
    serviceCharge: "45.00",
    tip: null,
    discount: null,
    lineItemAmounts: ["276.00", "84.00", "90.00"],
    totalCandidates: [],
    confidence: { overall: 0.97, merchant: 0.98, date: 0.97, currency: 0.97, total: 0.99 },
    aiWarnings: [],
    illegibleFields: [],
    multipleTransactions: false,
    quality: { kind: "image", blurScore: 320, lowResolution: false },
    confirmed: [],
    acknowledged: [],
    category: { id: "cat-meals", source: "merchant" },
    baseCurrency: "HKD",
    fx: { needed: false, available: true, baseAmount: "495.00", automatic: true },
    duplicates: [],
    merchantHistory: { count: 5, medianBase: "420", currencies: ["HKD"] },
    today,
    ...p,
  };
}
const settings = (p: Partial<EngineSettings> = {}): EngineSettings => ({ ...DEFAULT_ENGINE_SETTINGS, ...p });
const codes = (r: ReturnType<typeof evaluate>) => r.issues.map((i) => i.code);

describe("validation engine", () => {
  it("auto-validates a perfectly legible HKD receipt with service charge (Smart Review)", () => {
    const r = evaluate(facts(), settings());
    expect(r.score).toBeGreaterThanOrEqual(95);
    expect(r.decision).toBe("AUTO_VALIDATED");
    expect(r.issues.filter((i) => i.severity !== "info")).toEqual([]);
  });

  it("auto-validates a EUR PDF invoice when the historical rate is available", () => {
    const r = evaluate(facts({ documentType: "invoice", currency: "EUR", total: "240.00", subtotal: "200.00", taxTotal: "40.00", serviceCharge: null, lineItemAmounts: [], quality: { kind: "pdf", blurScore: null, lowResolution: false }, fx: { needed: true, available: true, baseAmount: "1980.00", automatic: true }, merchantHistory: null, category: { id: "cat-sw", source: "rule" } }), settings());
    expect(r.decision).toBe("AUTO_VALIDATED");
  });

  it("never counts missing data as verified, and drops non-applicable criteria", () => {
    const withDetail = reliabilityScore(facts());
    const bare = reliabilityScore(facts({ subtotal: null, serviceCharge: null, lineItemAmounts: [] }));
    expect(bare.breakdown.find((l) => l.criterion === "arithmetic")!.applicable).toBe(false);
    expect(bare.score).toBeGreaterThanOrEqual(95); // a ticket with only a total is not penalised
    const noCurrency = reliabilityScore(facts({ currency: null }));
    expect(noCurrency.breakdown.find((l) => l.criterion === "currency")!.earned).toBe(0);
    expect(noCurrency.score).toBeLessThan(withDetail.score);
  });

  it("asks for the currency when it is missing (scenario 8) — even in Autopilot, with quick answers", () => {
    const r = evaluate(facts({ currency: null }), settings({ mode: "AUTOPILOT" }));
    expect(r.decision).toBe("REVIEW_REQUIRED");
    const issue = r.issues.find((i) => i.code === "currency_missing")!;
    expect(issue.severity).toBe("blocking");
    expect(issue.options!.map((o) => o.value)).toContain("HKD");
  });

  it("flags an ambiguous « $ » as significant", () => {
    const r = evaluate(facts({ confidence: { overall: 0.9, merchant: 0.95, date: 0.95, currency: 0.5, total: 0.95 } }), settings({ mode: "AUTOPILOT" }));
    expect(codes(r)).toContain("currency_uncertain");
    expect(r.decision).toBe("REVIEW_REQUIRED");
  });

  it("offers the candidate totals when the arithmetic does not add up (scenario 9)", () => {
    const r = evaluate(facts({ total: "450.00" }), settings());
    const issue = r.issues.find((i) => i.code === "total_uncertain")!;
    expect(issue.options!.map((o) => o.value)).toEqual(["450.00", "495.00"]);
    expect(r.decision).not.toBe("AUTO_VALIDATED");
  });

  it("requires a correction when the total cannot be read or the photo is illegible (scenario 7)", () => {
    expect(evaluate(facts({ total: null }), settings({ mode: "AUTOPILOT" })).decision).toBe("CORRECTION_REQUIRED");
    const blurry = evaluate(facts({ quality: { kind: "image", blurScore: 12, lowResolution: false }, confidence: { overall: 0.4, merchant: 0.4, date: 0.4, currency: 0.5, total: 0.4 } }), settings({ mode: "AUTOPILOT" }));
    expect(blurry.decision).toBe("CORRECTION_REQUIRED");
    expect(codes(blurry)).toContain("illegible");
  });

  it("detects an exact duplicate (same file) and a probable one (scenarios 10–11)", () => {
    const exact = evaluate(facts({ duplicates: [{ kind: "EXACT", expenseId: "e0", reasons: ["Fichier identique (SHA-256)"] }] }), settings());
    expect(exact.decision).toBe("DUPLICATE_DETECTED");
    const probable = evaluate(facts({ duplicates: [{ kind: "PROBABLE", expenseId: "e0", candidateId: "d1", reasons: ["Même fournisseur", "Même montant", "Même date"] }] }), settings({ mode: "AUTOPILOT" }));
    expect(probable.decision).toBe("REVIEW_REQUIRED");
    expect(probable.issues.find((i) => i.code === "duplicate_probable")!.duplicateExpenseId).toBe("e0");
    expect(evaluate(facts({ duplicates: [{ kind: "PROBABLE", expenseId: "e0", reasons: ["x"] }] }), settings({ duplicateDetection: false })).decision).toBe("AUTO_VALIDATED");
  });

  it("blocks validation when the exchange rate is unavailable (scenario 14)", () => {
    const r = evaluate(facts({ currency: "USD", fx: { needed: true, available: false, baseAmount: "0", automatic: true } }), settings({ mode: "AUTOPILOT" }));
    expect(r.decision).toBe("REVIEW_REQUIRED");
    expect(codes(r)).toContain("fx_missing");
  });

  it("applies the organisation's mandatory review rules in every mode (scenario 19)", () => {
    const above = evaluate(facts({ total: "6000.00", subtotal: null, serviceCharge: null, lineItemAmounts: [], fx: { needed: false, available: true, baseAmount: "6000.00", automatic: true } }), settings({ mode: "AUTOPILOT", reviewAboveAmount: "5000" }));
    expect(codes(above)).toContain("rule_amount");
    expect(above.decision).toBe("REVIEW_REQUIRED");
    expect(evaluate(facts(), settings({ mode: "AUTOPILOT", reviewCategoryIds: ["cat-meals"] })).decision).toBe("REVIEW_REQUIRED");
    expect(evaluate(facts(), settings({ mode: "AUTOPILOT", reviewMerchantIds: ["m1"] })).decision).toBe("REVIEW_REQUIRED");
  });

  it("sends credit notes and refunds to review by default (scenario 20)", () => {
    const refund = facts({ documentType: "credit_note", total: "-120.00", subtotal: null, serviceCharge: null, lineItemAmounts: [] });
    expect(evaluate(refund, settings({ mode: "AUTOPILOT" })).decision).toBe("REVIEW_REQUIRED");
    expect(evaluate(refund, settings({ mode: "AUTOPILOT", reviewCreditNotes: false })).decision).toBe("AUTO_VALIDATED");
  });

  it("asks for a correction when the document is not an expense (scenario 21)", () => {
    expect(evaluate(facts({ isExpenseDocument: false, documentType: "other" }), settings()).decision).toBe("CORRECTION_REQUIRED");
  });

  it("Manual Review always requires a human, Autopilot tolerates minor alerts, Smart Review does not", () => {
    expect(evaluate(facts(), settings({ mode: "MANUAL_REVIEW" })).decision).toBe("REVIEW_REQUIRED");
    const unusual = facts({ total: "2400.00", subtotal: null, serviceCharge: null, lineItemAmounts: [], fx: { needed: false, available: true, baseAmount: "2400.00", automatic: true } });
    expect(codes(evaluate(unusual, settings()))).toContain("unusual_amount");
    expect(evaluate(unusual, settings({ mode: "SMART_REVIEW" })).decision).toBe("REVIEW_REQUIRED");
    expect(evaluate(unusual, settings({ mode: "AUTOPILOT" })).decision).toBe("AUTO_VALIDATED");
  });

  it("never lets a high score bypass a blocking control", () => {
    const r = evaluate(facts({ multipleTransactions: true }), settings({ mode: "AUTOPILOT", autoValidateScore: 0, reviewScore: 0 }));
    expect(r.decision).toBe("CORRECTION_REQUIRED");
  });

  it("treats human-confirmed fields as certain and finalises after a targeted correction", () => {
    const ambiguous = facts({ confidence: { overall: 0.9, merchant: 0.95, date: 0.95, currency: 0.4, total: 0.95 } });
    expect(evaluate(ambiguous, settings()).decision).toBe("REVIEW_REQUIRED");
    expect(evaluate({ ...ambiguous, confirmed: ["currency"] }, settings(), { humanReviewed: true }).decision).toBe("AUTO_VALIDATED");
    // acknowledged minor alerts disappear, blocking ones never do
    const unusual = facts({ total: "2400.00", subtotal: null, serviceCharge: null, lineItemAmounts: [], fx: { needed: false, available: true, baseAmount: "2400.00", automatic: true } });
    expect(evaluate({ ...unusual, acknowledged: ["unusual_amount"] }, settings(), { humanReviewed: true }).decision).toBe("AUTO_VALIDATED");
    expect(evaluate({ ...facts({ total: null }), acknowledged: ["total_missing"] }, settings(), { humanReviewed: true }).decision).toBe("CORRECTION_REQUIRED");
  });

  it("does not assume Hong Kong receipts carry VAT, and flags a tax line as minor only", () => {
    const r = evaluate(facts({ taxTotal: "45.00", serviceCharge: null }), settings());
    expect(r.issues.find((i) => i.code === "hk_tax")?.severity).toBe("minor");
  });
});
