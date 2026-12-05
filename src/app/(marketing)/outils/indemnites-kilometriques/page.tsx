import { MarketingShell } from "@/components/marketing/marketing-shell";
import { PageJsonLd } from "@/components/marketing/json-ld";
import { FinalCta } from "@/components/marketing/final-cta";
import { MileageCalculator } from "@/components/marketing/mileage-calculator";
import { Container, Eyebrow, Glow } from "@/components/marketing/ui";
import { MILEAGE, bracketFormula, type VehicleKind } from "@/marketing/mileage";
import { frenchPageMetadata } from "@/marketing/metadata";
import { siteUrl, getMarketingContext, type SearchParams } from "@/marketing/server";

const PATH = "/outils/indemnites-kilometriques";
const TITLE = `Calcul des indemnités kilométriques ${MILEAGE.incomeYear + 1} : simulateur gratuit du barème`;
const DESCRIPTION = `Calculez gratuitement vos indemnités kilométriques avec le ${MILEAGE.publishedLabel} : voiture, moto, cyclomoteur, majoration de 20 % pour l’électrique. Formules et tableaux complets.`;

export function generateMetadata() {
  return frenchPageMetadata(PATH, TITLE, DESCRIPTION, ["barème kilométrique", "calcul indemnités kilométriques", "frais kilométriques", "simulateur barème kilométrique", "frais réels voiture"]);
}

const FAQ = [
  {
    q: "Qui peut utiliser le barème kilométrique ?",
    a: "Les salariés qui optent pour la déduction des frais réels sur leur déclaration de revenus, à la place de l’abattement forfaitaire de 10 %. Les employeurs s’en servent aussi souvent comme référence pour rembourser les déplacements professionnels faits avec un véhicule personnel : dans la limite du barème, ces remboursements sont exonérés de cotisations sociales.",
  },
  {
    q: "Comment trouver la puissance fiscale de mon véhicule ?",
    a: "Elle figure en case P.6 de la carte grise (certificat d’immatriculation), exprimée en chevaux fiscaux (CV).",
  },
  {
    q: "Que couvre le montant calculé ?",
    a: "La dépréciation du véhicule, les frais d’entretien et de réparation, les pneumatiques, le carburant et l’assurance. Les frais de péage, de stationnement et les intérêts d’un emprunt pour l’achat du véhicule peuvent être ajoutés en plus, sur justificatifs.",
  },
  {
    q: "Comment s’applique la majoration pour les véhicules électriques ?",
    a: `Pour un véhicule 100 % électrique, le montant obtenu avec le barème est majoré de ${Math.round(MILEAGE.electricBonus * 100)} %. Le simulateur l’applique quand vous cochez la case correspondante.`,
  },
  {
    q: "Faut-il garder des justificatifs ?",
    a: "Oui : en cas de contrôle, vous devez pouvoir justifier la réalité des trajets (agenda, ordres de mission, relevés) et la puissance fiscale du véhicule. Les tickets de péage et de parking sont à conserver ; vous pouvez simplement les photographier avec impekko, qui les lit et les classe pour vous.",
  },
];

const KIND_ORDER: VehicleKind[] = ["car", "moto", "moped"];
const rangeLabel = (i: number, upTo: number | null, prev: number | null) =>
  upTo == null ? `Au-delà de ${(prev ?? 0).toLocaleString("fr-FR")} km` : i === 0 ? `Jusqu’à ${upTo.toLocaleString("fr-FR")} km` : `De ${((prev ?? 0) + 1).toLocaleString("fr-FR")} à ${upTo.toLocaleString("fr-FR")} km`;

