import { TriangleAlert } from "lucide-react";
import type { MarketingContext } from "@/marketing/server";
import { Container, PageHero } from "./ui";

/** Draft legal page: prominent "to be validated" notice, placeholders in [brackets], no invented company details. */
export function LegalPage({ ctx, page }: { ctx: MarketingContext; page: keyof MarketingContext["t"]["legal"]["pages"] }) {
  const l = ctx.t.legal;
  const p = l.pages[page];
  return (
    <>
      <PageHero eyebrow={ctx.t.footer.legal} title={p.title} />
      <div className="py-14 sm:py-20">
        <Container className="max-w-[820px]">
          <div role="note" className="flex gap-3 rounded-2xl bg-warning-soft p-5 text-[15px] font-medium text-[#7a4f00] ring-1 ring-warning/40 dark:text-warning">
            <TriangleAlert className="mt-0.5 size-5 shrink-0" aria-hidden />
            {l.notice}
          </div>
          <p className="mt-6 text-[14px] text-muted">{l.lastUpdated}</p>
          <div className="mt-8 space-y-10">
            {p.sections.map((s) => (
              <section key={s.heading}>
                <h2 className="text-[20px] font-semibold tracking-[-0.02em] text-fg">{s.heading}</h2>
                {s.body.map((para) => (
                  <p key={para} className="mt-3 text-[16px] leading-relaxed text-fg/90">{para}</p>
                ))}
              </section>
            ))}
          </div>
        </Container>
      </div>
    </>
  );
}
