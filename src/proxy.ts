import { NextResponse, type NextRequest } from "next/server";
import { getSessionCookie } from "better-auth/cookies";
import { routeByHost } from "@/lib/hosts";

// Optimistic check only (cookie presence). Real authorization happens server-side in every page/action/route.
const PUBLIC = [
  "/login", "/signup", "/api/auth", "/offline", "/manifest.webmanifest", "/sw.js", "/icons", "/brand", "/api/health",
  // Public marketing site
  "/pricing", "/features", "/security", "/legal", "/robots.txt", "/sitemap.xml", "/opengraph-image",
  // Payment-provider webhook: authenticated by its signature, not by a session cookie
  "/api/billing/webhook",
];

export function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  // www (marketing) vs app host: each page lives on one host only (no-op in local development).
  const elsewhere = routeByHost(req.headers.get("x-forwarded-host") ?? req.headers.get("host"), pathname, search);
  if (elsewhere) return NextResponse.redirect(elsewhere, 308);
  if (pathname === "/" || PUBLIC.some((p) => pathname === p || pathname.startsWith(p + "/"))) return NextResponse.next();
  if (!getSessionCookie(req)) {
    if (pathname.startsWith("/api/")) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    const url = new URL("/login", req.url);
    url.searchParams.set("next", pathname + search); // keep e.g. /checkout?plan=pro&interval=year
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|svg|jpg|webp|ico)$).*)"] };
