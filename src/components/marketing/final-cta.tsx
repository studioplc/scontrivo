import { ArrowRight } from "lucide-react";
import { LogoMark } from "@/components/logo";
import type { MarketingDictionary } from "@/marketing/types";
import { cn } from "@/lib/utils";
import { btn, Container, Glow } from "./ui";
import { brand } from "./brand";

export function FinalCta({ t, signupHref = "/signup" }: { t: MarketingDictionary["finalCta"]; signupHref?: string }) {
  return (
    <section aria-labelledby="final-cta-title" className="px-4 pb-20 sm:px-6 sm:pb-28">
      <Container className="px-0 sm:px-0 lg:px-0">
        <div className="relative isolate overflow-hidden rounded-[32px] bg-ink px-6 py-16 text-center sm:px-12 sm:py-24">
          <Glow />
          <LogoMark className="mx-auto size-12" />
          <h2 id="final-cta-title" className="mx-auto mt-6 max-w-2xl text-balance text-[clamp(2rem,1.3rem+3vw,3.5rem)] font-semibold leading-[1.02] tracking-[-0.04em] text-white">
            {brand(t.title)}
          </h2>
          <p className="mt-4 text-lg text-white/75">{brand(t.body)}</p>
          <a href={signupHref} className={cn(btn.primary, "mt-8 min-h-12 px-6 text-base")}>
            {t.cta} <ArrowRight className="size-4" aria-hidden />
          </a>
        </div>
      </Container>
    </section>
  );
}
