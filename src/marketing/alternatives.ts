/**
 * "Alternative à …" pages (French). Competitor facts come only from their official pages, checked on `checkedOn`;
 * each fact links its source. No ratings, no claims we cannot verify, and an honest "when X is the better choice".
 * Re-check every source before a campaign, and at least every quarter.
 */
export type Alternative = {
  slug: string;
  name: string;
  checkedOn: string;
  /** One sentence: who the competitor is for. */
  positioning: string;
  /** What their public pricing shows (verbatim facts, prices as displayed). */
  pricing: string;
  freePlan: string;
  strengths: string[];
  /** Why someone looking for an alternative might prefer Impekko (true statements about Impekko only). */
  whyImpekko: string[];
  /** When the competitor is the better choice: builds trust and keeps the page fair. */
  betterIf: string[];
  sources: { label: string; url: string }[];
  intent: string;
};

export const ALTERNATIVES: Alternative[] = [
  {
    slug: "expensya",
    name: "Expensya",
    checkedOn: "2026-12-05",
    intent: "Vous cherchez une solution de notes de frais plus simple et sans démo commerciale ?",
    positioning: "Logiciel de gestion des notes de frais pour les directions financières des entreprises de taille moyenne à grande, y compris les groupes internationaux. Expensya fait désormais partie de Medius.",
    pricing: "Pas de prix publics : l’accès passe par une demande de démo ou un contact commercial.",
    freePlan: "Non indiqué sur le site",
    strengths: ["Application mobile iOS et Android, utilisable hors connexion", "Cartes de paiement et budgets", "Politiques de dépenses et niveaux de validation", "Intégrations natives et archivage numérique certifié"],
    whyImpekko: [
      "Prix affichés et inscription immédiate : un plan gratuit, puis des offres mensuelles sans engagement.",
      "Pensé pour les indépendants, les TPE et les petites équipes : opérationnel en quelques minutes, sans projet de déploiement.",
      "Les reçus arrivent tout seuls : photo depuis le téléphone, même hors ligne, PDF importé ou facture transférée par e-mail.",
      "Les dépenses fiables sont validées automatiquement ; un e-mail récapitulatif signale seulement celles à vérifier.",
    ],
    betterIf: ["Vous équipez des centaines de collaborateurs dans plusieurs pays", "Vous avez besoin de cartes de paiement d’entreprise", "Vous exigez un archivage à valeur probante certifié et des intégrations ERP natives"],
    sources: [{ label: "expensya.com", url: "https://www.expensya.com/fr/" }, { label: "medius.com", url: "https://www.medius.com/fr/" }],
  },
  {
    slug: "n2f",
    name: "N2F",
    checkedOn: "2026-12-05",
    intent: "Vous comparez les applications de notes de frais pour indépendants et petites équipes ?",
    positioning: "Logiciel français de notes de frais, des indépendants (offre Business) aux petites équipes (Enterprise) et aux entreprises de taille intermédiaire (Advanced, sur devis).",
    pricing: "À partir de 5,10 € HT par mois en facturation annuelle (6,80 € HT en mensuel) pour l’offre Business ; Enterprise à 6,90 € HT par utilisateur et par mois en annuel (9,20 € HT en mensuel), de 2 à 5 utilisateurs ; Advanced sur devis.",
    freePlan: "Pas d’offre gratuite ; essai gratuit proposé",
    strengths: ["Scan de reçus illimité avec OCR", "Indemnités kilométriques avec module Google Maps", "Circuits de validation", "Exports comptables, ERP et paie, API et SSO (offre Advanced)"],
    whyImpekko: [
      "Un plan gratuit permanent pour démarrer, puis Pro à 4,99 € TTC par mois pour toute l’équipe (jusqu’à 3 utilisateurs).",
      "Lecture par IA des reçus et factures, avec contrôles automatiques : total, TVA, doublons, devise et taux du jour.",
      "Factures transférées par e-mail importées automatiquement, et copie possible de chaque justificatif dans Google Drive.",
      "Un e-mail récapitulatif par lot de justificatifs, avec un lien direct pour valider.",
    ],
    betterIf: ["Le calcul des indemnités kilométriques intégré à l’application est indispensable pour vous", "Vous avez besoin d’exports vers votre logiciel de paie ou d’une connexion SSO", "Vous voulez un archivage à valeur probante"],
    sources: [{ label: "n2f.com/fr/tarifs", url: "https://www.n2f.com/fr/tarifs/" }],
  },
  {
    slug: "spendesk",
    name: "Spendesk",
    checkedOn: "2026-12-05",
    intent: "Vous voulez gérer vos justificatifs et dépenses sans souscrire à une plateforme de paiement complète ?",
    positioning: "Plateforme de gestion des dépenses pour les équipes financières : cartes de paiement, factures fournisseurs et remboursements de notes de frais.",
    pricing: "Sur devis : un abonnement mensuel à la plateforme, plus des frais variables selon le volume de transactions. Pas de frais par utilisateur.",
    freePlan: "Non indiqué sur le site",
    strengths: ["Cartes physiques et virtuelles (à usage unique ou récurrentes)", "Budgets en temps réel", "Intégrations Xero, QuickBooks, Datev et API ouverte", "Modules achats et factures fournisseurs"],
    whyImpekko: [
      "Pas de plateforme bancaire à adopter : vous gardez vos moyens de paiement et impekko s’occupe des justificatifs.",
      "Prix publics et plan gratuit, sans rendez-vous commercial.",
      "Photo, PDF ou e-mail : chaque reçu est lu, contrôlé, converti dans votre devise et classé.",
      "Notes de frais et exports CSV, Excel et PDF prêts pour votre comptable.",
    ],
    betterIf: ["Vous voulez distribuer des cartes de paiement à vos équipes", "Vous gérez aussi les achats et les factures fournisseurs dans le même outil", "Votre direction financière pilote des budgets en temps réel sur plusieurs entités"],
    sources: [{ label: "spendesk.com/fr/pricing", url: "https://www.spendesk.com/fr/pricing/" }],
  },
  {
    slug: "dext",
    name: "Dext",
    checkedOn: "2026-12-05",
    intent: "Vous cherchez un outil plus léger pour les reçus et notes de frais de votre petite entreprise ?",
    positioning: "Outil de collecte et d’extraction des données des factures et reçus pour les TPE et PME (dirigeants, comptables internes), avec une offre dédiée aux cabinets d’expertise comptable.",
    pricing: "Offre Business à 25 € HT par mois en abonnement annuel, pour 250 documents par mois et de 1 à 5 utilisateurs.",
    freePlan: "Oui : offre gratuite centrée sur la facture électronique (1 utilisateur, 5 factures électroniques émises par an, réception et stockage des documents)",
    strengths: ["Capture par application mobile, e-mail ou import de PDF", "Plus de 2 500 connecteurs fournisseurs", "Exports FEC, Quadra, Cegid et liens directs avec Pennylane, EBP, Sage, QuickBooks…", "Offre pour les cabinets comptables"],
    whyImpekko: [
      "Pro à 4,99 € TTC par mois avec 300 lectures IA, jusqu’à 3 utilisateurs ; Ultra à 9,99 € TTC pour 1 000 lectures et 10 utilisateurs.",
      "Un plan gratuit avec 20 lectures IA par mois, pour les reçus et les notes de frais.",
      "Conçu pour les dépenses du quotidien : tickets, restaurants, déplacements, dépenses en devises étrangères.",
      "Validation automatique des dépenses fiables et e-mail récapitulatif : vous ne vérifiez que l’exception.",
    ],
    betterIf: ["Votre expert-comptable travaille déjà avec Dext", "Vous avez besoin de connecteurs fournisseurs ou d’un lien direct avec votre logiciel comptable", "La facturation électronique fait partie de votre besoin"],
    sources: [{ label: "dext.com/fr/tarifs", url: "https://dext.com/fr/tarifs/entreprise-tpe-pme" }],
  },
  {
    slug: "shoeboxed",
    name: "Shoeboxed",
    checkedOn: "2026-12-05",
    intent: "Vous cherchez un équivalent de Shoeboxed en français, en euros et multi-devises ?",
    positioning: "Service américain de numérisation de reçus pour indépendants, petites entreprises et comptables, y compris par envoi postal des reçus papier.",
    pricing: "De 9 $ par mois (Starter, 50 scans numériques) à 179 $ par mois (Paper Plus) ; prix affichés en dollars américains.",
    freePlan: "Pas d’offre gratuite ; essai de 30 jours avec carte bancaire et garantie de remboursement",
    strengths: ["Envoi des reçus papier par courrier (Magic Envelope)", "Suivi kilométrique automatique", "Applications iOS et Android", "Synchronisation Gmail, QuickBooks Online et Xero (à partir de l’offre Pro)"],
    whyImpekko: [
      "Interface et support en français, prix en euros TTC, plan gratuit sans carte bancaire.",
      "Multi-devises : chaque dépense est convertie au taux BCE de sa date, la devise d’origine est conservée.",
      "Pro à 4,99 € TTC par mois pour 300 lectures IA, contre 9 $ pour 50 scans numériques chez Shoeboxed Starter.",
      "Justificatifs hébergés chez OVHcloud, originaux conservés sans modification.",
    ],
    betterIf: ["Vous voulez envoyer vos reçus papier par la poste pour qu’ils soient numérisés", "Vous avez besoin d’un suivi kilométrique automatique", "Vous travaillez en dollars avec QuickBooks Online ou Xero"],
    sources: [{ label: "shoeboxed.com/pricing", url: "https://www.shoeboxed.com/pricing" }],
  },
];

export const alternativeBySlug = (slug: string) => ALTERNATIVES.find((a) => a.slug === slug);
