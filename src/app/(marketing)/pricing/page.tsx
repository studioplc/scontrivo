import { MarketingShell } from "@/components/marketing/marketing-shell";
import { JsonLd } from "@/components/marketing/json-ld";
import { PricingSection } from "@/components/marketing/pricing-section";
import { ComparisonTable } from "@/components/marketing/comparison-table";
import { FAQ } from "@/components/marketing/faq";
import { FinalCta } from "@/components/marketing/final-cta";
import { PageHero } from "@/components/marketing/ui";
import { marketingMetadata } from "@/marketing/metadata";
import { siteUrl, getMarketingContext, type SearchParams } from "@/marketing/server";

export function generateMetadata({ searchParams }: { searchParams: SearchParams }) {
  return marketingMetadata("/pricing", "pricing", searchParams);
}

export default async function PricingPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await getMarketingContext(searchParams);
  const { t, locale } = ctx;
  return (
    <MarketingShell ctx={ctx}>
      <JsonLd ctx={ctx} base={siteUrl()} url={`${siteUrl()}/pricing`} name={ctx.t.meta.pages.pricing.title} />
      <PageHero eyebrow={t.pricing.eyebrow} title={t.pricing.title} body={t.pricing.subtitle} />
      <div className="-mt-4">
        <PricingSection t={t.pricing} locale={locale} as="h1" />
      </div>
      <ComparisonTable t={t.table} pricing={t.pricing} common={t.common} locale={locale} />
      <FAQ t={t.faq} id="pricing-faq" />
      <FinalCta t={t.finalCta} />
    </MarketingShell>
  );
}
