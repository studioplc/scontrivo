import { describe, expect, it } from "vitest";
import { hostConfig, routeByHost } from "@/lib/hosts";

const ENV = { SITE_URL: "https://www.impekko.com", APP_URL: "https://app.impekko.com" };
const r = (host: string | null, path: string, search = "") => routeByHost(host, path, search, ENV);

describe("www (marketing) vs app host", () => {
  it("does nothing without a separate SITE_URL (local development)", () => {
    expect(hostConfig({ APP_URL: "http://localhost:3000" }).split).toBe(false);
    expect(routeByHost("localhost:3000", "/dashboard", "", { APP_URL: "http://localhost:3000" })).toBeNull();
    expect(routeByHost("localhost:3000", "/pricing", "", { APP_URL: "http://localhost:3000", SITE_URL: "http://localhost:3000/" })).toBeNull();
  });

  it("serves marketing pages on www and sends app pages to the app host", () => {
    expect(r("www.impekko.com", "/")).toBeNull();
    expect(r("www.impekko.com", "/pricing")).toBeNull();
    expect(r("www.impekko.com", "/legal/terms")).toBeNull();
    expect(r("www.impekko.com", "/alternatives/n2f")).toBeNull();
    expect(r("www.impekko.com", "/google471ab6a0b934c729.html")).toBeNull(); // Search Console ownership file
    expect(r("www.impekko.com", "/outils/indemnites-kilometriques")).toBeNull();
    expect(r("www.impekko.com", "/login")).toBe("https://app.impekko.com/login");
    expect(r("www.impekko.com", "/checkout", "?plan=pro&interval=year")).toBe("https://app.impekko.com/checkout?plan=pro&interval=year");
  });

  it("serves the app on app.* and sends marketing pages back to www", () => {
    expect(r("app.impekko.com", "/dashboard")).toBeNull();
    expect(r("app.impekko.com", "/api/expenses")).toBeNull();
    expect(r("app.impekko.com", "/")).toBe("https://app.impekko.com/dashboard");
    expect(r("app.impekko.com", "/pricing", "?lang=en")).toBe("https://www.impekko.com/pricing?lang=en");
    expect(r("APP.impekko.com", "/settings")).toBeNull();
    expect(r("app.impekko.com", "/alternatives", "?lang=fr")).toBe("https://www.impekko.com/alternatives?lang=fr");
  });

  it("keeps brand, PWA and health files on both hosts", () => {
    for (const p of ["/icons/icon-192.png", "/manifest.webmanifest", "/sw.js", "/opengraph-image", "/api/health", "/_next/static/x.js"]) {
      expect(r("www.impekko.com", p)).toBeNull();
      expect(r("app.impekko.com", p)).toBeNull();
    }
  });

  it("sends any other host (bare domain, legacy domain) to the canonical one", () => {
    expect(r("impekko.com", "/")).toBe("https://www.impekko.com/");
    expect(r("impekko.com", "/pricing")).toBe("https://www.impekko.com/pricing");
    expect(r("depenses.studioplc.fr", "/expenses", "?status=READY")).toBe("https://app.impekko.com/expenses?status=READY");
  });
});

describe("proxy with split hosts", () => {
  it("redirects with 308 using the public host header, then applies the login check", async () => {
    const { NextRequest } = await import("next/server");
    Object.assign(process.env, ENV);
    const { proxy } = await import("@/proxy");
    const req = (url: string, host: string) => new NextRequest(url, { headers: { host } });
    const a = proxy(req("http://127.0.0.1:3000/signup", "www.impekko.com"));
    expect(a.status).toBe(308);
    expect(a.headers.get("location")).toBe("https://app.impekko.com/signup");
    const b = proxy(req("http://127.0.0.1:3000/pricing", "www.impekko.com"));
    expect(b.headers.get("location")).toBeNull();
    const c = proxy(req("http://127.0.0.1:3000/expenses", "app.impekko.com"));
    expect(c.status).toBe(307); // signed out → /login on the app host
    expect(c.headers.get("location")).toContain("/login?next=%2Fexpenses");
    delete process.env.SITE_URL;
    delete process.env.APP_URL;
  });
});

describe("<html lang> header set by the proxy", () => {
  it("follows the marketing locale (query > cookie > Accept-Language) and stays French in the app", async () => {
    const { NextRequest } = await import("next/server");
    const { proxy } = await import("@/proxy");
    const lang = (url: string, headers: Record<string, string> = {}) =>
      proxy(new NextRequest(url, { headers })).headers.get("x-middleware-request-x-html-lang");
    expect(lang("http://localhost:3000/", { "accept-language": "en-US,en;q=0.9" })).toBe("en");
    expect(lang("http://localhost:3000/pricing", { "accept-language": "fr-FR,fr;q=0.9" })).toBe("fr");
    expect(lang("http://localhost:3000/?lang=fr", { "accept-language": "en" })).toBe("fr");
    expect(lang("http://localhost:3000/features", { cookie: "sv_lang=en", "accept-language": "fr" })).toBe("en");
    expect(lang("http://localhost:3000/login", { "accept-language": "en", "x-html-lang": "en" })).toBe("fr");
  });
});
