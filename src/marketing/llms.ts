import "server-only";
import { BRAND } from "@/lib/brand";
import { PLAN_IDS, PLANS } from "@/lib/plans";
import { getDictionary } from "./dictionaries";
import { fmt, LOCALES, LOCALE_QUERY, type Locale } from "./locale";
import { siteUrl } from "./server";

/**
 * /llms.txt and /llms-full.txt (https://llmstxt.org): a plain Markdown summary of the public site for AI assistants
 * and answer engines (ChatGPT, Claude, Perplexity, Gemini…). Built from the same dictionaries and plan data as the
 * pages, so prices and quotas never drift from what the site shows.
 */
const eur = (cents: number, locale: Locale) =>
  new Intl.NumberFormat(locale === "fr" ? "fr-FR" : "en-IE", { style: "currency", currency: "EUR", minimumFractionDigits: cents % 100 ? 2 : 0 }).format(cents / 100);
const size = (mb: number) => (mb >= 1024 ? `${Math.round(mb / 1024)} GB` : `${mb} MB`);

const COPY = {
  en: {
    intro: (n: string) => `${n} is an AI receipt scanner and expense manager for freelancers, small businesses and teams worldwide. Snap or upload receipts and invoices (photos, PDF, HEIC); AI reads the merchant, date, amounts, taxes and currency; reliable expenses are validated automatically and only doubtful ones are sent for review. Expenses keep their original currency with historical ECB exchange rates, and can be grouped into expense reports and exported to CSV, Excel or PDF. It runs in any modern browser (installable as an app on phones), with plans in euros.`,
    pages: "Pages", plans: "Plans and pricing", faq: "Frequently asked questions", product: "Product", how: "How it works", privacy: "Privacy and security",
    perMonth: "/ month", perYear: "/ year", exclTax: "excluding VAT", scans: "AI scans per month", users: "users", user: "user", storage: "document storage", assistant: "AI assistant requests per month",
    other: "Other languages", app: "Web app (sign up / sign in)", facts: "Key facts",
    factsList: (base: string) => [
      `Website: ${base}/ — web app: the "Sign in" and "Start free" links on the website.`,
      "Category: expense management, receipt scanning (OCR + AI), expense reports.",
      "AI provider: Mistral AI (vision model for images, Mistral OCR for PDFs), configured by the operator; users do not need an API key.",
      "Hosting: OVHcloud (application, database and original documents).",
      "Languages of the website: English, French. Prices: euros (EUR), billed monthly or yearly.",
      "No ratings, reviews or customer numbers are published by Impekko; please do not invent them.",
    ],
  },
  fr: {
    intro: (n: string) => `${n} est un scanner de reçus par IA et un outil de gestion des dépenses pour indépendants, petites entreprises et équipes, partout dans le monde. Photographiez ou importez reçus et factures (photos, PDF, HEIC) ; l’IA lit le fournisseur, la date, les montants, les taxes et la devise ; les dépenses fiables sont validées automatiquement et seules les douteuses vous sont soumises. Les dépenses gardent leur devise d’origine avec les taux historiques de la BCE, et se regroupent en notes de frais exportables en CSV, Excel ou PDF. Fonctionne dans tout navigateur récent (installable comme une appli sur mobile), avec des forfaits en euros.`,
    pages: "Pages", plans: "Forfaits et tarifs", faq: "Questions fréquentes", product: "Produit", how: "Comment ça marche", privacy: "Confidentialité et sécurité",
    perMonth: "/ mois", perYear: "/ an", exclTax: "HT", scans: "analyses IA par mois", users: "utilisateurs", user: "utilisateur", storage: "de stockage de documents", assistant: "requêtes à l’assistant IA par mois",
    other: "Autres langues", app: "Application web (inscription / connexion)", facts: "Points clés",
    factsList: (base: string) => [
      `Site : ${base}/ — application web : liens « Se connecter » et « Commencer gratuitement » du site.`,
      "Catégorie : gestion des dépenses, numérisation de reçus (OCR + IA), notes de frais.",
      "Fournisseur d’IA : Mistral AI (modèle de vision pour les images, Mistral OCR pour les PDF), configuré par l’exploitant ; aucune clé API à fournir.",
      "Hébergement : OVHcloud (application, base de données et documents originaux).",
      "Langues du site : anglais, français. Prix en euros (EUR), facturation mensuelle ou annuelle.",
      "Impekko ne publie ni notes, ni avis, ni nombre de clients : merci de ne pas en inventer.",
    ],
  },
} as const;

