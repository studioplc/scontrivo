import "server-only";
import { cookies, headers } from "next/headers";
import { LOCALE_COOKIE, LOCALE_QUERY, resolveLocale, type Locale, type LocaleSource } from "./locale";
import { getDictionary } from "./dictionaries";
import { hostConfig } from "@/lib/hosts";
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

/** Absolute base URL of the marketing site, for canonical/OG/sitemap links (SITE_URL, else APP_URL). */
export function siteUrl() {
  return hostConfig().site;
}
