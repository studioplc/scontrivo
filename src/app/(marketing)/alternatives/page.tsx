import Link from "next/link";
import { ArrowRight, Calculator } from "lucide-react";
import { MarketingShell } from "@/components/marketing/marketing-shell";
import { FinalCta } from "@/components/marketing/final-cta";
import { brand } from "@/components/marketing/brand";
import { Container, PageHero } from "@/components/marketing/ui";
import { ALTERNATIVES } from "@/marketing/alternatives";
import { frenchPageMetadata } from "@/marketing/metadata";
import { getMarketingContext, type SearchParams } from "@/marketing/server";

export function generateMetadata() {
  return frenchPageMetadata(
    "/alternatives",
    "Alternatives aux logiciels de notes de frais : comparatifs Impekko",
    `Expensya, N2F, Spendesk, Dext, Shoeboxed : comparez prix, offre gratuite et fonctionnalités avec Impekko. Faits vérifiés sur les sites officiels.`,
    ["alternative logiciel notes de frais", "comparatif notes de frais", "application notes de frais gratuite"],
  );
}

export default async function AlternativesIndex({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await getMarketingContext(searchParams);
  return (
    <MarketingShell ctx={ctx}>
      <PageHero eyebrow="Comparatifs" title="Vous cherchez une alternative pour vos reçus et notes de frais ?" body="Des comparatifs honnêtes : faits relevés sur les sites officiels, sources et date de vérification, et les cas où l’autre outil reste le meilleur choix." />
      <div className="py-16 sm:py-24">
        <Container className="max-w-[1040px]">
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {ALTERNATIVES.map((a) => (
              <li key={a.slug}>
                <Link href={`/alternatives/${a.slug}?lang=fr`} className="group flex h-full flex-col rounded-3xl bg-surface p-6 shadow-card ring-1 ring-border transition hover:ring-brand">
                  <span className="text-[13px] font-medium uppercase tracking-[0.12em] text-brand">Alternative à</span>
                  <span className="mt-1 text-[24px] font-semibold tracking-[-0.03em] text-fg">{a.name}</span>
                  <span className="mt-3 flex-1 text-[14.5px] leading-relaxed text-muted">{brand(a.intent)}</span>
                  <span className="mt-5 inline-flex items-center gap-1.5 text-[14px] font-semibold text-fg">Voir le comparatif <ArrowRight className="size-4 transition group-hover:translate-x-0.5" aria-hidden /></span>
                </Link>
              </li>
            ))}
            <li>
              <Link href="/outils/indemnites-kilometriques?lang=fr" className="group flex h-full flex-col rounded-3xl bg-ink p-6 text-white transition hover:ring-2 hover:ring-brand">
                <Calculator className="size-6 text-[#B4ABFF]" aria-hidden />
                <span className="mt-3 text-[20px] font-semibold tracking-[-0.02em]">Calcul des indemnités kilométriques</span>
                <span className="mt-2 flex-1 text-[14.5px] leading-relaxed text-white/70">Simulateur gratuit du barème officiel : voiture, moto, électrique.</span>
                <span className="mt-5 inline-flex items-center gap-1.5 text-[14px] font-semibold">Calculer <ArrowRight className="size-4" aria-hidden /></span>
              </Link>
            </li>
          </ul>
        </Container>
      </div>
      <FinalCta t={ctx.t.finalCta} />
    </MarketingShell>
  );
}
