/**
 * Two public hosts served by the same Next.js app:
 *   SITE_URL (e.g. https://www.impekko.com) — marketing site: home, pricing, features, security, legal, SEO files;
 *   APP_URL  (e.g. https://app.impekko.com) — the web app and its API.
 * Without SITE_URL, or when both are the same origin, everything is served from APP_URL (local development).
 * Edge-safe: no Node APIs (used by src/proxy.ts).
 */

const origin = (u: string | undefined) => {
  try {
    return u ? new URL(u).origin : null;
  } catch {
    return null;
  }
};

export function hostConfig(env: { SITE_URL?: string; APP_URL?: string } = { SITE_URL: process.env.SITE_URL, APP_URL: process.env.APP_URL }) {
  const app = origin(env.APP_URL) ?? "http://localhost:3000";
  const site = origin(env.SITE_URL) ?? app;
  return { app, site, split: site !== app };
}

/** Pages of the marketing site (exact path or prefix). */
const MARKETING = ["/pricing", "/features", "/security", "/legal", "/alternatives", "/outils", "/robots.txt", "/sitemap.xml", "/llms.txt", "/llms-full.txt", "/google471ab6a0b934c729.html"];
/** Served identically on both hosts: static brand files, PWA files, the social-preview image, health. */
const SHARED = ["/_next", "/icons", "/brand", "/favicon.png", "/favicon.ico", "/manifest.webmanifest", "/sw.js", "/opengraph-image", "/api/health"];

const matches = (pathname: string, list: string[]) => list.some((p) => pathname === p || pathname.startsWith(p + "/"));

/** Page of the public marketing site (home, pricing, features, security, legal, SEO files). */
export const isMarketingPath = (pathname: string) => pathname === "/" || matches(pathname, MARKETING);

/**
 * Where a request belongs when the two hosts are split. Returns the absolute URL to redirect to, or null to serve it here.
 * `host` is the public host the browser used (x-forwarded-host / host header).
 */
export function routeByHost(host: string | null, pathname: string, search: string, env?: { SITE_URL?: string; APP_URL?: string }): string | null {
  const { app, site, split } = hostConfig(env);
  if (!split || !host) return null;
  const h = host.toLowerCase();
  const siteHost = new URL(site).host, appHost = new URL(app).host;
  if (matches(pathname, SHARED)) return null;
  const marketing = isMarketingPath(pathname);

  if (h === appHost) {
    if (pathname === "/") return `${app}/dashboard`; // the app's home is the dashboard (→ /login when signed out)
    return marketing ? `${site}${pathname}${search}` : null;
  }
  if (h === siteHost) return marketing ? null : `${app}${pathname}${search}`;
  // Any other host pointing at this server (bare domain, legacy domain…): send to the canonical one.
  return `${marketing ? site : app}${pathname}${search}`;
}
