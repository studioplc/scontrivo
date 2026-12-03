"use client";
import { usePathname } from "next/navigation";
import { LOCALES, LOCALE_COOKIE, LOCALE_LABEL, LOCALE_QUERY, type Locale } from "@/marketing/locale";
import { cn } from "@/lib/utils";

/** EN/FR switch: remembers the choice in a cookie and navigates to ?lang=xx so the URL stays shareable. */
export function LanguageSwitcher({ locale, label, dark = true, className }: { locale: Locale; label: string; dark?: boolean; className?: string }) {
  const pathname = usePathname() || "/";
  return (
    <div role="group" aria-label={label} className={cn("inline-flex items-center rounded-full p-0.5 text-[12px] font-semibold", dark ? "bg-white/[0.07] ring-1 ring-inset ring-white/15" : "bg-surface-2 ring-1 ring-inset ring-border", className)}>
      {LOCALES.map((l) => {
        const active = l === locale;
        return (
          <a
            key={l}
            href={`${pathname}?${LOCALE_QUERY}=${l}`}
            hrefLang={l}
            lang={l}
            aria-current={active ? "true" : undefined}
            title={LOCALE_LABEL[l].name}
            onClick={() => {
              document.cookie = `${LOCALE_COOKIE}=${l}; path=/; max-age=31536000; SameSite=Lax`;
            }}
            className={cn(
              "inline-flex min-h-8 min-w-9 items-center justify-center rounded-full px-2 transition-colors focus-visible:outline-2 focus-visible:outline-offset-1",
              dark ? "focus-visible:outline-white" : "focus-visible:outline-[var(--brand)]",
              active
                ? dark ? "bg-white text-ink" : "bg-surface text-fg shadow-card"
                : dark ? "text-white/75 hover:text-white" : "text-muted hover:text-fg",
            )}
          >
            <span className="sr-only">{LOCALE_LABEL[l].name}</span>
            <span aria-hidden>{LOCALE_LABEL[l].short}</span>
          </a>
        );
      })}
    </div>
  );
}
