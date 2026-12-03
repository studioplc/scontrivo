import Link from "next/link";
import { ArrowRight, Info } from "lucide-react";
import { PAGES_PER_SCAN } from "@/lib/plans";
import { fmt, type Locale } from "@/marketing/locale";
import type { MarketingDictionary } from "@/marketing/types";
import { PricingToggle } from "./pricing-toggle";
import { btn, Container, SectionHeading } from "./ui";

export function PricingSection({ t, locale, detailsHref, as = "h2" }: { t: MarketingDictionary["pricing"]; locale: Locale; detailsHref?: string; as?: "h1" | "h2" }) {
  return (
    <section id="pricing" aria-labelledby={as === "h2" ? "pricing-title" : undefined} aria-label={as === "h2" ? undefined : t.title} className={as === "h2" ? "scroll-mt-20 py-20 sm:py-28" : "scroll-mt-20 py-12 sm:py-16"}>
      <Container>
        {as === "h2" && <SectionHeading id="pricing-title" eyebrow={t.eyebrow} title={t.title} body={t.subtitle} />}
        <div className={as === "h2" ? "mt-10" : undefined}>
          <PricingToggle t={t} locale={locale} />
        </div>
        <ul className="mx-auto mt-8 max-w-3xl space-y-2">
          {t.notes.map((n) => (
            <li key={n} className="flex gap-2 text-[13.5px] leading-relaxed text-muted">
              <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
              {fmt(n, { pages: PAGES_PER_SCAN })}
            </li>
          ))}
        </ul>
        {detailsHref && (
          <div className="mt-8 flex justify-center">
            <Link href={detailsHref} className={btn.ghostLight}>
              {t.seeDetails} <ArrowRight className="size-4" aria-hidden />
            </Link>
          </div>
        )}
      </Container>
    </section>
  );
}
