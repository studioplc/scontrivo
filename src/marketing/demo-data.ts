/**
 * Illustrative example documents for the public, client-side demo. No real merchant, person or rate.
 * Reference currency: EUR. Exchange rates are illustrative examples, labelled as such wherever shown.
 */
export const BASE_SYMBOL = "€";
export const BASE_CODE = "EUR";

export const DEMO_EXAMPLES = [
  {
    id: "restaurant",
    merchant: "Le Comptoir des Halles",
    address: "14 rue Montorgueil, 75002 Paris",
    date: "2026-11-28",
    currency: "EUR",
    symbol: "€",
    lines: [
      { label: "Menu déjeuner × 2", amount: 52 },
      { label: "Café × 2", amount: 6 },
      { label: "Eau minérale", amount: 4.5 },
    ],
    service: 0,
    tax: 0,
    total: 62.5,
    rate: 1,
  },
  {
    id: "invoice",
    merchant: "Northwind Studio Ltd",
    address: "21 Fictional Lane, London EC2A",
    date: "2026-11-14",
    currency: "GBP",
    symbol: "£",
    lines: [{ label: "Design tools — annual seat", amount: 200 }],
    service: 0,
    tax: 40,
    total: 240,
    rate: 1.17,
  },
  {
    id: "taxi",
    merchant: "Metro Cab Co.",
    address: "JFK → Midtown, New York",
    date: "2026-11-03",
    currency: "USD",
    symbol: "US$",
    lines: [{ label: "Fare", amount: 32 }],
    service: 6.5,
    tax: 0,
    total: 38.5,
    rate: 0.92,
  },
] as const;

export type DemoExample = (typeof DEMO_EXAMPLES)[number];
export type DemoId = DemoExample["id"];

/** Example transactions for the multi-currency section, with illustrative (not live) EUR rates. */
export const CURRENCY_SHOWCASE = [
  { currency: "JPY", symbol: "¥", amount: 3200, digits: 0, rate: 0.0061 },
  { currency: "GBP", symbol: "£", amount: 42, digits: 2, rate: 1.17 },
  { currency: "USD", symbol: "US$", amount: 38.5, digits: 2, rate: 0.92 },
] as const;

/** Round to cents (avoids float artefacts such as 300.29999). */
export function toBase(amount: number, rate: number) {
  return Math.round(amount * rate * 100) / 100;
}
