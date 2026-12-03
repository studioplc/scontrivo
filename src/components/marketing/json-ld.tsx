import { BRAND } from "@/lib/brand";
import { PLAN_IDS, PLANS } from "@/lib/plans";
import type { MarketingContext } from "@/marketing/server";

/** SoftwareApplication structured data: name, category and list prices only — no ratings or reviews. */
export function JsonLd({ ctx, url }: { ctx: MarketingContext; url: string }) {
  const data = {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: BRAND.name,
    applicationCategory: "FinanceApplication",
    operatingSystem: "Web",
    url,
    inLanguage: ctx.locale,
    description: ctx.t.meta.description,
    offers: PLAN_IDS.map((id) => ({
      "@type": "Offer",
      name: ctx.t.pricing.plans[id].name,
      price: (PLANS[id].price.month / 100).toFixed(2),
      priceCurrency: "USD",
    })),
  };
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />;
}
