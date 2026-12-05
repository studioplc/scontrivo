import { MarketingShell } from "@/components/marketing/marketing-shell";
import { Hero } from "@/components/marketing/hero";
import { DemoSection } from "@/components/marketing/demo-section";
import { HowItWorks } from "@/components/marketing/how-it-works";
import { InboundSection } from "@/components/marketing/inbound-section";
import { FeatureBento } from "@/components/marketing/feature-bento";
import { CurrencyShowcase } from "@/components/marketing/currency-showcase";
import { AiProviders } from "@/components/marketing/ai-providers";
import { PrivacySection } from "@/components/marketing/privacy-section";
import { PricingSection } from "@/components/marketing/pricing-section";
import { FAQ } from "@/components/marketing/faq";
import { FinalCta } from "@/components/marketing/final-cta";
import { JsonLd } from "@/components/marketing/json-ld";
import { localizedHref } from "@/marketing/locale";
import { marketingMetadata } from "@/marketing/metadata";
import { siteUrl, getMarketingContext, type SearchParams } from "@/marketing/server";

export function generateMetadata({ searchParams }: { searchParams: SearchParams }) {
  return marketingMetadata("/", "home", searchParams);
}

/** Public landing page (the app itself lives under /dashboard). */
export default async function Home({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await getMarketingContext(searchParams);
  const { t, locale } = ctx;
  const h = (p: string) => localizedHref(p, ctx);
  return (
    <MarketingShell ctx={ctx}>
      <JsonLd ctx={ctx} base={siteUrl()} url={`${siteUrl()}/`} faq />
      <Hero t={t} locale={locale} />
      <DemoSection t={t} locale={locale} />
      <HowItWorks t={t.how} demoHref="#demo" />
      <InboundSection t={t.inbound} demoBadge={t.common.demoBadge} />
      <FeatureBento t={t} locale={locale} featuresHref={h("/features")} />
      <CurrencyShowcase t={t.currency} common={t.common} locale={locale} />
      <AiProviders t={t} />
      <PrivacySection t={t.privacy} securityHref={h("/security")} />
      <PricingSection t={t.pricing} locale={locale} detailsHref={h("/pricing#compare")} />
      <FAQ t={t.faq} />
      <FinalCta t={t.finalCta} />
    </MarketingShell>
  );
}
