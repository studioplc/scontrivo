import type { MetadataRoute } from "next";
import { HTML_LANG, LOCALES, LOCALE_QUERY } from "@/marketing/locale";
import { siteUrl } from "@/marketing/server";
import { ALTERNATIVES } from "@/marketing/alternatives";

// SITE_URL is a runtime variable (Docker .env): render on request, not at build time.
export const dynamic = "force-dynamic";

/** Last meaningful change of the public pages (bump when the copy or the prices change). */
const UPDATED = new Date("2026-12-05T00:00:00Z");

/** Public pages with hreflang alternates (?lang=en / ?lang=fr, x-default = auto-detected). Legal drafts are excluded until validated. */
export default function sitemap(): MetadataRoute.Sitemap {
  const base = siteUrl();
  const pages: { path: string; priority: number }[] = [
    { path: "/", priority: 1 },
    { path: "/pricing", priority: 0.9 },
    { path: "/features", priority: 0.8 },
    { path: "/security", priority: 0.7 },
  ];
  const localized = pages.flatMap(({ path, priority }) => {
    const languages = { ...Object.fromEntries(LOCALES.map((l) => [HTML_LANG[l], `${base}${path}?${LOCALE_QUERY}=${l}`])), "x-default": `${base}${path}` };
    // one entry per language URL (those are the canonicals; the bare URL is only the x-default alternate)
    return LOCALES.map((l) => ({ url: `${base}${path}?${LOCALE_QUERY}=${l}`, lastModified: UPDATED, changeFrequency: "weekly" as const, priority, alternates: { languages } }));
  });
  // French-only pages (comparisons, tools): one URL each, canonical on ?lang=fr
  const french = ["/alternatives", ...ALTERNATIVES.map((a) => `/alternatives/${a.slug}`), "/outils/indemnites-kilometriques"].map((path) => ({
    url: `${base}${path}?${LOCALE_QUERY}=fr`,
    lastModified: UPDATED,
    changeFrequency: "monthly" as const,
    priority: path.startsWith("/outils") ? 0.8 : 0.6,
  }));
  return [...localized, ...french];
}
