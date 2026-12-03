import { MarketingShell } from "@/components/marketing/marketing-shell";
import { LegalPage } from "@/components/marketing/legal-page";
import { marketingMetadata } from "@/marketing/metadata";
import { getMarketingContext, type SearchParams } from "@/marketing/server";

export function generateMetadata({ searchParams }: { searchParams: SearchParams }) {
  return marketingMetadata("/legal/privacy", "privacy", searchParams);
}

export default async function PrivacyPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await getMarketingContext(searchParams);
  return (
    <MarketingShell ctx={ctx}>
      <LegalPage ctx={ctx} page="privacy" />
    </MarketingShell>
  );
}
