"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Menu, X } from "lucide-react";
import { LogoMark, Wordmark } from "@/components/logo";
import { cn } from "@/lib/utils";
import type { Locale } from "@/marketing/locale";
import type { MarketingDictionary } from "@/marketing/types";
import { LanguageSwitcher } from "./language-switcher";
import { btn, focusDark } from "./ui";

export interface HeaderLinks {
  home: string;
  product: string;
  howItWorks: string;
  pricing: string;
  security: string;
}

/** Fixed header: transparent over the Midnight hero, frosted after scrolling. Hamburger menu below md. */
export function PublicHeader({ t, locale, links, signedIn }: { t: MarketingDictionary["nav"]; locale: Locale; links: HeaderLinks; signedIn: boolean }) {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const close = useCallback((restoreFocus = false) => {
    setOpen(false);
    if (restoreFocus) buttonRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close(true);
    const mq = window.matchMedia("(min-width: 1024px)");
    const onMq = () => mq.matches && close();
    document.addEventListener("keydown", onKey);
    mq.addEventListener("change", onMq);
    return () => {
      document.removeEventListener("keydown", onKey);
      mq.removeEventListener("change", onMq);
    };
  }, [open, close]);

  const nav = [
    { href: links.product, label: t.product },
    { href: links.howItWorks, label: t.howItWorks },
    { href: links.pricing, label: t.pricing },
    { href: links.security, label: t.security },
  ];

  const navLink = cn("whitespace-nowrap rounded-full px-3 py-2 text-[14px] text-white/80 transition-colors hover:text-white", focusDark);

  return (
    <header
      className={cn(
        "fixed inset-x-0 top-0 z-50 transition-[background-color,border-color,backdrop-filter] duration-300",
        open ? "border-b border-white/10 bg-ink" : scrolled ? "border-b border-white/10 bg-ink/85 backdrop-blur-xl backdrop-saturate-150" : "border-b border-transparent bg-transparent",
      )}
    >
      <div className="mx-auto flex h-16 w-full max-w-[1200px] items-center gap-3 px-4 sm:px-6 lg:px-8">
        <Link href={links.home} aria-label={t.home} className={cn("-m-1 flex items-center gap-2.5 rounded-lg p-1 text-white", focusDark)}>
          <LogoMark className="size-9" />
          <Wordmark className="text-white" />
        </Link>

        <nav aria-label={t.mainNav} className="ml-6 hidden items-center lg:flex">
          {nav.map((n) => (
            <Link key={n.label} href={n.href} className={navLink}>
              {n.label}
            </Link>
          ))}
        </nav>

        <div className="ml-auto hidden items-center gap-2 lg:flex">
          <LanguageSwitcher locale={locale} label={t.language} />
          {signedIn ? (
            <Link href="/dashboard" className={cn(btn.primary, "min-h-10 whitespace-nowrap px-4 text-[14px]")}>
              {t.openApp}
            </Link>
          ) : (
            <>
              <Link href="/login" className={navLink}>
                {t.signIn}
              </Link>
              <Link href="/signup" className={cn(btn.primary, "min-h-10 whitespace-nowrap px-4 text-[14px]")}>
                {t.getStarted}
              </Link>
            </>
          )}
        </div>

        <button
          ref={buttonRef}
          type="button"
          className={cn("ml-auto inline-flex size-11 items-center justify-center rounded-full text-white hover:bg-white/10 lg:hidden", focusDark)}
          aria-expanded={open}
          aria-controls="mobile-menu"
          aria-label={open ? t.closeMenu : t.openMenu}
          onClick={() => setOpen((o) => !o)}
        >
          {open ? <X className="size-5" aria-hidden /> : <Menu className="size-5" aria-hidden />}
        </button>
      </div>

      <div id="mobile-menu" hidden={!open} className="lg:hidden">
        <div className="max-h-[calc(100dvh-4rem)] overflow-y-auto border-t border-white/10 px-4 pb-6 pt-3">
          <nav aria-label={t.mainNav}>
            <ul className="grid gap-1">
              {nav.map((n) => (
                <li key={n.label}>
                  <Link href={n.href} onClick={() => close()} className={cn("flex min-h-12 items-center rounded-xl px-3 text-[17px] font-medium text-white hover:bg-white/[0.06]", focusDark)}>
                    {n.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <div className="mt-4 flex items-center justify-between gap-3 border-t border-white/10 pt-4">
            <span className="text-sm text-white/70">{t.language}</span>
            <LanguageSwitcher locale={locale} label={t.language} />
          </div>
          <div className="mt-4 grid gap-2">
            {signedIn ? (
              <Link href="/dashboard" className={btn.primary} onClick={() => close()}>
                {t.openApp}
              </Link>
            ) : (
              <>
                <Link href="/signup" className={btn.primary} onClick={() => close()}>
                  {t.getStarted}
                </Link>
                <Link href="/login" className={btn.ghostDark} onClick={() => close()}>
                  {t.signIn}
                </Link>
              </>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
