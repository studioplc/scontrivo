import { describe, expect, it } from "vitest";
import { resolvePaymentMethod, type PmCandidate } from "@/lib/payment-methods";

const ME = "user-me";
const pro: PmCandidate = { id: "pro", type: "credit_card", last4: "4242", ownerId: ME };
const perso: PmCandidate = { id: "perso", type: "debit_card", last4: null, ownerId: ME };
const company: PmCandidate = { id: "company", type: "company_card", last4: "1881", ownerId: null };
const cash: PmCandidate = { id: "cash", type: "cash", last4: null, ownerId: null };
const wallet: PmCandidate = { id: "alipay", type: "mobile_wallet", last4: null, ownerId: ME };
const all = [pro, perso, company, cash, wallet];
const r = (cardLast4: string | null, paymentType: string | null, defaultId: string | null = null, list = all) =>
  resolvePaymentMethod({ cardLast4, paymentType }, list, { ownerId: ME, defaultId });

describe("payment method recognition", () => {
  it("recognises a card by the last 4 digits printed on the receipt", () => {
    expect(r("4242", "credit_card")).toEqual({ id: "pro", source: "card" });
    expect(r("1881", null)).toEqual({ id: "company", source: "card" });
  });

  it("prefers the owner's personal card when a shared one has the same digits", () => {
    const dup = { ...company, last4: "4242" };
    expect(r("4242", null, null, [pro, dup])).toEqual({ id: "pro", source: "card" });
  });

  it("uses the payment type when exactly one method fits", () => {
    expect(r(null, "cash")).toEqual({ id: "cash", source: "type" });
    expect(r(null, "alipay")).toEqual({ id: "alipay", source: "type" });
  });

  it("never guesses between a personal card and the company card", () => {
    expect(r(null, "credit_card")).toBeNull();
    expect(r(null, "credit_card", "perso")).toEqual({ id: "perso", source: "default" });
  });

  it("a card with other known digits is not the one on the receipt", () => {
    // receipt shows 9999: neither 4242 nor 1881; only the card without digits remains compatible
    expect(r("9999", "credit_card")).toEqual({ id: "perso", source: "type" });
  });

  it("falls back to the default method unless the receipt contradicts it", () => {
    expect(r(null, null, "pro")).toEqual({ id: "pro", source: "default" });
    expect(r(null, "cash", "pro", [pro, perso])).toBeNull(); // paid cash, default is a card
    expect(r("1111", null, "pro", [pro])).toBeNull(); // other card digits than the default's
  });

  it("returns nothing without any clue nor default", () => {
    expect(r(null, null)).toBeNull();
    expect(r(null, "credit_card", null, [])).toBeNull();
  });
});
