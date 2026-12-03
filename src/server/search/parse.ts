/**
 * Natural-ish search parser (EN/FR). Pure function — safe to import on client or server.
 * "Restaurant Hong Kong novembre" → { month: 11, text: ["restaurant", "hong kong"] }
 * "Dépenses supérieures à 500 HKD" → { min: "500", amountCurrency: "HKD" }
 */
export type ParsedSearch = {
  text: string[];
  year?: number;
  month?: number; // 1-12
  from?: string; // YYYY-MM-DD
  to?: string; // YYYY-MM-DD (inclusive)
  min?: string;
  max?: string;
  amountCurrency?: string; // currency named next to the amount (applies to base amount when equal to base currency, else original)
  currency?: string; // "en EUR", "in USD"
  reimbursement?: "unreimbursed" | "reimbursed";
  noReceipt?: boolean;
  documentKind?: "invoice" | "receipt";
  status?: "NEEDS_REVIEW" | "VALIDATED" | "DUPLICATE_SUSPECTED" | "ERROR";
  personal?: boolean;
};

const MONTHS: Record<string, number> = {
  january: 1, jan: 1, janvier: 1, janv: 1, february: 2, feb: 2, fevrier: 2, février: 2, fevr: 2, févr: 2, march: 3, mar: 3, mars: 3,
  april: 4, apr: 4, avril: 4, avr: 4, may: 5, mai: 5, june: 6, jun: 6, juin: 6, july: 7, jul: 7, juillet: 7, juil: 7,
  august: 8, aug: 8, aout: 8, août: 8, september: 9, sep: 9, sept: 9, septembre: 9, october: 10, oct: 10, octobre: 10,
  november: 11, nov: 11, novembre: 11, december: 12, dec: 12, decembre: 12, décembre: 12, déc: 12,
};
const CURRENCY_RE = /\b(HKD|USD|EUR|GBP|CNY|RMB|JPY|SGD|AUD|CAD|CHF|THB|TWD|KRW|AED|MOP)\b/i;
const STOP = new Set([
  "all", "the", "my", "of", "for", "in", "on", "with", "and", "from", "show", "find", "expenses", "expense", "toutes", "tous", "tout", "les", "la", "le", "de", "des", "du", "en", "à", "a", "mes", "dépenses", "depenses", "dépense", "sur",
]);
const norm = (s: string) => s.toLowerCase().normalize("NFKC");

