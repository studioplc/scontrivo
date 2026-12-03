/** French display labels for machine values used in the expense screens (values themselves stay English). */
export const PAYMENT_LABELS: Record<string, string> = {
  credit_card: "Carte de crédit",
  debit_card: "Carte de débit",
  company_card: "Carte d'entreprise",
  cash: "Espèces",
  bank_transfer: "Virement bancaire",
  octopus: "Octopus",
  alipay: "Alipay",
  wechat_pay: "WeChat Pay",
  apple_pay: "Apple Pay",
  google_pay: "Google Pay",
  paypal: "PayPal",
  other: "Autre",
};
export const paymentLabel = (v: string | null | undefined) => (v ? PAYMENT_LABELS[v] ?? v.replace(/_/g, " ") : "—");

export const ANALYSIS_LABELS: Record<string, string> = {
  RECEIVED: "Reçue",
  PROCESSING: "En cours d'analyse",
  NEEDS_REVIEW: "À vérifier",
  READY: "Prête",
  VALIDATED: "Validée",
  DUPLICATE_SUSPECTED: "Doublon suspecté",
  ERROR: "Erreur",
};

export const REIMBURSEMENT_LABELS: Record<string, string> = {
  PENDING: "En attente",
  IN_REPORT: "Dans une note de frais",
  APPROVED: "Approuvée",
  PARTIALLY_PAID: "Partiellement payée",
  PAID: "Payée",
  REJECTED: "Refusée",
  NOT_REIMBURSABLE: "Non remboursable",
};

export const CONVERSION_MODE_LABELS: Record<string, string> = {
  AUTO_HISTORICAL: "Taux historique automatique",
  MANUAL_RATE: "Taux manuel",
  BANK_DEBIT: "Montant débité",
  SAME_CURRENCY: "Même devise",
};

export const FX_SOURCE_LABELS: Record<string, string> = {
  identity: "Même devise",
  manual: "Taux manuel",
  "bank debit": "Montant débité",
};

export const DOCUMENT_SOURCE_LABELS: Record<string, string> = {
  CAMERA: "photo",
  GALLERY: "galerie",
  UPLOAD: "import",
  GMAIL: "Gmail",
  EMAIL_FORWARD: "transfert d'e-mail",
  GOOGLE_DRIVE: "Google Drive",
  DEMO: "démo",
};

export const REVISION_FIELD_LABELS: Record<string, string> = {
  created: "Création",
  merchantName: "Fournisseur",
  description: "Description",
  transactionDate: "Date",
  invoiceNumber: "N° de facture",
  currency: "Devise",
  total: "Total",
  subtotal: "Sous-total",
  taxTotal: "Taxe",
  serviceCharge: "Frais de service",
  tip: "Pourboire",
  categoryId: "Catégorie",
  subcategoryId: "Sous-catégorie",
  projectId: "Projet",
  costCenterId: "Centre de coût",
  accountCode: "Compte comptable",
  paymentType: "Moyen de paiement",
  isPersonal: "Dépense personnelle",
  isCompanyPaid: "Payée par l'entreprise",
  notes: "Notes",
  bankFees: "Frais bancaires",
  bankDebitAmount: "Montant débité",
  manualRate: "Taux manuel",
  status: "Statut",
  baseAmount: "Montant en devise de référence",
  fxRate: "Taux de change",
};
