import "server-only";
import { cookies, headers } from "next/headers";
import { LOCALE_COOKIE, LOCALE_QUERY, resolveLocale, type Locale, type LocaleSource } from "./locale";
import { getDictionary } from "./dictionaries";
import type { MarketingDictionary } from "./types";

export type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export interface MarketingContext {
  locale: Locale;
  source: LocaleSource;
  t: MarketingDictionary;
}

export async function getMarketingContext(searchParams: SearchParams): Promise<MarketingContext> {
  const [sp, jar, h] = await Promise.all([searchParams, cookies(), headers()]);
  const { locale, source } = resolveLocale({
    query: sp[LOCALE_QUERY],
    cookie: jar.get(LOCALE_COOKIE)?.value,
    acceptLanguage: h.get("accept-language"),
  });
  return { locale, source, t: getDictionary(locale) };
}

/** Absolute base URL for canonical/OG/sitemap links. */
export function appUrl() {
  return (process.env.APP_URL || "http://localhost:3000").replace(/\/+$/, "");
}