export function parseSearchQuery(input: string): ParsedSearch {
  let q = ` ${norm(input).trim()} `;
  const out: ParsedSearch = { text: [] };
  const take = (re: RegExp, fn: (m: RegExpMatchArray) => void) => {
    const m = q.match(re);
    if (m) {
      fn(m);
      q = q.replace(m[0], " ");
    }
  };

  // Amount comparisons: "> 500 HKD", "supérieures à 500", "over 1,000 usd", "moins de 200 €", "between 100 and 300"
  const num = String.raw`(\d[\d,\s]*(?:[.,]\d+)?)`;
  const cur = String.raw`\s*(hkd|usd|eur|gbp|cny|rmb|jpy|sgd|aud|cad|chf|thb|twd|krw|aed|€|\$|£|¥)?`;
  const clean = (n: string) => n.replace(/[\s,](?=\d{3}\b)/g, "").replace(",", ".").replace(/\s/g, "");
  const curCode = (c?: string) => (!c ? undefined : c === "€" ? "EUR" : c === "£" ? "GBP" : c === "¥" ? undefined : c === "$" ? undefined : c.toUpperCase() === "RMB" ? "CNY" : c.toUpperCase());
  take(new RegExp(String.raw`(?:between|entre)\s+${num}${cur}\s+(?:and|et)\s+${num}${cur}`), (m) => {
    out.min = clean(m[1]); out.max = clean(m[3]); out.amountCurrency = curCode(m[4] ?? m[2]);
  });
  take(new RegExp(String.raw`(?:>=?|over|above|more than|greater than|sup[ée]rieure?s?\s+(?:à|a)|plus de|au[- ]dessus de)\s*${num}${cur}`), (m) => {
    out.min = clean(m[1]); out.amountCurrency = curCode(m[2]);
  });
  take(new RegExp(String.raw`(?:<=?|under|below|less than|inf[ée]rieure?s?\s+(?:à|a)|moins de|en dessous de)\s*${num}${cur}`), (m) => {
    out.max = clean(m[1]); out.amountCurrency = curCode(m[2]);
  });

  // Status keywords
  take(/\b(non[- ]rembours[ée]e?s?|pas (?:encore )?rembours[ée]e?s?|unreimbursed|not reimbursed|to reimburse|[àa] rembourser|outstanding)\b/, () => (out.reimbursement = "unreimbursed"));
  take(/\b(rembours[ée]e?s?|reimbursed|paid back)\b/, () => (out.reimbursement = "reimbursed"));
  take(/\b(sans justificatifs?|without (?:a )?receipts?|no receipts?|missing receipts?|justificatifs? manquants?)\b/, () => (out.noReceipt = true));
  take(/\b(to review|needs review|[àa] v[ée]rifier|[àa] revoir)\b/, () => (out.status = "NEEDS_REVIEW"));
  take(/\b(doublons?|duplicates?)\b/, () => (out.status = "DUPLICATE_SUSPECTED"));
  take(/\b(validated|valid[ée]e?s?)\b/, () => (out.status = "VALIDATED"));
  take(/\b(personal|personnelles?|perso)\b/, () => (out.personal = true));
  take(/\b(invoices?|factures?|發票)\b/, () => (out.documentKind = "invoice"));
  take(/\b(receipts?|re[çc]us?|收據)\b/, () => (out.documentKind = "receipt"));
  // Generic words for 'proof' — not a document-type restriction.
  q = q.replace(/\b(justificatifs?|tickets?|documents?)\b/g, " ");

  // Relative periods
  const now = new Date();
  const ymd = (d: Date) => d.toISOString().slice(0, 10);
  take(/\b(last month|le mois dernier|mois dernier)\b/, () => {
    out.from = ymd(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)));
    out.to = ymd(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0)));
  });
  take(/\b(this month|ce mois(?:-ci)?)\b/, () => {
    out.from = ymd(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)));
  });
  take(/\b(this year|cette ann[ée]e)\b/, () => (out.year = now.getUTCFullYear()));
  take(/\b(last year|l'ann[ée]e derni[èe]re)\b/, () => (out.year = now.getUTCFullYear() - 1));

  // Explicit year and month name
  take(/\b(20\d{2})\b/, (m) => (out.year = Number(m[1])));
  for (const tok of q.split(/\s+/)) {
    const k = tok.replace(/[.,]$/, "");
    if (MONTHS[k] && !out.month && k.length >= 3) {
      out.month = MONTHS[k];
      q = q.replace(new RegExp(`(^|\\s)${k}\\.?(?=\\s|$)`), " ");
    }
  }
  if (out.month && !out.year) {
    // Most recent occurrence of that month.
    out.year = out.month > now.getUTCMonth() + 1 ? now.getUTCFullYear() - 1 : now.getUTCFullYear();
  }
  if (out.year && !out.from) {
    if (out.month) {
      out.from = ymd(new Date(Date.UTC(out.year, out.month - 1, 1)));
      out.to = ymd(new Date(Date.UTC(out.year, out.month, 0)));
    } else {
      out.from = `${out.year}-01-01`;
      out.to = `${out.year}-12-31`;
    }
  }

  // Standalone currency ("en EUR", "USD expenses")
  take(new RegExp(String.raw`(?:^|\s)(?:in|en)?\s*${CURRENCY_RE.source}`, "i"), (m) => {
    const c = m[1].toUpperCase();
    out.currency = c === "RMB" ? "CNY" : c;
  });

  // Bare number → amount match (e.g. "185.00")
  take(/(?:^|\s)(\d+[.,]\d{2})(?=\s|$)/, (m) => {
    const v = m[1].replace(",", ".");
    out.min = out.min ?? v;
    out.max = out.max ?? v;
  });

  // Remaining free text: keep multi-word phrases like "hong kong" together by keeping tokens; filter stopwords.
  out.text = q
    .split(/\s+/)
    .map((t) => t.replace(/^[^\p{L}\p{N}#-]+|[^\p{L}\p{N}#-]+$/gu, ""))
    .filter((t) => t && !STOP.has(t) && t.length > 1);
  return out;
}
