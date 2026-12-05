import type { MetadataRoute } from "next";
import { siteUrl } from "@/marketing/server";

// SITE_URL is a runtime variable (Docker .env): render on request, not at build time.
export const dynamic = "force-dynamic";

const PUBLIC_PAGES = ["/", "/pricing", "/features", "/security", "/llms.txt", "/llms-full.txt", "/opengraph-image"];
const PRIVATE = [
  "/dashboard", "/expenses", "/inbox", "/receipts", "/reports", "/analytics", "/assistant", "/capture",
  "/suppliers", "/settings", "/admin", "/onboarding", "/invite", "/checkout", "/api", "/login", "/signup", "/offline",
];

/**
 * Search engines AND AI assistants / answer engines may read the public site (so Impekko can be found and cited
 * in ChatGPT, Claude, Perplexity, Gemini, Copilot…); the authenticated app and API stay private for everyone.
 */
const AI_AGENTS = [
  "GPTBot", "OAI-SearchBot", "ChatGPT-User", // OpenAI
  "ClaudeBot", "Claude-SearchBot", "Claude-User", "anthropic-ai", // Anthropic
  "PerplexityBot", "Perplexity-User", // Perplexity
  "Google-Extended", "Applebot-Extended", "Applebot", "Bingbot", "DuckAssistBot", "MistralAI-User", "Amazonbot", "meta-externalagent", "CCBot",
];

export default function robots(): MetadataRoute.Robots {
  const base = siteUrl();
  return {
    rules: [
      { userAgent: "*", allow: PUBLIC_PAGES, disallow: PRIVATE },
      { userAgent: AI_AGENTS, allow: PUBLIC_PAGES, disallow: PRIVATE },
    ],
    sitemap: `${base}/sitemap.xml`,
    host: base,
  };
}
