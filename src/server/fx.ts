import "server-only";
import { db } from "./db";
import { Decimal, dec, roundMoney } from "@/lib/money";

/**
 * Exchange-rate service.
 * Provider: Frankfurter (ECB reference rates, free, historical, no key). ECB publishes on TARGET
 * business days; for weekends/holidays Frankfurter returns the closest *previous* fixing, whose date
 * we store as rateDate so the expense shows exactly which fixing was used.
 * Rates are cached forever in ExchangeRate (historical rates never change).
 */
const SOURCE = "frankfurter.app (ECB)";
const BASE_URL = "https://api.frankfurter.app";

export type FxQuote = { rate: Decimal; rateDate: Date; source: string };

function ymd(d: Date) {
  return d.toISOString().slice(0, 10);
}

async function fromCache(base: string, quote: string, date: Date): Promise<FxQuote | null> {
  // The newest stored fixing on or before the date, within 7 days (covers weekends + holidays).
  const from = new Date(date.getTime() - 7 * 86400_000);
  const row = await db.exchangeRate.findFirst({
    where: { base, quote, rateDate: { lte: date, gte: from } },
    orderBy: { rateDate: "desc" },
  });
  return row ? { rate: dec(row.rate.toString()), rateDate: row.rateDate, source: row.source } : null;
}

async function fetchProvider(base: string, quote: string, date: Date): Promise<FxQuote> {
  const today = new Date();
  const target = date > today ? today : date;
  const url = `${BASE_URL}/${ymd(target)}?from=${encodeURIComponent(base)}&to=${encodeURIComponent(quote)}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(8000), headers: { accept: "application/json" } });
  if (!res.ok) throw new Error(`Erreur du fournisseur de taux de change (${res.status})`);
  const json = (await res.json()) as { date: string; rates: Record<string, number> };
  const r = json.rates?.[quote];
  if (r == null) throw new Error(`Aucun taux ${base}/${quote} disponible chez le fournisseur de taux de change`);
  const rateDate = new Date(`${json.date}T00:00:00Z`);
  const rate = dec(String(r));
  await db.exchangeRate.upsert({
    where: { base_quote_rateDate_source: { base, quote, rateDate, source: SOURCE } },
    create: { base, quote, rate: rate.toString(), rateDate, source: SOURCE },
    update: {},
  });
  return { rate, rateDate, source: SOURCE };
}

export async function getRate(base: string, quote: string, date: Date): Promise<FxQuote> {
  base = base.toUpperCase();
  quote = quote.toUpperCase();
  if (base === quote) return { rate: new Decimal(1), rateDate: date, source: "identity" };
  const cached = await fromCache(base, quote, date);
  if (cached) return cached;
  // Try inverse pair from cache before calling the network.
  const inv = await fromCache(quote, base, date);
  if (inv) return { ...inv, rate: new Decimal(1).div(inv.rate) };
  return fetchProvider(base, quote, date);
}

export type Conversion = {
  baseAmount: Decimal;
  fxRate: Decimal | null;
  fxRateDate: Date | null;
  fxSource: string | null;
  conversionMode: "AUTO_HISTORICAL" | "MANUAL_RATE" | "BANK_DEBIT" | "SAME_CURRENCY";
};

/** Converts an amount; never throws — returns null rate on provider failure so the expense can still be saved. */
export async function convert(opts: {
  amount: Decimal | string;
  from: string;
  to: string;
  date: Date;
  manualRate?: string | null;
  bankDebitAmount?: string | null;
}): Promise<Conversion & { error?: string }> {
  const amount = dec(opts.amount);
  if (opts.from === opts.to)
    return { baseAmount: roundMoney(amount, opts.to), fxRate: new Decimal(1), fxRateDate: opts.date, fxSource: "identity", conversionMode: "SAME_CURRENCY" };
  if (opts.bankDebitAmount) {
    const debit = dec(opts.bankDebitAmount);
    return { baseAmount: roundMoney(debit, opts.to), fxRate: amount.isZero() ? null : debit.div(amount), fxRateDate: opts.date, fxSource: "bank debit", conversionMode: "BANK_DEBIT" };
  }
  if (opts.manualRate) {
    const r = dec(opts.manualRate);
    return { baseAmount: roundMoney(amount.mul(r), opts.to), fxRate: r, fxRateDate: opts.date, fxSource: "manual", conversionMode: "MANUAL_RATE" };
  }
  try {
    const q = await getRate(opts.from, opts.to, opts.date);
    return { baseAmount: roundMoney(amount.mul(q.rate), opts.to), fxRate: q.rate, fxRateDate: q.rateDate, fxSource: q.source, conversionMode: "AUTO_HISTORICAL" };
  } catch (e) {
    return { baseAmount: new Decimal(0), fxRate: null, fxRateDate: null, fxSource: null, conversionMode: "AUTO_HISTORICAL", error: (e as Error).message };
  }
}

/** Daily refresh of the latest rates for the org's favourite currencies (run by the worker). */
export async function refreshLatest(base: string, quotes: string[]) {
  const res = await fetch(`${BASE_URL}/latest?from=${base}&to=${quotes.filter((q) => q !== base).join(",")}`, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`Erreur du fournisseur de taux de change (${res.status})`);
  const json = (await res.json()) as { date: string; rates: Record<string, number> };
  const rateDate = new Date(`${json.date}T00:00:00Z`);
  for (const [quote, r] of Object.entries(json.rates)) {
    await db.exchangeRate.upsert({
      where: { base_quote_rateDate_source: { base, quote, rateDate, source: SOURCE } },
      create: { base, quote, rate: String(r), rateDate, source: SOURCE },
      update: {},
    });
  }
  return Object.keys(json.rates).length;
}
