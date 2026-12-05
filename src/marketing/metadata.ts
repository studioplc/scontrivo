import "server-only";
import type { Metadata } from "next";
import { HTML_LANG, LOCALES, LOCALE_QUERY, INTL_LOCALE, type Locale } from "./locale";
import { siteUrl, getMarketingContext, type SearchParams } from "./server";
import type { MarketingDictionary } from "./types";

type PageKey = "home" | keyof MarketingDictionary["meta"]["pages"];

/** Main search intents, per language (used by Bing and some answer engines; ignored by Google). */
const KEYWORDS: Record<Locale, string[]> = {
  en: ["receipt scanner", "AI receipt scanner", "expense management", "expense tracker", "expense report app", "invoice OCR", "receipt OCR", "multi-currency expenses", "small business expenses", "freelancer expenses"],
  fr: ["scanner de reçus", "scan de tickets de caisse", "gestion des dépenses", "notes de frais", "application notes de frais", "OCR factures", "dépenses multi-devises", "dépenses indépendant", "comptabilité petite entreprise"],
  es: ["escáner de recibos", "escanear tickets", "gestión de gastos", "app de gastos", "informes de gastos", "OCR de facturas", "gastos en varias divisas", "gastos autónomos", "gastos pymes"],
  de: ["Belegscanner", "Quittungen scannen", "Ausgabenverwaltung", "Spesenabrechnung App", "Reisekostenabrechnung", "Rechnungen OCR", "Ausgaben mehrere Währungen", "Ausgaben Freiberufler", "Ausgaben Kleinunternehmen"],
  it: ["scanner di scontrini", "scansione ricevute", "gestione spese", "app note spese", "note spese", "OCR fatture", "spese multivaluta", "spese freelance", "spese piccole imprese"],
  pt: ["scanner de recibos", "digitalizar notas fiscais", "gestão de despesas", "app de despesas", "relatório de despesas", "OCR de notas fiscais", "despesas em várias moedas", "despesas freelancer", "despesas pequenas empresas"],
};

/** Title, description, canonical and hreflang alternates for a public page. */
export async function marketingMetadata(path: string, page: PageKey, searchParams: SearchParams): Promise<Metadata> {
  const { locale, t } = await getMarketingContext(searchParams);
  const base = siteUrl();
  const { title, description } = page === "home" ? t.meta : t.meta.pages[page];
  const url = (l: Locale) => `${base}${path}?${LOCALE_QUERY}=${l}`;
  return {
    metadataBase: new URL(base),
    title: { absolute: title },
    description,
    alternates: {
      canonical: url(locale),
      languages: { ...Object.fromEntries(LOCALES.map((l) => [HTML_LANG[l], url(l)])), "x-default": `${base}${path}` },
    },
    applicationName: "Impekko",
    category: "finance",
    creator: "Impekko",
    publisher: "Impekko",
    keywords: KEYWORDS[locale],
    openGraph: {
      type: "website",
      siteName: "Impekko",
      title,
      description,
      url: url(locale),
      locale: INTL_LOCALE[locale].replace("-", "_"),
      alternateLocale: LOCALES.filter((l) => l !== locale).map((l) => INTL_LOCALE[l].replace("-", "_")),
    },
    twitter: { card: "summary_large_image", title, description },
    robots:
      page === "terms" || page === "privacy" || page === "cookies"
        ? { index: false, follow: true }
        : { index: true, follow: true, googleBot: { index: true, follow: true, "max-snippet": -1, "max-image-preview": "large", "max-video-preview": -1 } },
    // Search Console / Bing Webmaster Tools ownership tokens, set in the server .env when the sites are added.
    verification: {
      ...(process.env.GOOGLE_SITE_VERIFICATION ? { google: process.env.GOOGLE_SITE_VERIFICATION } : {}),
      ...(process.env.BING_SITE_VERIFICATION ? { other: { "msvalidate.01": process.env.BING_SITE_VERIFICATION } } : {}),
    },
  };
}

/** Metadata for a French-only public page (guides, tools, comparisons): canonical on ?lang=fr, no other alternates. */
export function frenchPageMetadata(path: string, title: string, description: string, keywords: string[] = []): Metadata {
  const base = siteUrl();
  const url = `${base}${path}?${LOCALE_QUERY}=fr`;
  return {
    metadataBase: new URL(base),
    title: { absolute: title },
    description,
    alternates: { canonical: url, languages: { fr: url } },
    applicationName: "Impekko",
    keywords,
    openGraph: { type: "website", siteName: "Impekko", title, description, url, locale: "fr_FR" },
    twitter: { card: "summary_large_image", title, description },
    robots: { index: true, follow: true, googleBot: { index: true, follow: true, "max-snippet": -1, "max-image-preview": "large" } },
  };
}
