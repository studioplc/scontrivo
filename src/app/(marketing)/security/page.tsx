import { ShieldCheck } from "lucide-react";
import { MarketingShell } from "@/components/marketing/marketing-shell";
import { JsonLd } from "@/components/marketing/json-ld";
import { FinalCta } from "@/components/marketing/final-cta";
import { supportEmail } from "@/components/marketing/footer";
import { Container, PageHero } from "@/components/marketing/ui";
import { marketingMetadata } from "@/marketing/metadata";
import { siteUrl, getMarketingContext, type SearchParams } from "@/marketing/server";

export function generateMetadata({ searchParams }: { searchParams: SearchParams }) {
  return marketingMetadata("/security", "security", searchParams);
}

export default async function SecurityPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await getMarketingContext(searchParams);
  const s = ctx.t.securityPage;
  const email = supportEmail();
  return (
    <MarketingShell ctx={ctx}>
      <JsonLd ctx={ctx} base={siteUrl()} url={`${siteUrl()}/security`} name={ctx.t.meta.pages.security.title} />
      <PageHero eyebrow={s.eyebrow} title={s.title} body={s.subtitle} />
      <div className="py-16 sm:py-24">
        <Container className="max-w-[960px]">
          <nav aria-label={ctx.t.legal.toc} className="mb-12 flex flex-wrap gap-2">
            {s.sections.map((sec, i) => (
              <a key={sec.title} href={`#s${i + 1}`} className="rounded-full bg-surface px-3 py-1.5 text-[13px] font-medium text-fg ring-1 ring-border hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand)]">
                {sec.title}
              </a>
            ))}
          </nav>
          <div className="space-y-12">
            {s.sections.map((sec, i) => (
              <section key={sec.title} id={`s${i + 1}`} aria-labelledby={`s${i + 1}-t`} className="scroll-mt-24">
                <h2 id={`s${i + 1}-t`} className="flex items-start gap-3 text-[clamp(1.375rem,1.1rem+1vw,1.75rem)] font-semibold tracking-[-0.025em] text-fg">
                  <span className="tabular mt-1 grid size-7 shrink-0 place-items-center rounded-lg bg-ink text-[13px] text-white">{i + 1}</span>
                  {sec.title}
                </h2>
                <ul className="mt-5 space-y-3 pl-10">
                  {sec.items.map((it) => (
                    <li key={it} className="relative text-[16px] leading-relaxed text-fg before:absolute before:-left-5 before:top-[0.7em] before:size-1.5 before:rounded-full before:bg-brand">
                      {it}
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
          <p className="mt-14 flex gap-3 rounded-2xl bg-surface p-5 text-[15px] text-fg ring-1 ring-border">
            <ShieldCheck className="size-5 shrink-0 text-brand" aria-hidden />
            {email ? (
              <span>
                {s.reportWithEmail.split("{email}")[0]}
                <a href={`mailto:${email}`} className="font-medium underline underline-offset-2">{email}</a>
                {s.reportWithEmail.split("{email}")[1]}
              </span>
            ) : (
              s.report
            )}
          </p>
        </Container>
      </div>
      <FinalCta t={ctx.t.finalCta} />
    </MarketingShell>
  );
}
