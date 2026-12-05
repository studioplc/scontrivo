import { NextResponse, type NextRequest } from "next/server";
import { getSessionCookie } from "better-auth/cookies";
import { isMarketingPath, routeByHost } from "@/lib/hosts";
import { HTML_LANG, LOCALE_COOKIE, LOCALE_QUERY, resolveLocale } from "@/marketing/locale";

/** Request header read by the root layout for <html lang>: the marketing pages' locale, French elsewhere (the app UI). */
export const HTML_LANG_HEADER = "x-html-lang";

function withHtmlLang(req: NextRequest) {
  const headers = new Headers(req.headers);
  const lang = isMarketingPath(req.nextUrl.pathname)
    ? HTML_LANG[resolveLocale({ query: req.nextUrl.searchParams.get(LOCALE_QUERY), cookie: req.cookies.get(LOCALE_COOKIE)?.value, acceptLanguage: req.headers.get("accept-language") }).locale]
    : "fr";
  headers.set(HTML_LANG_HEADER, lang); // always overwritten: a client-sent value is never trusted
  return NextResponse.next({ request: { headers } });
}

// Optimistic check only (cookie presence). Real authorization happens server-side in every page/action/route.
const PUBLIC = [
  "/login", "/signup", "/forgot-password", "/reset-password", "/api/auth", "/offline", "/manifest.webmanifest", "/sw.js", "/icons", "/brand", "/api/health",
  // Public marketing site
  "/pricing", "/features", "/security", "/legal", "/alternatives", "/outils", "/robots.txt", "/sitemap.xml", "/opengraph-image", "/llms.txt", "/llms-full.txt", "/google471ab6a0b934c729.html",
  // Payment-provider webhook: authenticated by its signature, not by a session cookie
  "/api/billing/webhook",
  // Inbound e-mail webhook (receipts forwarded by e-mail): authenticated by its secret, not by a session cookie
  "/api/inbound/brevo",
];

export function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  // www (marketing) vs app host: each page lives on one host only (no-op in local development).
  const elsewhere = routeByHost(req.headers.get("x-forwarded-host") ?? req.headers.get("host"), pathname, search);
  if (elsewhere) return NextResponse.redirect(elsewhere, 308);
  if (pathname === "/" || PUBLIC.some((p) => pathname === p || pathname.startsWith(p + "/"))) return withHtmlLang(req);
  if (!getSessionCookie(req)) {
    if (pathname.startsWith("/api/")) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    const url = new URL("/login", req.url);
    url.searchParams.set("next", pathname + search); // keep e.g. /checkout?plan=pro&interval=year
    return NextResponse.redirect(url);
  }
  return withHtmlLang(req);
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|svg|jpg|webp|ico)$).*)"] };
