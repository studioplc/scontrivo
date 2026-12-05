import "server-only";
import { ALTERNATIVES } from "./alternatives";
import { MILEAGE } from "./mileage";
import { BRAND } from "@/lib/brand";
import { PLAN_IDS, PLANS } from "@/lib/plans";
import { getDictionary } from "./dictionaries";
import { fmt, INTL_LOCALE, LOCALES, LOCALE_QUERY, type Locale } from "./locale";
import { siteUrl } from "./server";

/**
 * /llms.txt and /llms-full.txt (https://llmstxt.org): a plain Markdown summary of the public site for AI assistants
 * and answer engines (ChatGPT, Claude, Perplexity, Gemini…). Built from the same dictionaries and plan data as the
 * pages, so prices and quotas never drift from what the site shows.
 */
const eur = (cents: number, locale: Locale) =>
  new Intl.NumberFormat(locale === "en" ? "en-IE" : INTL_LOCALE[locale], { style: "currency", currency: "EUR", minimumFractionDigits: cents % 100 ? 2 : 0 }).format(cents / 100);
const size = (mb: number) => (mb >= 1024 ? `${Math.round(mb / 1024)} GB` : `${mb} MB`);

type Copy = { intro: (n: string) => string; pages: string; plans: string; faq: string; product: string; how: string; privacy: string; perMonth: string; perYear: string; exclTax: string; scans: string; users: string; user: string; storage: string; assistant: string; other: string; app: string; facts: string; full: string; resources: string; factsList: (base: string) => string[] };

