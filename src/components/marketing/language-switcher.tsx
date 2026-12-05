"use client";
import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { Check, ChevronDown, Globe } from "lucide-react";
import { HTML_LANG, LOCALES, LOCALE_COOKIE, LOCALE_LABEL, LOCALE_QUERY, type Locale } from "@/marketing/locale";
import { cn } from "@/lib/utils";

/**
 * Language menu (native <details>: works without JavaScript, keyboard and screen-reader friendly).
 * Remembers the choice in a cookie and navigates to ?lang=xx so the URL stays shareable and indexable.
 */
export function LanguageSwitcher({ locale, label, dark = true, up = false, className }: { locale: Locale; label: string; dark?: boolean; up?: boolean; className?: string }) {
  const pathname = usePathname() || "/";
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (e: MouseEvent | KeyboardEvent) => {
      const d = ref.current;
      if (!d?.open) return;
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !d.contains(e.target as Node)) d.open = false;
    };
    document.addEventListener("click", close);
    document.addEventListener("keydown", close);
    return () => { document.removeEventListener("click", close); document.removeEventListener("keydown", close); };
  }, []);
  return (
    <details ref={ref} className={cn("group relative text-[13px]", className)}>
      <summary
        aria-label={`${label}: ${LOCALE_LABEL[locale].name}`}
        className={cn(
          "inline-flex min-h-9 cursor-pointer list-none items-center gap-1.5 rounded-full px-3 font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 [&::-webkit-details-marker]:hidden",
          dark ? "bg-white/[0.07] text-white/85 ring-1 ring-inset ring-white/15 hover:text-white focus-visible:outline-white" : "bg-surface-2 text-fg ring-1 ring-inset ring-border focus-visible:outline-[var(--brand)]",
        )}
      >
        <Globe className="size-3.5" aria-hidden />
        <span aria-hidden>{LOCALE_LABEL[locale].short}</span>
        <ChevronDown className="size-3.5 opacity-70 transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <ul
        aria-label={label}
        className={cn(
          "absolute right-0 z-50 min-w-44 overflow-hidden rounded-xl border p-1 shadow-pop",
          up ? "bottom-full mb-2" : "top-full mt-2",
          dark ? "border-white/10 bg-[#141a2a] text-white" : "border-border bg-surface text-fg",
        )}
      >
        {LOCALES.map((l) => {
          const active = l === locale;
          return (
            <li key={l}>
              <a
                href={`${pathname}?${LOCALE_QUERY}=${l}`}
                hrefLang={HTML_LANG[l]}
                lang={HTML_LANG[l]}
                aria-current={active ? "true" : undefined}
                onClick={() => {
                  document.cookie = `${LOCALE_COOKIE}=${l}; path=/; max-age=31536000; SameSite=Lax`;
                }}
                className={cn(
                  "flex min-h-9 items-center justify-between gap-3 rounded-lg px-3 py-1.5 transition-colors",
                  dark ? "hover:bg-white/[0.08]" : "hover:bg-surface-2",
                  active && "font-semibold",
                )}
              >
                <span>{LOCALE_LABEL[l].name}</span>
                {active ? <Check className="size-4" aria-hidden /> : <span className={cn("text-[11px]", dark ? "text-white/50" : "text-muted")}>{LOCALE_LABEL[l].short}</span>}
              </a>
            </li>
          );
        })}
      </ul>
    </details>
  );
}
