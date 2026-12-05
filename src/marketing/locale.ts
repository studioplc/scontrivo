/**
 * Public-site locales. The in-app UI stays French; only the marketing pages are localised.
 * To add a language (e.g. "zh-Hant"): add it to LOCALES, fill HTML_LANG / INTL_LOCALE / LOCALE_LABEL,
 * and create src/marketing/dictionaries/zh-Hant.ts typed as MarketingDictionary.
 */
export const LOCALES = ["en", "fr", "es", "de", "it", "pt"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "en";
export const LOCALE_COOKIE = "sv_lang";
export const LOCALE_QUERY = "lang";

export const HTML_LANG: Record<Locale, string> = { en: "en", fr: "fr", es: "es", de: "de", it: "it", pt: "pt-BR" };
export const INTL_LOCALE: Record<Locale, string> = { en: "en-US", fr: "fr-FR", es: "es-ES", de: "de-DE", it: "it-IT", pt: "pt-BR" };
export const LOCALE_LABEL: Record<Locale, { short: string; name: string }> = {
  en: { short: "EN", name: "English" },
  fr: { short: "FR", name: "Français" },
  es: { short: "ES", name: "Español" },
  de: { short: "DE", name: "Deutsch" },
  it: { short: "IT", name: "Italiano" },
  pt: { short: "PT", name: "Português" },
};

export function isLocale(v: unknown): v is Locale {
  return typeof v === "string" && (LOCALES as readonly string[]).includes(v);
}

/** Best supported locale from an Accept-Language header ("fr-CH,fr;q=0.9,en;q=0.8" → "fr"). */
export function matchAcceptLanguage(header: string | null | undefined): Locale | null {
  if (!header) return null;
  const ranked = header
    .split(",")
    .map((part, i) => {
      const [tag, ...params] = part.trim().split(";");
      const q = params.map((p) => p.trim()).find((p) => p.startsWith("q="));
      return { tag: tag.toLowerCase(), q: q ? Number(q.slice(2)) || 0 : 1, i };
    })
    .filter((x) => x.tag && x.q > 0)
    .sort((a, b) => b.q - a.q || a.i - b.i);
  for (const { tag } of ranked) {
    const exact = LOCALES.find((l) => l.toLowerCase() === tag);
    if (exact) return exact;
    const base = LOCALES.find((l) => l.toLowerCase().split("-")[0] === tag.split("-")[0]);
    if (base) return base;
  }
  return null;
}

export type LocaleSource = "query" | "cookie" | "header" | "default";

/** Resolution order: ?lang= query > sv_lang cookie > Accept-Language > English. Never redirects. */
export function resolveLocale(input: { query?: string | string[] | null; cookie?: string | null; acceptLanguage?: string | null }): { locale: Locale; source: LocaleSource } {
  const q = Array.isArray(input.query) ? input.query[0] : input.query;
  if (isLocale(q)) return { locale: q, source: "query" };
  if (isLocale(input.cookie)) return { locale: input.cookie, source: "cookie" };
  const h = matchAcceptLanguage(input.acceptLanguage);
  if (h) return { locale: h, source: "header" };
  return { locale: DEFAULT_LOCALE, source: "default" };
}

/** Internal marketing link; keeps ?lang= when the locale came from the URL so shared links stay consistent. */
export function localizedHref(path: string, ctx: { locale: Locale; source: LocaleSource }) {
  if (ctx.source !== "query") return path;
  const [base, hash] = path.split("#");
  const sep = base.includes("?") ? "&" : "?";
  return `${base}${sep}${LOCALE_QUERY}=${ctx.locale}${hash ? `#${hash}` : ""}`;
}

/** "{n} scans" templating for dictionary strings (dictionaries stay serialisable for client components). */
export function fmt(template: string, vars: Record<string, string | number>) {
  return template.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

export function formatNumber(locale: Locale, n: number, opts?: Intl.NumberFormatOptions) {
  return new Intl.NumberFormat(INTL_LOCALE[locale], opts).format(n);
}

/** 250 → "250 MB", 2048 → "2 GB" (French: "250 Mo", "2 Go"). */
export function formatStorage(locale: Locale, mb: number) {
  const fr = locale === "fr";
  if (mb >= 1024) return `${formatNumber(locale, Math.round((mb / 1024) * 10) / 10)} ${fr ? "Go" : "GB"}`;
  return `${formatNumber(locale, mb)} ${fr ? "Mo" : "MB"}`;
}

/** Money in a fixed currency, for demo data ("HK$ 495.00" style is handled by the caller). */
export function formatAmount(locale: Locale, n: number, digits = 2) {
  return formatNumber(locale, n, { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

/** "HK$ 495.00" (EN) / "HK$ 495,00" (FR) — symbol first, non-breaking space, tabular digits expected at render. */
export function formatMoney(locale: Locale, symbol: string, n: number, digits = 2) {
  return `${symbol} ${formatAmount(locale, n, digits)}`;
}

/** Fixed calendar date (UTC) so server and client render the same string. */
export function formatDay(locale: Locale, iso: string) {
  return new Intl.DateTimeFormat(INTL_LOCALE[locale], { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" }).format(new Date(`${iso}T00:00:00Z`));
}