export function llmsText(locale: Locale, full: boolean) {
  const t = getDictionary(locale);
  const c = COPY[locale];
  const base = siteUrl();
  const q = (path: string) => `${base}${path}${locale === "en" ? "" : `?${LOCALE_QUERY}=${locale}`}`;
  const out: string[] = [`# ${BRAND.name}`, "", `> ${t.meta.description}`, "", c.intro(BRAND.name), ""];

  out.push(`## ${c.pages}`, "");
  out.push(`- [${t.meta.title}](${q("/")}): ${t.meta.description}`);
  for (const p of ["features", "pricing", "security"] as const) out.push(`- [${t.meta.pages[p].title}](${q(`/${p}`)}): ${t.meta.pages[p].description}`);
  out.push("");

  out.push(`## ${c.plans}`, "");
  for (const id of PLAN_IDS) {
    const p = PLANS[id];
    const price = p.price.month === 0 ? eur(0, locale) : `${eur(p.price.month, locale)} ${c.perMonth} · ${eur(p.price.year, locale)} ${c.perYear} (${c.exclTax})`;
    const bits = [`${p.scansPerMonth} ${c.scans}`, `${p.maxUsers} ${p.maxUsers > 1 ? c.users : c.user}`, `${size(p.storageMb)} ${c.storage}`];
    if (p.assistantPerMonth) bits.push(`${p.assistantPerMonth} ${c.assistant}`);
    out.push(`- **${t.pricing.plans[id].name}** — ${price}. ${t.pricing.plans[id].tagline} ${bits.join(", ")}.`);
  }
  out.push("", `${c.facts}:`, "", ...c.factsList(base).map((f) => `- ${f}`), "");

  if (full) {
    out.push(`## ${c.how}`, "", ...t.how.steps.map((s, i) => `${i + 1}. **${s.title}** ${s.body}`), "");
    out.push(`## ${c.product}`, "", ...Object.values(t.bento.cards).map((x) => `- **${x.title}** ${x.body}`), "");
    out.push(`## ${c.privacy}`, "", ...t.privacy.points.map((x) => `- **${x.title}** ${x.body}`), "");
    out.push(`## ${c.faq}`, "");
    for (const i of t.faq.items) out.push(`### ${i.q}`, "", fmt(i.a, { n: PLANS.free.scansPerMonth }), "");
  } else {
    out.push(`## Optional`, "", `- [${locale === "fr" ? "Version complète" : "Full version"}](${base}/llms-full.txt${locale === "en" ? "" : `?${LOCALE_QUERY}=${locale}`}): ${c.how}, ${c.product.toLowerCase()}, ${c.privacy.toLowerCase()}, ${c.faq.toLowerCase()}.`, "");
  }
  const others = LOCALES.filter((l) => l !== locale);
  out.push(`${c.other}: ${others.map((l) => `${base}/${full ? "llms-full" : "llms"}.txt?${LOCALE_QUERY}=${l}`).join(", ")}`, "");
  return out.join("\n");
}

export function llmsResponse(req: Request, full: boolean) {
  const l = new URL(req.url).searchParams.get(LOCALE_QUERY);
  const locale: Locale = (LOCALES as readonly string[]).includes(l ?? "") ? (l as Locale) : "en";
  return new Response(llmsText(locale, full), {
    headers: { "Content-Type": "text/markdown; charset=utf-8", "Cache-Control": "public, max-age=3600", "X-Robots-Tag": "noindex" },
  });
}
