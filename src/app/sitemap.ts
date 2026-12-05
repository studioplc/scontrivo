import type { MetadataRoute } from "next";
import { LOCALES, LOCALE_QUERY } from "@/marketing/locale";
import { siteUrl } from "@/marketing/server";

// APP_URL is a runtime variable (Docker .env): render on request, not at build time.
export const dynamic = "force-dynamic";

/** Public pages with hreflang alternates (?lang=en / ?lang=fr). Legal drafts are excluded until validated. */
export default function sitemap(): MetadataRoute.Sitemap {
  const base = siteUrl();
  const pages: { path: string; priority: number }[] = [
    { path: "/", priority: 1 },
    { path: "/pricing", priority: 0.9 },
    { path: "/features", priority: 0.8 },
    { path: "/security", priority: 0.7 },
  ];
  return pages.map(({ path, priority }) => ({
    url: `${base}${path}`,
    changeFrequency: "weekly",
    priority,
    alternates: { languages: Object.fromEntries(LOCALES.map((l) => [l, `${base}${path}?${LOCALE_QUERY}=${l}`])) },
  }));
}
