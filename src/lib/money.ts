import Decimal from "decimal.js";

Decimal.set({ precision: 40, rounding: Decimal.ROUND_HALF_EVEN });
export { Decimal };

/** ISO 4217 minor units for currencies that differ from 2. */
const MINOR_UNITS: Record<string, number> = { JPY: 0, KRW: 0, VND: 0, CLP: 0, ISK: 0, TWD: 2, BHD: 3, KWD: 3, OMR: 3, JOD: 3, TND: 3 };
export const currencyDecimals = (c: string) => MINOR_UNITS[c?.toUpperCase()] ?? 2;

export const CURRENCIES: { code: string; name: string; symbol: string }[] = [
  { code: "HKD", name: "Hong Kong Dollar", symbol: "HK$" },
  { code: "USD", name: "US Dollar", symbol: "$" },
  { code: "EUR", name: "Euro", symbol: "€" },
  { code: "GBP", name: "British Pound", symbol: "£" },
  { code: "CNY", name: "Chinese Yuan", symbol: "¥" },
  { code: "JPY", name: "Japanese Yen", symbol: "¥" },
  { code: "SGD", name: "Singapore Dollar", symbol: "S$" },
  { code: "AUD", name: "Australian Dollar", symbol: "A$" },
  { code: "CAD", name: "Canadian Dollar", symbol: "C$" },
  { code: "CHF", name: "Swiss Franc", symbol: "CHF" },
  { code: "THB", name: "Thai Baht", symbol: "฿" },
  { code: "TWD", name: "New Taiwan Dollar", symbol: "NT$" },
  { code: "KRW", name: "South Korean Won", symbol: "₩" },
  { code: "AED", name: "UAE Dirham", symbol: "AED" },
  { code: "MOP", name: "Macanese Pataca", symbol: "MOP$" },
  { code: "NZD", name: "New Zealand Dollar", symbol: "NZ$" },
  { code: "INR", name: "Indian Rupee", symbol: "₹" },
  { code: "MYR", name: "Malaysian Ringgit", symbol: "RM" },
  { code: "PHP", name: "Philippine Peso", symbol: "₱" },
  { code: "IDR", name: "Indonesian Rupiah", symbol: "Rp" },
  { code: "VND", name: "Vietnamese Dong", symbol: "₫" },
  { code: "SEK", name: "Swedish Krona", symbol: "kr" },
  { code: "NOK", name: "Norwegian Krone", symbol: "kr" },
  { code: "DKK", name: "Danish Krone", symbol: "kr" },
  { code: "BRL", name: "Brazilian Real", symbol: "R$" },
];
// Display names in French (e.g. « dollar de Hong Kong »), falling back to the English names above.
const FR_NAMES = (() => { try { return new Intl.DisplayNames(["fr"], { type: "currency" }); } catch { return null; } })();
for (const c of CURRENCIES) { const n = FR_NAMES?.of(c.code); if (n && n !== c.code) c.name = n.charAt(0).toUpperCase() + n.slice(1); }

export const CURRENCY_CODES = new Set(CURRENCIES.map((c) => c.code));

export type MoneyLike = string | number | Decimal | { toString(): string } | null | undefined;

export const dec = (v: MoneyLike): Decimal => new Decimal(v == null || v === "" ? 0 : v.toString());

export function roundMoney(v: MoneyLike, currency: string): Decimal {
  return dec(v).toDecimalPlaces(currencyDecimals(currency), Decimal.ROUND_HALF_UP);
}

/** Format for display. Uses Intl with tabular-friendly output. */
export function formatMoney(v: MoneyLike, currency: string, locale = "fr-FR", opts?: { compact?: boolean; sign?: boolean }) {
  const n = dec(v).toNumber(); // display only — never used for calculations
  const digits = currencyDecimals(currency);
  try {
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency,
      currencyDisplay: "code",
      minimumFractionDigits: opts?.compact ? 0 : digits,
      maximumFractionDigits: opts?.compact ? 1 : digits,
      notation: opts?.compact ? "compact" : "standard",
      signDisplay: opts?.sign ? "exceptZero" : "auto",
    })
      .format(n)
      .replace(/[\u202f\u00a0]/g, "\u00a0");
  } catch {
    return `${currency} ${n.toFixed(digits)}`;
  }
}

export function formatNumber(v: MoneyLike, currency: string, locale = "fr-FR") {
  const d = currencyDecimals(currency);
  return new Intl.NumberFormat(locale, { minimumFractionDigits: d, maximumFractionDigits: d }).format(dec(v).toNumber());
}
