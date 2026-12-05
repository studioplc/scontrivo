import type { MetadataRoute } from "next";
import { HTML_LANG, LOCALES, LOCALE_QUERY } from "@/marketing/locale";
import { siteUrl } from "@/marketing/server";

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
  return pages.flatMap(({ path, priority }) => {
    const languages = { ...Object.fromEntries(LOCALES.map((l) => [HTML_LANG[l], `${base}${path}?${LOCALE_QUERY}=${l}`])), "x-default": `${base}${path}` };
    // one entry per language URL (those are the canonicals; the bare URL is only the x-default alternate)
    return LOCALES.map((l) => ({ url: `${base}${path}?${LOCALE_QUERY}=${l}`, lastModified: UPDATED, changeFrequency: "weekly" as const, priority, alternates: { languages } }));
  });
}
