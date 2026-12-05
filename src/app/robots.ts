import type { MetadataRoute } from "next";
import { siteUrl } from "@/marketing/server";

// APP_URL is a runtime variable (Docker .env): render on request, not at build time.
export const dynamic = "force-dynamic";

/** Public marketing pages are indexable; the authenticated app and API are not. */
export default function robots(): MetadataRoute.Robots {
  const base = siteUrl();
  return {
    rules: {
      userAgent: "*",
      allow: ["/", "/pricing", "/features", "/security"],
      disallow: [
        "/dashboard", "/expenses", "/inbox", "/receipts", "/reports", "/analytics", "/assistant", "/capture",
        "/suppliers", "/settings", "/onboarding", "/invite", "/checkout", "/api", "/login", "/signup", "/offline",
      ],
    },
    sitemap: `${base}/sitemap.xml`,
    host: base,
  };
}
