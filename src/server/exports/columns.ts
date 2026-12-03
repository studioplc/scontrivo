/** Export column registry (spec §24). Shared by server builders and the client template editor. */
export const EXPORT_COLUMNS = [
  { key: "ref", label: "Référence" },
  { key: "date", label: "Date" },
  { key: "supplier", label: "Fournisseur" },
  { key: "invoiceNumber", label: "N° de facture" },
  { key: "description", label: "Description" },
  { key: "category", label: "Catégorie" },
  { key: "subcategory", label: "Sous-catégorie" },
  { key: "accountCode", label: "Compte comptable" },
  { key: "originalAmount", label: "Montant d’origine" },
  { key: "originalCurrency", label: "Devise d’origine" },
  { key: "fxRate", label: "Taux de change" },
  { key: "fxRateDate", label: "Date du taux de change" },
  { key: "baseAmount", label: "Montant {BASE}" },
  { key: "taxes", label: "Taxes" },
  { key: "paymentMethod", label: "Moyen de paiement" },
  { key: "project", label: "Projet" },
  { key: "costCenter", label: "Centre de coût" },
  { key: "employee", label: "Collaborateur" },
  { key: "reimbursementStatus", label: "Statut du remboursement" },
  { key: "status", label: "Statut" },
  { key: "personal", label: "Personnelle" },
  { key: "receiptFile", label: "Nom du fichier justificatif" },
] as const;
export type ExportColumnKey = (typeof EXPORT_COLUMNS)[number]["key"];

export const DEFAULT_COLUMNS: ExportColumnKey[] = [
  "date", "supplier", "invoiceNumber", "description", "category", "accountCode", "originalAmount", "originalCurrency",
  "fxRate", "baseAmount", "taxes", "paymentMethod", "project", "employee", "reimbursementStatus", "receiptFile",
];

export const EXPORT_FORMATS = ["csv", "xlsx", "json", "zip", "pdf"] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number];

export function columnLabel(key: ExportColumnKey, base: string) {
  return (EXPORT_COLUMNS.find((c) => c.key === key)?.label ?? key).replace("{BASE}", base);
}
