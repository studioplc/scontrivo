import { BarChart3, Check, Copy, Cpu, FileText, Fingerprint, Globe, LockKeyhole, ScanText, Smartphone, Sparkles, Upload, UsersRound, Clock } from "lucide-react";
import { MarketingShell } from "@/components/marketing/marketing-shell";
import { JsonLd } from "@/components/marketing/json-ld";
import { FeatureBento } from "@/components/marketing/feature-bento";
import { FinalCta } from "@/components/marketing/final-cta";
import { Container, PageHero } from "@/components/marketing/ui";
import { localizedHref } from "@/marketing/locale";
import { marketingMetadata } from "@/marketing/metadata";
import { siteUrl, getMarketingContext, type SearchParams } from "@/marketing/server";

const ICONS: Record<string, typeof ScanText> = {
  scan: ScanText, phone: Smartphone, upload: Upload, globe: Globe, copy: Copy, fingerprint: Fingerprint, ai: Cpu,
  report: FileText, chart: BarChart3, sparkles: Sparkles, check: UsersRound, lock: LockKeyhole,
};

export function generateMetadata({ searchParams }: { searchParams: SearchParams }) {
  return marketingMetadata("/features", "features", searchParams);
}

export default async function FeaturesPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await getMarketingContext(searchParams);
  const { t, locale } = ctx;
  const f = t.featuresPage;
  return (
    <MarketingShell ctx={ctx}>
      <JsonLd ctx={ctx} base={siteUrl()} url={`${siteUrl()}/features`} name={ctx.t.meta.pages.features.title} />
      <PageHero eyebrow={f.eyebrow} title={f.title} body={f.subtitle} />
      <div className="py-16 sm:py-24">
        <Container className="space-y-16">
          {f.groups.map((g) => (
            <section key={g.title} aria-labelledby={`g-${g.title}`} className="grid gap-6 lg:grid-cols-[220px_1fr] lg:gap-12">
              <h2 id={`g-${g.title}`} className="text-[13px] font-semibold uppercase tracking-[0.14em] text-brand lg:pt-6">{g.title}</h2>
              <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {g.items.map((item) => {
                  const Icon = ICONS[item.icon] ?? Check;
                  return (
                    <li key={item.title} className="rounded-3xl bg-surface p-6 shadow-card ring-1 ring-border">
                      <span className="grid size-10 place-items-center rounded-xl bg-brand-soft text-brand"><Icon className="size-5" aria-hidden /></span>
                      <h3 className="mt-4 text-[17px] font-semibold tracking-[-0.01em] text-fg">{item.title}</h3>
                      <p className="mt-1.5 text-[15px] leading-relaxed text-muted">{item.body}</p>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </Container>
      </div>
      <FeatureBento t={t} locale={locale} featuresHref={localizedHref("/features", ctx)} showMoreLink={false} />
      <section aria-labelledby="not-yet" className="py-16 sm:py-24">
        <Container>
          <div className="mx-auto max-w-3xl rounded-3xl border border-dashed border-border-strong p-6 sm:p-8">
            <h2 id="not-yet" className="flex items-center gap-2 text-[20px] font-semibold tracking-[-0.02em] text-fg">
              <Clock className="size-5 text-muted" aria-hidden /> {f.notYet.title}
            </h2>
            <p className="mt-1 text-[15px] text-muted">{f.notYet.body}</p>
            <ul className="mt-5 space-y-2.5">
              {f.notYet.items.map((i) => (
                <li key={i} className="flex gap-2.5 text-[15px] text-fg">
                  <span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-subtle" />
                  {i}
                </li>
              ))}
            </ul>
          </div>
        </Container>
      </section>
      <FinalCta t={t.finalCta} />
    </MarketingShell>
  );
}
