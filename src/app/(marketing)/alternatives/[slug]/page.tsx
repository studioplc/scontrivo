import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, Check, ExternalLink, Info } from "lucide-react";
import { MarketingShell } from "@/components/marketing/marketing-shell";
import { PageJsonLd } from "@/components/marketing/json-ld";
import { FinalCta } from "@/components/marketing/final-cta";
import { brand } from "@/components/marketing/brand";
import { btn, Container, Eyebrow, Glow } from "@/components/marketing/ui";
import { formatPrice, PLANS } from "@/lib/plans";
import { cn } from "@/lib/utils";
import { ALTERNATIVES, alternativeBySlug } from "@/marketing/alternatives";
import { frenchPageMetadata } from "@/marketing/metadata";
import { siteUrl, getMarketingContext, type SearchParams } from "@/marketing/server";

type Params = Promise<{ slug: string }>;

export const dynamicParams = false;
export function generateStaticParams() {
  return ALTERNATIVES.map((a) => ({ slug: a.slug }));
}

export async function generateMetadata({ params }: { params: Params }) {
  const a = alternativeBySlug((await params).slug);
  if (!a) return {};
  return frenchPageMetadata(
    `/alternatives/${a.slug}`,
    `Alternative à ${a.name} : Impekko, reçus et notes de frais par IA`,
    `Vous cherchez une alternative à ${a.name} ? Comparez prix, offre gratuite et fonctionnalités avec Impekko : lecture des reçus par IA, multi-devises, notes de frais. Faits vérifiés et sourcés.`,
    [`alternative ${a.name}`, `${a.name} avis`, `${a.name} prix`, `${a.name} vs Impekko`, "application notes de frais", "scanner de reçus"],
  );
}

const dateFr = (iso: string) => new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });

