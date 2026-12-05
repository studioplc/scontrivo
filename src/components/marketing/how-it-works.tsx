import { ArrowRight, Camera, ScanText, FolderCheck } from "lucide-react";
import type { MarketingDictionary } from "@/marketing/types";
import { btn, Container, SectionHeading } from "./ui";
import { brand } from "./brand";

const ICONS = [Camera, ScanText, FolderCheck];

export function HowItWorks({ t, demoHref }: { t: MarketingDictionary["how"]; demoHref: string }) {
  return (
    <section id="how-it-works" aria-labelledby="how-title" className="scroll-mt-20 py-20 sm:py-28">
      <Container>
        <SectionHeading id="how-title" eyebrow={t.eyebrow} title={t.title} />
        <ol className="relative mt-14 grid gap-5 md:grid-cols-3 md:gap-6">
          {/* subtle progression line */}
          <div aria-hidden className="absolute left-[16.6%] right-[16.6%] top-10 hidden h-px bg-gradient-to-r from-brand/0 via-brand/50 to-brand/0 md:block" />
          {t.steps.map((s, i) => {
            const Icon = ICONS[i] ?? Camera;
            return (
              <li key={s.title} className="relative rounded-3xl bg-surface p-6 shadow-card ring-1 ring-border sm:p-7">
                <div className="flex items-center gap-3">
                  <span className="relative grid size-12 place-items-center rounded-2xl bg-ink text-white ring-4 ring-bg">
                    <Icon className="size-5" aria-hidden />
                  </span>
                  <span className="tabular text-[13px] font-semibold text-brand">0{i + 1}</span>
                </div>
                <h3 className="mt-5 text-[20px] font-semibold tracking-[-0.02em] text-fg">{s.title}</h3>
                <p className="mt-2 text-[15.5px] leading-relaxed text-muted">{brand(s.body)}</p>
              </li>
            );
          })}
        </ol>
        <div className="mt-10 flex justify-center">
          <a href={demoHref} className={btn.ghostLight}>
            {t.cta} <ArrowRight className="size-4" aria-hidden />
          </a>
        </div>
      </Container>
    </section>
  );
}
