import { describe, expect, it } from "vitest";
import { parseSearchQuery } from "@/server/search/parse";

describe("natural search parser", () => {
  it("supplier + year", () => expect(parseSearchQuery("OVH 2026")).toMatchObject({ text: ["ovh"], from: "2026-01-01", to: "2026-12-31" }));
  it("amount threshold with currency", () => expect(parseSearchQuery("> 500 HKD")).toMatchObject({ min: "500", amountCurrency: "HKD" }));
  it("French month name", () => expect(parseSearchQuery("restaurant novembre")).toMatchObject({ text: ["restaurant"], month: 11 }));
  it("reimbursement + currency", () => expect(parseSearchQuery("unreimbursed expenses in USD")).toMatchObject({ reimbursement: "unreimbursed", currency: "USD" }));
  it("missing receipts", () => expect(parseSearchQuery("invoices without receipt")).toMatchObject({ noReceipt: true, documentKind: "invoice" }));
});
