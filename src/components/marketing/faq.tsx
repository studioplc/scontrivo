import { Plus } from "lucide-react";
import { PLANS } from "@/lib/plans";
import { fmt } from "@/marketing/locale";
import type { MarketingDictionary } from "@/marketing/types";
import { Container, SectionHeading } from "./ui";
import { brand } from "./brand";

/** Native <details> accordion: keyboard and screen-reader friendly without JavaScript. */
export function FAQ({ t, id = "faq" }: { t: MarketingDictionary["faq"]; id?: string }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-20 py-20 sm:py-28">
      <Container className="grid gap-10 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16">
        <SectionHeading id={`${id}-title`} eyebrow={t.eyebrow} title={t.title} align="left" />
        <div className="divide-y divide-border border-y border-border">
          {t.items.map((item) => (
            <details key={item.q} className="group">
              <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-4 text-left text-[16.5px] font-medium text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand)] [&::-webkit-details-marker]:hidden">
                {brand(item.q)}
                <Plus className="size-5 shrink-0 text-muted transition-transform duration-200 group-open:rotate-45" aria-hidden />
              </summary>
              <p className="pb-5 pr-8 text-[15.5px] leading-relaxed text-muted">{brand(fmt(item.a, { n: PLANS.free.scansPerMonth }))}</p>
            </details>
          ))}
        </div>
      </Container>
    </section>
  );
}
