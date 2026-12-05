import Link from "next/link";
import { LogoMark, Wordmark } from "@/components/logo";
import { BRAND } from "@/lib/brand";
import { cn } from "@/lib/utils";
import { fmt, localizedHref } from "@/marketing/locale";
import type { MarketingContext } from "@/marketing/server";
import { LanguageSwitcher } from "./language-switcher";
import { Container, focusDark } from "./ui";

/** Support e-mail is configurable; the Contact link only renders when NEXT_PUBLIC_SUPPORT_EMAIL is set. */
export function supportEmail() {
  const v = process.env.NEXT_PUBLIC_SUPPORT_EMAIL?.trim();
  return v && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? v : null;
}

export function Footer({ ctx }: { ctx: MarketingContext }) {
  const { t, locale } = ctx;
  const f = t.footer;
  const h = (p: string) => localizedHref(p, ctx);
  const email = supportEmail();
  const cols: { title: string; links: { href: string; label: string; external?: boolean }[] }[] = [
    {
      title: f.product,
      links: [
        { href: h("/features"), label: f.features },
        { href: h("/pricing"), label: f.pricing },
        { href: h("/security"), label: f.security },
      ],
    },
    {
      title: f.resources,
      links: [
        { href: h("/#faq"), label: f.help },
        // French-only guides and comparisons
        ...(locale === "fr"
          ? [
              { href: "/outils/indemnites-kilometriques?lang=fr", label: "Indemnités kilométriques" },
              { href: "/alternatives?lang=fr", label: "Comparatifs" },
            ]
          : []),
        ...(email ? [{ href: `mailto:${email}`, label: f.contact, external: true }] : []),
      ],
    },
    {
      title: f.legal,
      links: [
        { href: h("/legal/terms"), label: f.terms },
        { href: h("/legal/privacy"), label: f.privacy },
        { href: h("/legal/cookies"), label: f.cookies },
      ],
    },
  ];
  const link = cn("rounded text-[14px] text-white/70 transition-colors hover:text-white", focusDark);

  return (
    <footer className="bg-ink text-white">
      <Container className="py-14 sm:py-16">
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1fr]">
          <div>
            <Link href={h("/")} className={cn("inline-flex items-center gap-2.5 rounded-lg", focusDark)} aria-label={t.nav.home}>
              <LogoMark className="size-9" />
              <Wordmark className="text-white" />
            </Link>
            <p className="mt-4 max-w-xs text-[15px] text-white/70">{f.tagline}</p>
            <div className="mt-6 flex items-center gap-3">
              <span className="text-[13px] text-white/70">{f.language}</span>
              <LanguageSwitcher locale={locale} label={f.language} up />
            </div>
          </div>
          {cols.map((c) => (
            <nav key={c.title} aria-label={c.title}>
              <h2 className="text-[13px] font-semibold text-white">{c.title}</h2>
              <ul className="mt-4 grid gap-3">
                {c.links.map((l) => (
                  <li key={l.href}>
                    {l.external ? (
                      <a href={l.href} className={link}>{l.label}</a>
                    ) : (
                      <Link href={l.href} className={link}>{l.label}</Link>
                    )}
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
        <div className="mt-12 flex flex-col gap-2 border-t border-white/10 pt-6 text-[13px] text-white/70 sm:flex-row sm:justify-between">
          <p>{fmt(f.rights, { year: new Date().getFullYear(), brand: BRAND.name })}</p>
          <p>{f.pricesNote}</p>
        </div>
      </Container>
    </footer>
  );
}
