/**
 * Fictional demo documents for the public, client-side demo. No real merchant, person or rate.
 * Exchange rates are illustrative examples, labelled as such wherever shown.
 */
export const DEMO_EXAMPLES = [
  {
    id: "restaurant",
    merchant: "Lotus Garden Kitchen",
    address: "88 Harbour Rd, Wan Chai",
    date: "2026-11-28",
    currency: "HKD",
    symbol: "HK$",
    lines: [
      { label: "Dim sum set × 2", amount: 276 },
      { label: "Char siu bao × 3", amount: 84 },
      { label: "Jasmine tea × 3", amount: 90 },
    ],
    service: 45,
    tax: 0,
    total: 495,
    rate: 1,
  },
  {
    id: "invoice",
    merchant: "Atelier Nord SARL",
    address: "12 rue des Fictions, 75011 Paris",
    date: "2026-11-14",
    currency: "EUR",
    symbol: "€",
    lines: [{ label: "Design tools — annual seat", amount: 200 }],
    service: 0,
    tax: 40,
    total: 240,
    rate: 8.45,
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
    rate: 7.8,
  },
] as const;

export type DemoExample = (typeof DEMO_EXAMPLES)[number];
export type DemoId = DemoExample["id"];

/** Fictional transactions for the multi-currency section, with example (not live) HKD rates. */
export const CURRENCY_SHOWCASE = [
  { currency: "JPY", symbol: "¥", amount: 3200, digits: 0, rate: 0.052 },
  { currency: "EUR", symbol: "€", amount: 86.4, digits: 2, rate: 8.45 },
  { currency: "GBP", symbol: "£", amount: 42, digits: 2, rate: 9.9 },
] as const;

/** Round to cents (avoids float artefacts such as 300.29999). */
export function toBase(amount: number, rate: number) {
  return Math.round(amount * rate * 100) / 100;
}
