import { BRAND } from "@/lib/brand";
import { PLAN_IDS, PLANS } from "@/lib/plans";
import { fmt, HTML_LANG, LOCALES } from "@/marketing/locale";
import type { MarketingContext } from "@/marketing/server";

/** What the product does, for search engines and AI assistants (kept factual: no ratings, reviews or claims). */
const FEATURES: Record<MarketingContext["locale"], string[]> = {
  en: [
    "AI receipt and invoice scanning (photos and PDFs)",
    "Automatic extraction of merchant, date, amounts and taxes",
    "Multi-currency expenses with historical ECB exchange rates",
    "Mobile capture from the browser, installable as an app",
    "Expense reports and CSV, Excel and PDF exports",
    "Duplicate detection and review of uncertain fields",
    "Copy of receipts to Google Drive",
    "Team workspaces with roles and permissions",
  ],
  fr: [
    "Lecture des reçus et factures par IA (photos et PDF)",
    "Extraction automatique du fournisseur, de la date, des montants et des taxes",
    "Dépenses multi-devises avec taux historiques de la BCE",
    "Capture mobile depuis le navigateur, installable comme une appli",
    "Notes de frais et exports CSV, Excel et PDF",
    "Détection des doublons et vérification des champs incertains",
    "Copie des justificatifs vers Google Drive",
    "Espaces d’équipe avec rôles et autorisations",
  ],
  es: [
    "Lectura de recibos y facturas con IA (fotos y PDF)",
    "Extracción automática del comercio, la fecha, los importes y los impuestos",
    "Gastos en varias divisas con tipos de cambio históricos del BCE",
    "Captura desde el navegador del móvil, instalable como app",
    "Informes de gastos y exportación a CSV, Excel y PDF",
    "Detección de duplicados y revisión de los campos dudosos",
    "Copia de los justificantes en Google Drive",
    "Espacios de equipo con roles y permisos",
  ],
  de: [
    "KI-Erfassung von Belegen und Rechnungen (Fotos und PDFs)",
    "Automatische Erkennung von Händler, Datum, Beträgen und Steuern",
    "Ausgaben in mehreren Währungen mit historischen EZB-Kursen",
    "Mobile Erfassung im Browser, als App installierbar",
    "Spesenabrechnungen und Export als CSV, Excel und PDF",
    "Dublettenerkennung und Prüfung unsicherer Felder",
    "Kopie der Belege in Google Drive",
    "Team-Arbeitsbereiche mit Rollen und Berechtigungen",
  ],
  it: [
    "Lettura di scontrini e fatture con l’IA (foto e PDF)",
    "Estrazione automatica di esercente, data, importi e imposte",
    "Spese in più valute con tassi di cambio storici della BCE",
    "Acquisizione dal browser dello smartphone, installabile come app",
    "Note spese ed esportazione in CSV, Excel e PDF",
    "Rilevamento dei duplicati e verifica dei campi incerti",
    "Copia dei giustificativi su Google Drive",
    "Spazi di team con ruoli e autorizzazioni",
  ],
  pt: [
    "Leitura de recibos e notas fiscais com IA (fotos e PDF)",
    "Extração automática de estabelecimento, data, valores e impostos",
    "Despesas em várias moedas com câmbio histórico do BCE",
    "Captura pelo navegador do celular, instalável como app",
    "Relatórios de despesas e exportação em CSV, Excel e PDF",
    "Detecção de duplicados e revisão dos campos incertos",
    "Cópia dos comprovantes no Google Drive",
    "Espaços de equipe com funções e permissões",
  ],
};

const json = (data: unknown) => JSON.stringify(data).replace(/</g, "\\u003c");

/**
 * Structured data (schema.org @graph): Organization, WebSite, SoftwareApplication with list prices in euros
 * and, on pages that show it, the FAQ. Read by search engines and by AI assistants that cite web pages.
 */
export function JsonLd({ ctx, url, base, name, faq = false }: { ctx: MarketingContext; url: string; base: string; name?: string; faq?: boolean }) {
  const lang = HTML_LANG[ctx.locale];
  const org = { "@type": "Organization", "@id": `${base}/#organization`, name: BRAND.name, url: `${base}/`, logo: { "@type": "ImageObject", url: `${base}/icons/icon-512.png`, width: 512, height: 512 } };
  const site = { "@type": "WebSite", "@id": `${base}/#website`, name: BRAND.name, url: `${base}/`, inLanguage: LOCALES.map((l) => HTML_LANG[l]), publisher: { "@id": org["@id"] } };
  const app = {
    "@type": "SoftwareApplication",
    "@id": `${base}/#software`,
    name: BRAND.name,
    url: `${base}/`,
    description: ctx.t.meta.description,
    applicationCategory: "BusinessApplication",
    applicationSubCategory: "Expense management",
    operatingSystem: "Web browser (desktop and mobile), installable PWA",
    inLanguage: lang,
    availableLanguage: LOCALES.map((l) => HTML_LANG[l]),
    image: `${base}/opengraph-image`,
    featureList: FEATURES[ctx.locale],
    publisher: { "@id": org["@id"] },
    offers: PLAN_IDS.flatMap((id) => {
      const name = ctx.t.pricing.plans[id].name;
      const offer = (cents: number, unit: "MON" | "ANN") => ({
        "@type": "Offer",
        name: `${BRAND.name} ${name}`,
        price: (cents / 100).toFixed(2),
        priceCurrency: "EUR",
        url: `${base}/pricing`,
        availability: "https://schema.org/InStock",
        priceSpecification: { "@type": "UnitPriceSpecification", price: (cents / 100).toFixed(2), priceCurrency: "EUR", billingDuration: 1, unitCode: unit },
      });
      return PLANS[id].price.month === 0 ? [offer(0, "MON")] : [offer(PLANS[id].price.month, "MON"), offer(PLANS[id].price.year, "ANN")];
    }),
  };
  const graph: object[] = [org, site, { "@type": "WebPage", "@id": `${url}#webpage`, url, name: name ?? ctx.t.meta.title, inLanguage: lang, isPartOf: { "@id": site["@id"] }, about: { "@id": app["@id"] } }, app];
  if (faq)
    graph.push({
      "@type": "FAQPage",
      "@id": `${url}#faq`,
      inLanguage: lang,
      mainEntity: ctx.t.faq.items.map((i) => ({ "@type": "Question", name: i.q, acceptedAnswer: { "@type": "Answer", text: fmt(i.a, { n: PLANS.free.scansPerMonth }) } })),
    });
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: json({ "@context": "https://schema.org", "@graph": graph }) }} />;
}

/** Extra structured data for a single page (FAQ, breadcrumb, web application…), escaped like JsonLd. */
export function PageJsonLd({ graph }: { graph: Record<string, unknown>[] }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: json({ "@context": "https://schema.org", "@graph": graph }) }} />;
}
