import type { Locale } from "./locale";

/**
 * Illustrative example documents for the public, client-side demo. No real merchant, person or rate.
 * Examples follow the visitor's language: US dollars for English, Brazilian reais for Portuguese,
 * euros (with a local restaurant) elsewhere. Exchange rates are illustrative, labelled as such wherever shown.
 */
export type Money = { code: string; symbol: string };
export type DemoId = "restaurant" | "invoice" | "taxi";
export type DemoExample = {
  id: DemoId;
  merchant: string;
  address: string;
  date: string;
  currency: string;
  symbol: string;
  lines: { label: string; amount: number }[];
  service: number;
  tax: number;
  total: number;
  /** 1 unit of `currency` in the base currency (illustrative). */
  rate: number;
};
export type ShowcaseRow = { currency: string; symbol: string; amount: number; digits: number; rate: number };
export type DemoSet = {
  base: Money;
  examples: DemoExample[];
  /** Multi-currency section; row labels (city, merchant, category) come from the dictionary in the same order. */
  showcase: ShowcaseRow[];
  /** Expense rows shown in the hero film and the dashboard total. */
  hero: { rows: [string, string][]; newRow: string; amounts: [number, number, number]; dashTotal: number };
};

const EUR: Money = { code: "EUR", symbol: "€" };
const USD: Money = { code: "USD", symbol: "$" };
const BRL: Money = { code: "BRL", symbol: "R$" };

const invoice = (rate: number): DemoExample => ({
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
  rate,
});

const nyTaxi = (rate: number): DemoExample => ({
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
  rate,
});

const restaurant = (merchant: string, address: string, labels: [string, string, string], money: Money = EUR, amounts: [number, number, number] = [52, 6, 4.5]): DemoExample => ({
  id: "restaurant",
  merchant,
  address,
  date: "2026-11-28",
  currency: money.code,
  symbol: money.symbol,
  lines: labels.map((label, i) => ({ label, amount: amounts[i] })),
  service: 0,
  tax: 0,
  total: Math.round(amounts.reduce((s, n) => s + n, 0) * 100) / 100,
  rate: 1,
});

const EUR_SHOWCASE: ShowcaseRow[] = [
  { currency: "JPY", symbol: "¥", amount: 3200, digits: 0, rate: 0.0061 },
  { currency: "GBP", symbol: "£", amount: 42, digits: 2, rate: 1.17 },
  { currency: "USD", symbol: "US$", amount: 38.5, digits: 2, rate: 0.92 },
];
const EUR_HERO: DemoSet["hero"] = { rows: [["Taxi Rive Gauche", "transport"], ["Atelier Nord", "software"]], newRow: "Rail Express", amounts: [24.8, 240, 64], dashTotal: 2184.5 };

const euroSet = (r: DemoExample): DemoSet => ({ base: EUR, examples: [r, invoice(1.17), nyTaxi(0.92)], showcase: EUR_SHOWCASE, hero: EUR_HERO });

const SETS: Record<Locale, DemoSet> = {
  fr: euroSet(restaurant("Le Comptoir des Halles", "14 rue Montorgueil, 75002 Paris", ["Menu déjeuner × 2", "Café × 2", "Eau minérale"])),
  es: euroSet(restaurant("Taberna La Fuente", "Calle de Atocha 34, 28012 Madrid", ["Menú del día × 2", "Café × 2", "Agua mineral"])),
  de: euroSet(restaurant("Gasthaus Lindenhof", "Kastanienallee 12, 10435 Berlin", ["Mittagsmenü × 2", "Kaffee × 2", "Mineralwasser"])),
  it: euroSet(restaurant("Trattoria del Borgo", "Via Tortona 18, 20144 Milano", ["Menù pranzo × 2", "Caffè × 2", "Acqua minerale"])),
  en: {
    base: USD,
    examples: [
      restaurant("The Corner Bistro", "212 Mulberry St, New York, NY 10012", ["Lunch special × 2", "Coffee × 2", "Sparkling water"], USD),
      invoice(1.27),
      {
        id: "taxi",
        merchant: "Taxi Rive Gauche",
        address: "CDG → Opéra, Paris",
        date: "2026-11-03",
        currency: "EUR",
        symbol: "€",
        lines: [{ label: "Fare", amount: 32 }],
        service: 6.5,
        tax: 0,
        total: 38.5,
        rate: 1.08,
      },
    ],
    showcase: [
      { currency: "JPY", symbol: "¥", amount: 3200, digits: 0, rate: 0.0066 },
      { currency: "GBP", symbol: "£", amount: 42, digits: 2, rate: 1.27 },
      { currency: "EUR", symbol: "€", amount: 38.5, digits: 2, rate: 1.08 },
    ],
    hero: { rows: [["Midtown Cab", "transport"], ["Atelier North", "software"]], newRow: "Hudson Rail", amounts: [24.8, 240, 64], dashTotal: 2184.5 },
  },
  pt: {
    base: BRL,
    examples: [
      restaurant("Bistrô da Vila", "Rua Augusta 1200, São Paulo – SP", ["Almoço executivo × 2", "Café × 2", "Água mineral"], BRL, [98, 12, 9]),
      invoice(7.2),
      nyTaxi(5.3),
    ],
    showcase: [
      { currency: "JPY", symbol: "¥", amount: 3200, digits: 0, rate: 0.035 },
      { currency: "GBP", symbol: "£", amount: 42, digits: 2, rate: 7.2 },
      { currency: "USD", symbol: "US$", amount: 38.5, digits: 2, rate: 5.3 },
    ],
    hero: { rows: [["Táxi Paulista", "transport"], ["Atelier Norte", "software"]], newRow: "Viação Expressa", amounts: [48.9, 590, 129], dashTotal: 6842.3 },
  },
};

export function demoFor(locale: Locale): DemoSet {
  return SETS[locale] ?? SETS.en;
}

/** Round to cents (avoids float artefacts such as 300.29999). */
export function toBase(amount: number, rate: number) {
  return Math.round(amount * rate * 100) / 100;
}
