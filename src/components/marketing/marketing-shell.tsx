import { headers } from "next/headers";
import { auth } from "@/server/auth";
import { HTML_LANG, localizedHref } from "@/marketing/locale";
import type { MarketingContext } from "@/marketing/server";
import { Footer } from "./footer";
import { PublicHeader } from "./public-header";

async function hasSession() {
  try {
    return !!(await auth.api.getSession({ headers: await headers() }));
  } catch {
    return false; // the public site must render even if the database is unreachable
  }
}

/**
 * Public page frame: lang wrapper (the root <html> stays lang="fr" for the app), header, main, footer.
 * Used by "/" and every page of the (marketing) route group — the locale depends on searchParams, which layouts don't receive.
 */
export async function MarketingShell({ ctx, children }: { ctx: MarketingContext; children: React.ReactNode }) {
  const signedIn = await hasSession();
  const h = (p: string) => localizedHref(p, ctx);
  return (
    <div lang={HTML_LANG[ctx.locale]} className="relative flex min-h-dvh flex-col overflow-x-clip bg-bg text-fg">
      <a
        href="#main"
        className="sr-only z-[60] rounded-full bg-white px-4 py-2 text-sm font-medium text-ink focus:not-sr-only focus:fixed focus:left-4 focus:top-3"
      >
        {ctx.t.common.skipToContent}
      </a>
      <PublicHeader
        t={ctx.t.nav}
        locale={ctx.locale}
        signedIn={signedIn}
        links={{ home: h("/"), product: h("/features"), howItWorks: h("/#how-it-works"), pricing: h("/pricing"), security: h("/security") }}
      />
      <main id="main" tabIndex={-1} className="flex-1 outline-none">
        {children}
      </main>
      <Footer ctx={ctx} />
    </div>
  );
}