export default async function MileagePage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await getMarketingContext(searchParams);
  const base = siteUrl();
  const url = `${base}${PATH}?lang=fr`;
  return (
    <MarketingShell ctx={ctx}>
      <PageJsonLd
        graph={[
          { "@type": "WebApplication", "@id": `${url}#app`, name: "Simulateur d’indemnités kilométriques", url, applicationCategory: "FinanceApplication", operatingSystem: "Web", inLanguage: "fr-FR", offers: { "@type": "Offer", price: "0", priceCurrency: "EUR" }, publisher: { "@id": `${base}/#organization` } },
          { "@type": "FAQPage", "@id": `${url}#faq`, inLanguage: "fr-FR", mainEntity: FAQ.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })) },
          { "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: "Accueil", item: `${base}/?lang=fr` }, { "@type": "ListItem", position: 2, name: "Indemnités kilométriques", item: url }] },
        ]}
      />
      <section className="relative isolate overflow-clip bg-ink pb-10 pt-32 sm:pt-40">
        <Glow />
        <Container>
          <div className="max-w-3xl">
            <Eyebrow dark>Outil gratuit · {MILEAGE.publishedLabel}</Eyebrow>
            <h1 className="mt-4 text-balance text-[clamp(2.1rem,1.4rem+3.2vw,3.75rem)] font-semibold leading-[1.03] tracking-[-0.04em] text-white">
              Calcul des indemnités kilométriques {MILEAGE.incomeYear + 1}
            </h1>
            <p className="mt-5 max-w-2xl text-pretty text-lg leading-relaxed text-white/75">
              Indiquez votre véhicule, sa puissance fiscale et vos kilomètres professionnels : le simulateur applique le barème officiel et affiche la formule utilisée. Gratuit, sans inscription, rien n’est envoyé.
            </p>
          </div>
        </Container>
      </section>
      <div className="bg-ink pb-16">
        <Container><MileageCalculator /></Container>
      </div>

      <div className="py-16 sm:py-24">
        <Container className="max-w-[960px] space-y-16">
          <section aria-labelledby="how">
            <h2 id="how" className="text-[clamp(1.5rem,1.2rem+1.2vw,2rem)] font-semibold tracking-[-0.03em] text-fg">Comment se calcule l’indemnité ?</h2>
            <div className="mt-4 space-y-4 text-[16px] leading-relaxed text-fg">
              <p>
                Le barème kilométrique fixe un montant selon le type de véhicule, sa puissance fiscale et la distance parcourue à titre professionnel sur l’année (notée <em>d</em>). Plus la distance augmente, plus le coût par kilomètre diminue : c’est pourquoi le barème est découpé en tranches, chacune avec sa propre formule.
              </p>
              <p>
                Exemple : avec une voiture de 5 CV et 8 000 km professionnels dans l’année, la tranche « de 5 001 à 20 000 km » s’applique, soit {bracketFormula(MILEAGE.vehicles.car.bands[2].brackets[1])}. L’indemnité annuelle est de{" "}
                {(8000 * MILEAGE.vehicles.car.bands[2].brackets[1].rate + MILEAGE.vehicles.car.bands[2].brackets[1].fixed).toLocaleString("fr-FR", { style: "currency", currency: "EUR" })}.
              </p>
            </div>
          </section>

          <section aria-labelledby="tables">
            <h2 id="tables" className="text-[clamp(1.5rem,1.2rem+1.2vw,2rem)] font-semibold tracking-[-0.03em] text-fg">Le {MILEAGE.publishedLabel} complet</h2>
            <p className="mt-3 text-[15px] text-muted">Le barème n’a pas été revalorisé depuis 2023 : il est identique à celui des revenus 2024.</p>
            <p className="mt-3 text-[15px] text-muted">
              <em>d</em> = distance parcourue à titre professionnel en kilomètres. Source :{" "}
              {MILEAGE.sources.map((src, i) => (<span key={src.url}>{i > 0 && " et "}<a className="font-medium text-brand underline-offset-2 hover:underline" href={src.url} target="_blank" rel="noopener">{src.label}</a></span>))}, vérifié le {new Date(MILEAGE.checkedOn).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" })}.
            </p>
            <div className="mt-6 space-y-8">
              {KIND_ORDER.map((k) => {
                const v = MILEAGE.vehicles[k];
                const heads = v.bands[0].brackets;
                return (
                  <div key={k} className="overflow-x-auto rounded-2xl bg-surface ring-1 ring-border" role="region" aria-label={v.label} tabIndex={0}>
                    <table className="w-full min-w-[560px] border-collapse text-[14px]">
                      <caption className="px-5 pt-4 text-left text-[16px] font-semibold text-fg">{v.label}</caption>
                      <thead>
                        <tr className="border-b border-border text-[12.5px] text-muted">
                          <th scope="col" className="px-5 py-3 text-left font-medium">Puissance</th>
                          {heads.map((h, i) => <th key={i} scope="col" className="px-4 py-3 text-left font-medium">{rangeLabel(i, h.upTo, heads[i - 1]?.upTo ?? null)}</th>)}
                        </tr>
                      </thead>
                      <tbody>
                        {v.bands.map((b) => (
                          <tr key={b.id} className="border-t border-border">
                            <th scope="row" className="px-5 py-3 text-left font-medium text-fg">{b.label}</th>
                            {b.brackets.map((br, i) => <td key={i} className="tabular px-4 py-3 text-fg">{bracketFormula(br)}</td>)}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                );
              })}
            </div>
          </section>

          <section aria-labelledby="faq-km">
            <h2 id="faq-km" className="text-[clamp(1.5rem,1.2rem+1.2vw,2rem)] font-semibold tracking-[-0.03em] text-fg">Questions fréquentes</h2>
            <div className="mt-6 divide-y divide-border rounded-2xl bg-surface ring-1 ring-border">
              {FAQ.map((f) => (
                <details key={f.q} className="group px-5">
                  <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-4 text-[16px] font-semibold text-fg">
                    {f.q}
                    <span aria-hidden className="text-muted transition group-open:rotate-45">+</span>
                  </summary>
                  <p className="pb-5 text-[15.5px] leading-relaxed text-muted">{f.a}</p>
                </details>
              ))}
            </div>
          </section>

          <p className="rounded-2xl bg-surface p-5 text-[13.5px] leading-relaxed text-muted ring-1 ring-border">
            Ce simulateur donne un résultat indicatif à partir du barème publié par l’administration fiscale. Il ne remplace pas un conseil fiscal ; en cas de doute, rapprochez-vous de votre expert-comptable ou de votre centre des impôts.
          </p>
        </Container>
      </div>
      <FinalCta t={ctx.t.finalCta} />
    </MarketingShell>
  );
}
