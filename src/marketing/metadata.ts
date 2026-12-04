import "server-only";
import type { Metadata } from "next";
import { LOCALES, LOCALE_QUERY, INTL_LOCALE, type Locale } from "./locale";
import { appUrl, getMarketingContext, type SearchParams } from "./server";
import type { MarketingDictionary } from "./types";

type PageKey = "home" | keyof MarketingDictionary["meta"]["pages"];

/** Title, description, canonical and hreflang alternates for a public page. */
export async function marketingMetadata(path: string, page: PageKey, searchParams: SearchParams): Promise<Metadata> {
  const { locale, t } = await getMarketingContext(searchParams);
  const base = appUrl();
  const { title, description } = page === "home" ? t.meta : t.meta.pages[page];
  const url = (l: Locale) => `${base}${path}?${LOCALE_QUERY}=${l}`;
  return {
    metadataBase: new URL(base),
    title: { absolute: title },
    description,
    alternates: {
      canonical: url(locale),
      languages: { ...Object.fromEntries(LOCALES.map((l) => [l, url(l)])), "x-default": `${base}${path}` },
    },
    openGraph: {
      type: "website",
      siteName: "DolceBazar",
      title,
      description,
      url: url(locale),
      locale: INTL_LOCALE[locale].replace("-", "_"),
    },
    twitter: { card: "summary_large_image", title, description },
    robots: page === "terms" || page === "privacy" || page === "cookies" ? { index: false, follow: true } : undefined,
  };
}