export default async function AlternativePage({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  const a = alternativeBySlug((await params).slug);
  if (!a) notFound();
  const ctx = await getMarketingContext(searchParams);
  const base = siteUrl();
  const url = `${base}/alternatives/${a.slug}?lang=fr`;
  const pro = PLANS.pro;
  const rows: { label: string; them: string; us: string }[] = [
    { label: "Pour qui", them: a.positioning, us: "Indépendants, TPE et petites équipes qui veulent ne plus saisir leurs dépenses." },
    { label: "Prix affichés", them: a.pricing, us: `Gratuit (${PLANS.free.scansPerMonth} lectures IA par mois), Pro ${formatPrice(pro.price.month, "fr")} TTC par mois (${pro.scansPerMonth} lectures, ${pro.maxUsers} utilisateurs), Ultra ${formatPrice(PLANS.ultra.price.month, "fr")} TTC par mois (${PLANS.ultra.scansPerMonth} lectures, ${PLANS.ultra.maxUsers} utilisateurs).` },
    { label: "Offre gratuite", them: a.freePlan, us: "Oui, sans carte bancaire et sans limite de durée" },
  ];
  const faq = [
    { q: `Impekko est-il une bonne alternative à ${a.name} ?`, a: `Oui si vous cherchez avant tout à capturer et classer vos reçus et factures sans saisie, avec des prix publics et un plan gratuit. ${a.name} reste plus adapté si ${a.betterIf[0].charAt(0).toLowerCase()}${a.betterIf[0].slice(1)}.` },
    { q: `Combien coûte ${a.name} ?`, a: `${a.pricing} (relevé sur le site officiel le ${dateFr(a.checkedOn)} ; les tarifs peuvent évoluer).` },
    { q: "Puis-je essayer Impekko gratuitement ?", a: `Oui : le plan gratuit inclut ${PLANS.free.scansPerMonth} lectures IA par mois, sans carte bancaire. Vous passez à Pro ou Ultra seulement si vous en avez besoin, sans engagement.` },
  ];
  const others = ALTERNATIVES.filter((o) => o.slug !== a.slug);

  return (
    <MarketingShell ctx={ctx}>
      <PageJsonLd
        graph={[
          { "@type": "FAQPage", "@id": `${url}#faq`, inLanguage: "fr-FR", mainEntity: faq.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })) },
          { "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: "Accueil", item: `${base}/?lang=fr` }, { "@type": "ListItem", position: 2, name: "Alternatives", item: `${base}/alternatives?lang=fr` }, { "@type": "ListItem", position: 3, name: `Alternative à ${a.name}`, item: url }] },
        ]}
      />
      <section className="relative isolate overflow-clip bg-ink pb-16 pt-32 sm:pb-20 sm:pt-40">
        <Glow />
        <Container>
          <div className="max-w-3xl">
            <Eyebrow dark>Alternative à {a.name}</Eyebrow>
            <h1 className="mt-4 text-balance text-[clamp(2.1rem,1.4rem+3.2vw,3.75rem)] font-semibold leading-[1.03] tracking-[-0.04em] text-white">
              {brand(`L’alternative à ${a.name} qui fait la saisie à votre place : Impekko`)}
            </h1>
            <p className="mt-5 max-w-2xl text-pretty text-lg leading-relaxed text-white/75">{brand(`${a.intent} Prenez la photo, Impekko lit le reçu, contrôle les montants, convertit les devises et prépare vos notes de frais.`)}</p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <a href="/signup" className={cn(btn.primary, "min-h-12 px-6 text-base")}>Essayer gratuitement <ArrowRight className="size-4" aria-hidden /></a>
              <a href="#comparatif" className={cn(btn.ghostDark, "min-h-12 px-6 text-base")}>Voir le comparatif</a>
            </div>
          </div>
        </Container>
      </section>

      <div className="py-16 sm:py-24">
        <Container className="max-w-[1040px] space-y-16">
          <section aria-labelledby="comparatif" id="comparatif" className="scroll-mt-24">
            <h2 id="comparatif-t" className="text-[clamp(1.5rem,1.2rem+1.2vw,2.1rem)] font-semibold tracking-[-0.03em] text-fg">{brand(`${a.name} ou Impekko : l’essentiel`)}</h2>
            <div className="mt-6 overflow-x-auto rounded-2xl bg-surface shadow-card ring-1 ring-border" role="region" aria-label="Comparatif" tabIndex={0}>
              <table className="w-full min-w-[640px] border-collapse text-[14.5px]">
                <thead>
                  <tr className="border-b border-border text-[13px] text-muted">
                    <th scope="col" className="w-40 px-5 py-3 text-left font-medium" />
                    <th scope="col" className="px-5 py-3 text-left font-semibold text-fg">{a.name}</th>
                    <th scope="col" className="bg-brand-soft/60 px-5 py-3 text-left font-semibold text-fg">{brand("Impekko")}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.label} className="border-t border-border align-top">
                      <th scope="row" className="px-5 py-4 text-left font-medium text-muted">{r.label}</th>
                      <td className="px-5 py-4 leading-relaxed text-fg">{r.them}</td>
                      <td className="bg-brand-soft/30 px-5 py-4 leading-relaxed text-fg">{r.us}</td>
                    </tr>
                  ))}
                  <tr className="border-t border-border align-top">
                    <th scope="row" className="px-5 py-4 text-left font-medium text-muted">Points forts mis en avant</th>
                    <td className="px-5 py-4"><List items={a.strengths} /></td>
                    <td className="bg-brand-soft/30 px-5 py-4"><List items={["Lecture des reçus et factures par IA, avec contrôles automatiques", "Photo depuis le téléphone, même hors ligne, PDF ou facture transférée par e-mail", "Multi-devises au taux BCE de la date de la dépense", "Notes de frais et exports CSV, Excel et PDF ; copie dans Google Drive"]} /></td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="mt-3 flex items-start gap-2 text-[13px] leading-relaxed text-muted">
              <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
              <span>
                Informations sur {a.name} relevées sur son site officiel le {dateFr(a.checkedOn)} :{" "}
                {a.sources.map((s, i) => (
                  <span key={s.url}>{i > 0 && ", "}<a className="inline-flex items-center gap-0.5 font-medium text-brand underline-offset-2 hover:underline" href={s.url} target="_blank" rel="noopener nofollow">{s.label}<ExternalLink className="size-3" aria-hidden /></a></span>
                ))}
                . Les prix concurrents sont indiqués tels qu’affichés (HT ou en dollars le cas échéant) ; ceux d’impekko sont TTC. Les offres évoluent : vérifiez-les avant de décider. {a.name} est une marque de son propriétaire, sans lien avec impekko.
              </span>
            </p>
          </section>

          <div className="grid gap-6 md:grid-cols-2">
            <section aria-labelledby="why" className="rounded-3xl bg-surface p-6 shadow-card ring-1 ring-border sm:p-8">
              <h2 id="why" className="text-[20px] font-semibold tracking-[-0.02em] text-fg">{brand("Pourquoi choisir Impekko")}</h2>
              <List items={a.whyImpekko} className="mt-4" />
            </section>
            <section aria-labelledby="better" className="rounded-3xl bg-surface p-6 ring-1 ring-border sm:p-8">
              <h2 id="better" className="text-[20px] font-semibold tracking-[-0.02em] text-fg">{a.name} reste le meilleur choix si…</h2>
              <ul className="mt-4 space-y-2.5">
                {a.betterIf.map((b) => (
                  <li key={b} className="relative pl-5 text-[15px] leading-relaxed text-fg before:absolute before:left-0 before:top-[0.65em] before:size-1.5 before:rounded-full before:bg-muted">{b}</li>
                ))}
              </ul>
              <p className="mt-4 text-[13.5px] text-muted">Nous préférons vous le dire : le bon outil est celui qui correspond à votre besoin.</p>
            </section>
          </div>

          <section aria-labelledby="faq-alt">
            <h2 id="faq-alt" className="text-[clamp(1.5rem,1.2rem+1.2vw,2rem)] font-semibold tracking-[-0.03em] text-fg">Questions fréquentes</h2>
            <div className="mt-6 divide-y divide-border rounded-2xl bg-surface ring-1 ring-border">
              {faq.map((f) => (
                <details key={f.q} className="group px-5">
                  <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-4 text-[16px] font-semibold text-fg">
                    {brand(f.q)}
                    <span aria-hidden className="text-muted transition group-open:rotate-45">+</span>
                  </summary>
                  <p className="pb-5 text-[15.5px] leading-relaxed text-muted">{brand(f.a)}</p>
                </details>
              ))}
            </div>
          </section>

          <nav aria-label="Autres comparatifs" className="flex flex-wrap items-center gap-2 text-[14px]">
            <span className="mr-1 text-muted">Autres comparatifs :</span>
            {others.map((o) => (
              <Link key={o.slug} href={`/alternatives/${o.slug}?lang=fr`} className="rounded-full bg-surface px-3 py-1.5 font-medium text-fg ring-1 ring-border hover:bg-surface-2">Alternative à {o.name}</Link>
            ))}
            <Link href="/outils/indemnites-kilometriques?lang=fr" className="rounded-full bg-surface px-3 py-1.5 font-medium text-fg ring-1 ring-border hover:bg-surface-2">Calcul des indemnités kilométriques</Link>
          </nav>
        </Container>
      </div>
      <FinalCta t={ctx.t.finalCta} />
    </MarketingShell>
  );
}

function List({ items, className }: { items: string[]; className?: string }) {
  return (
    <ul className={cn("space-y-2.5", className)}>
      {items.map((it) => (
        <li key={it} className="flex gap-2.5 text-[15px] leading-relaxed text-fg">
          <Check className="mt-1 size-4 shrink-0 text-brand" strokeWidth={2.6} aria-hidden />
          <span>{brand(it)}</span>
        </li>
      ))}
    </ul>
  );
}