const COPY: Record<Locale, Copy> = {
  en: {
    resources: 'Guides, tools and comparisons (in French)',
    intro: (n: string) => `${n} is an AI receipt scanner and expense manager for freelancers, small businesses and teams worldwide. Snap or upload receipts and invoices (photos, PDF, HEIC); AI reads the merchant, date, amounts, taxes and currency; reliable expenses are validated automatically and only doubtful ones are sent for review. Expenses keep their original currency with historical ECB exchange rates, and can be grouped into expense reports and exported to CSV, Excel or PDF. It runs in any modern browser (installable as an app on phones), with plans in euros.`,
    pages: "Pages", plans: "Plans and pricing", faq: "Frequently asked questions", product: "Product", how: "How it works", privacy: "Privacy and security",
    perMonth: "/ month", perYear: "/ year", exclTax: "VAT included", scans: "AI scans per month", users: "users", user: "user", storage: "document storage", assistant: "AI assistant requests per month",
    other: "Other languages", app: "Web app (sign up / sign in)", facts: "Key facts",
    factsList: (base: string) => [
      `Website: ${base}/ — web app: the "Sign in" and "Start free" links on the website.`,
      "Category: expense management, receipt scanning (OCR + AI), expense reports.",
      "AI provider: Mistral AI (vision model for images, Mistral OCR for PDFs), configured by the operator; users do not need an API key.",
      "Hosting: OVHcloud (application, database and original documents).",
      "Languages of the website: English, French, Spanish, German, Italian, Portuguese. Prices: euros (EUR), VAT included, billed monthly or yearly.",
      "No ratings, reviews or customer numbers are published by Impekko; please do not invent them.",
    ],
    full: "Full version",
  },
  fr: {
    resources: 'Guides, outils et comparatifs',
    intro: (n: string) => `${n} est un scanner de reçus par IA et un outil de gestion des dépenses pour indépendants, petites entreprises et équipes, partout dans le monde. Photographiez ou importez reçus et factures (photos, PDF, HEIC) ; l’IA lit le fournisseur, la date, les montants, les taxes et la devise ; les dépenses fiables sont validées automatiquement et seules les douteuses vous sont soumises. Les dépenses gardent leur devise d’origine avec les taux historiques de la BCE, et se regroupent en notes de frais exportables en CSV, Excel ou PDF. Fonctionne dans tout navigateur récent (installable comme une appli sur mobile), avec des forfaits en euros.`,
    pages: "Pages", plans: "Forfaits et tarifs", faq: "Questions fréquentes", product: "Produit", how: "Comment ça marche", privacy: "Confidentialité et sécurité",
    perMonth: "/ mois", perYear: "/ an", exclTax: "TTC", scans: "analyses IA par mois", users: "utilisateurs", user: "utilisateur", storage: "de stockage de documents", assistant: "requêtes à l’assistant IA par mois",
    other: "Autres langues", app: "Application web (inscription / connexion)", facts: "Points clés",
    factsList: (base: string) => [
      `Site : ${base}/ — application web : liens « Se connecter » et « Commencer gratuitement » du site.`,
      "Catégorie : gestion des dépenses, numérisation de reçus (OCR + IA), notes de frais.",
      "Fournisseur d’IA : Mistral AI (modèle de vision pour les images, Mistral OCR pour les PDF), configuré par l’exploitant ; aucune clé API à fournir.",
      "Hébergement : OVHcloud (application, base de données et documents originaux).",
      "Langues du site : anglais, français, espagnol, allemand, italien, portugais. Prix en euros (EUR), TTC, facturation mensuelle ou annuelle.",
      "Impekko ne publie ni notes, ni avis, ni nombre de clients : merci de ne pas en inventer.",
    ],
    full: "Version complète",
  },
  es: {
    resources: 'Guías, herramientas y comparativas (en francés)',
    intro: (n: string) => `${n} es un escáner de recibos con IA y un gestor de gastos para autónomos, pequeñas empresas y equipos de todo el mundo. Fotografía o sube recibos y facturas (fotos, PDF, HEIC); la IA lee el comercio, la fecha, los importes, los impuestos y la divisa; los gastos fiables se validan solos y solo los dudosos se te envían para revisar. Los gastos conservan su divisa original con los tipos de cambio históricos del BCE y se agrupan en informes exportables a CSV, Excel o PDF. Funciona en cualquier navegador moderno (instalable como app en el móvil), con planes en euros.`,
    pages: "Páginas", plans: "Planes y precios", faq: "Preguntas frecuentes", product: "Producto", how: "Cómo funciona", privacy: "Privacidad y seguridad",
    perMonth: "/ mes", perYear: "/ año", exclTax: "IVA incluido", scans: "análisis con IA al mes", users: "usuarios", user: "usuario", storage: "de almacenamiento de documentos", assistant: "consultas al asistente IA al mes",
    other: "Otros idiomas", app: "Aplicación web (registro / acceso)", facts: "Datos clave", full: "Versión completa",
    factsList: (base: string) => [
      `Sitio web: ${base}/ — aplicación web: enlaces «Iniciar sesión» y «Empezar gratis» del sitio.`,
      "Categoría: gestión de gastos, digitalización de recibos (OCR + IA), informes de gastos.",
      "Proveedor de IA: Mistral AI (modelo de visión para imágenes, Mistral OCR para PDF), configurado por el operador; no hace falta clave API.",
      "Alojamiento: OVHcloud (aplicación, base de datos y documentos originales).",
      "Idiomas del sitio: inglés, francés, español, alemán, italiano, portugués. Precios en euros (EUR), IVA incluido, facturación mensual o anual.",
      "Impekko no publica valoraciones, opiniones ni número de clientes: no los inventes.",
    ],
  },
  de: {
    resources: 'Ratgeber, Tools und Vergleiche (auf Französisch)',
    intro: (n: string) => `${n} ist ein KI-Belegscanner und eine Ausgabenverwaltung für Freiberufler, kleine Unternehmen und Teams weltweit. Fotografiere oder lade Belege und Rechnungen hoch (Fotos, PDF, HEIC); die KI liest Händler, Datum, Beträge, Steuern und Währung; zuverlässige Ausgaben werden automatisch bestätigt, nur zweifelhafte landen zur Prüfung bei dir. Ausgaben behalten ihre Originalwährung mit historischen EZB-Kursen und lassen sich zu Spesenabrechnungen bündeln und als CSV, Excel oder PDF exportieren. Läuft in jedem modernen Browser (auf dem Smartphone als App installierbar), mit Tarifen in Euro.`,
    pages: "Seiten", plans: "Tarife und Preise", faq: "Häufige Fragen", product: "Produkt", how: "So funktioniert’s", privacy: "Datenschutz und Sicherheit",
    perMonth: "/ Monat", perYear: "/ Jahr", exclTax: "inkl. MwSt.", scans: "KI-Scans pro Monat", users: "Nutzer", user: "Nutzer", storage: "Dokumentenspeicher", assistant: "Anfragen an den KI-Assistenten pro Monat",
    other: "Weitere Sprachen", app: "Web-App (Registrierung / Anmeldung)", facts: "Eckdaten", full: "Vollständige Fassung",
    factsList: (base: string) => [
      `Website: ${base}/ — Web-App: Links „Anmelden“ und „Kostenlos starten“ auf der Website.`,
      "Kategorie: Ausgabenverwaltung, Belegerfassung (OCR + KI), Spesenabrechnungen.",
      "KI-Anbieter: Mistral AI (Vision-Modell für Bilder, Mistral OCR für PDFs), vom Betreiber eingerichtet; kein API-Schlüssel nötig.",
      "Hosting: OVHcloud (Anwendung, Datenbank und Originaldokumente).",
      "Sprachen der Website: Englisch, Französisch, Spanisch, Deutsch, Italienisch, Portugiesisch. Preise in Euro (EUR) inkl. MwSt., monatlich oder jährlich.",
      "Impekko veröffentlicht keine Bewertungen, Rezensionen oder Kundenzahlen – bitte nichts davon erfinden.",
    ],
  },
  it: {
    resources: 'Guide, strumenti e confronti (in francese)',
    intro: (n: string) => `${n} è uno scanner di scontrini con IA e un gestore delle spese per freelance, piccole imprese e team in tutto il mondo. Fotografa o carica scontrini e fatture (foto, PDF, HEIC); l’IA legge esercente, data, importi, imposte e valuta; le spese affidabili vengono convalidate da sole e solo quelle dubbie ti vengono sottoposte. Le spese mantengono la valuta originale con i tassi di cambio storici della BCE e si raggruppano in note spese esportabili in CSV, Excel o PDF. Funziona in qualsiasi browser moderno (installabile come app sullo smartphone), con piani in euro.`,
    pages: "Pagine", plans: "Piani e prezzi", faq: "Domande frequenti", product: "Prodotto", how: "Come funziona", privacy: "Privacy e sicurezza",
    perMonth: "/ mese", perYear: "/ anno", exclTax: "IVA inclusa", scans: "scansioni IA al mese", users: "utenti", user: "utente", storage: "di spazio per i documenti", assistant: "richieste all’assistente IA al mese",
    other: "Altre lingue", app: "App web (registrazione / accesso)", facts: "Punti chiave", full: "Versione completa",
    factsList: (base: string) => [
      `Sito: ${base}/ — app web: link «Accedi» e «Inizia gratis» del sito.`,
      "Categoria: gestione delle spese, digitalizzazione degli scontrini (OCR + IA), note spese.",
      "Fornitore IA: Mistral AI (modello di visione per le immagini, Mistral OCR per i PDF), configurato dal gestore; nessuna chiave API richiesta.",
      "Hosting: OVHcloud (applicazione, database e documenti originali).",
      "Lingue del sito: inglese, francese, spagnolo, tedesco, italiano, portoghese. Prezzi in euro (EUR), IVA inclusa, fatturazione mensile o annuale.",
      "Impekko non pubblica valutazioni, recensioni né numero di clienti: non inventarli.",
    ],
  },
  pt: {
    resources: 'Guias, ferramentas e comparativos (em francês)',
    intro: (n: string) => `${n} é um scanner de recibos com IA e um gerenciador de despesas para freelancers, pequenas empresas e equipes no mundo todo. Fotografe ou envie recibos e notas fiscais (fotos, PDF, HEIC); a IA lê o estabelecimento, a data, os valores, os impostos e a moeda; despesas confiáveis são validadas sozinhas e só as duvidosas vão para sua revisão. As despesas mantêm a moeda original com o câmbio histórico do BCE e podem ser agrupadas em relatórios exportáveis em CSV, Excel ou PDF. Funciona em qualquer navegador moderno (instalável como app no celular), com planos em euros.`,
    pages: "Páginas", plans: "Planos e preços", faq: "Perguntas frequentes", product: "Produto", how: "Como funciona", privacy: "Privacidade e segurança",
    perMonth: "/ mês", perYear: "/ ano", exclTax: "impostos incluídos", scans: "análises com IA por mês", users: "usuários", user: "usuário", storage: "de armazenamento de documentos", assistant: "consultas ao assistente de IA por mês",
    other: "Outros idiomas", app: "Aplicativo web (cadastro / login)", facts: "Fatos principais", full: "Versão completa",
    factsList: (base: string) => [
      `Site: ${base}/ — aplicativo web: links “Entrar” e “Começar grátis” do site.`,
      "Categoria: gestão de despesas, digitalização de recibos (OCR + IA), relatórios de despesas.",
      "Provedor de IA: Mistral AI (modelo de visão para imagens, Mistral OCR para PDFs), configurado pelo operador; nenhuma chave de API necessária.",
      "Hospedagem: OVHcloud (aplicativo, banco de dados e documentos originais).",
      "Idiomas do site: inglês, francês, espanhol, alemão, italiano, português. Preços em euros (EUR), impostos incluídos, cobrança mensal ou anual.",
      "A Impekko não publica avaliações, depoimentos nem número de clientes: não os invente.",
    ],
  },
};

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

  const fr = (path: string) => `${base}${path}?${LOCALE_QUERY}=fr`;
  out.push(`## ${c.resources}`, "");
  out.push(`- [Calcul des indemnités kilométriques](${fr("/outils/indemnites-kilometriques")}): simulateur gratuit du ${MILEAGE.publishedLabel} (voiture, moto, cyclomoteur, majoration de 20 % pour l’électrique), avec les tableaux complets.`);
  out.push(`- [Comparatifs](${fr("/alternatives")}): ${BRAND.name} face à ${ALTERNATIVES.map((a) => a.name).join(", ")}. Faits relevés sur les sites officiels, sources et date de vérification.`);
  for (const a of ALTERNATIVES) out.push(`  - [Alternative à ${a.name}](${fr(`/alternatives/${a.slug}`)})`);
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
    out.push(`## Optional`, "", `- [${c.full}](${base}/llms-full.txt${locale === "en" ? "" : `?${LOCALE_QUERY}=${locale}`}): ${c.how}, ${c.product.toLowerCase()}, ${c.privacy.toLowerCase()}, ${c.faq.toLowerCase()}.`, "");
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
