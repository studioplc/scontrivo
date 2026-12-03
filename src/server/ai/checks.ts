import { dec, CURRENCY_CODES } from "@/lib/money";
import type { Extraction } from "./schema";

/** Decimal comma for amounts shown in French messages. */
const fr = (s: string) => s.replace(".", ",");

export type CheckResult = { id: string; ok: boolean; message: string; severity: "info" | "warning" | "error" };

/**
 * Deterministic validation of an AI extraction. Confidence scores from the model are only estimates;
 * these checks are what actually decides whether a human must review.
 */
export function runChecks(x: Extraction, opts: { reviewThreshold: number; today?: Date }): { checks: CheckResult[]; reviewRequired: boolean } {
  const checks: CheckResult[] = [];
  const t = x.transaction;
  const today = opts.today ?? new Date();

  if (!x.is_expense_document) checks.push({ id: "not_expense", ok: false, message: "Ce document ne ressemble pas à un justificatif de dépense", severity: "error" });
  checks.push(t.total ? { id: "total", ok: true, message: "Total trouvé", severity: "info" } : { id: "total", ok: false, message: "Aucun montant total trouvé", severity: "error" });

  if (!t.currency) checks.push({ id: "currency", ok: false, message: "Devise non identifiée", severity: "error" });
  else if (!CURRENCY_CODES.has(t.currency) && !/^[A-Z]{3}$/.test(t.currency)) checks.push({ id: "currency", ok: false, message: `Devise inconnue : ${t.currency}`, severity: "error" });
  else if (x.confidence.currency < 0.7) checks.push({ id: "currency", ok: false, message: `Devise ${t.currency} incertaine`, severity: "warning" });

  if (!t.date) checks.push({ id: "date", ok: false, message: "Date de transaction introuvable", severity: "error" });
  else {
    const d = new Date(`${t.date}T00:00:00Z`);
    if (isNaN(d.getTime())) checks.push({ id: "date", ok: false, message: `Date invalide : ${t.date}`, severity: "error" });
    else if (d.getTime() > today.getTime() + 2 * 86400_000) checks.push({ id: "date", ok: false, message: "La date est dans le futur", severity: "warning" });
    else if (d.getFullYear() < today.getFullYear() - 7) checks.push({ id: "date", ok: false, message: "La date remonte à plus de 7 ans", severity: "warning" });
  }

  // Arithmetic: subtotal + tax + service + tip − discount ≈ total
  if (t.total && t.subtotal) {
    const computed = dec(t.subtotal).plus(dec(t.tax_total)).plus(dec(t.service_charge)).plus(dec(t.tip)).minus(dec(t.discount).abs());
    const diff = computed.minus(dec(t.total)).abs();
    const tolerance = dec(t.total).abs().mul(0.005).plus(0.02);
    checks.push(
      diff.lte(tolerance)
        ? { id: "arithmetic", ok: true, message: "Les montants concordent", severity: "info" }
        : { id: "arithmetic", ok: false, message: `Les montants ne concordent pas (calculé ${fr(computed.toFixed(2))} contre un total de ${fr(t.total)})`, severity: "warning" },
    );
  }
  // Line items sum
  const lineSum = x.line_items.reduce((s, li) => (li.amount ? s.plus(dec(li.amount)) : s), dec(0));
  if (x.line_items.length > 1 && t.subtotal && lineSum.gt(0) && lineSum.minus(dec(t.subtotal)).abs().gt(dec(t.subtotal).abs().mul(0.02).plus(0.05))) {
    checks.push({ id: "line_items", ok: false, message: `Le total des lignes (${fr(lineSum.toFixed(2))}) diffère du sous-total (${fr(t.subtotal)})`, severity: "warning" });
  }
  if (t.card_last_four && !/^\d{4}$/.test(t.card_last_four)) checks.push({ id: "card", ok: false, message: "Chiffres de carte ignorés (pas exactement 4 chiffres)", severity: "warning" });
  if (t.currency === "HKD" && t.tax_total && dec(t.tax_total).gt(0)) checks.push({ id: "hk_tax", ok: false, message: "Taxe sur un reçu en HKD — Hong Kong n'applique pas de TVA ; veuillez vérifier", severity: "warning" });
  if (x.document_type === "order_confirmation") checks.push({ id: "order_confirmation", ok: false, message: "Confirmation de commande — il ne s'agit peut-être pas d'une facture définitive", severity: "warning" });
  if (x.confidence.overall < opts.reviewThreshold) checks.push({ id: "confidence", ok: false, message: `Confiance faible (${Math.round(x.confidence.overall * 100)} %)`, severity: "warning" });
  if (x.warnings.some((w) => /instruction/i.test(w))) checks.push({ id: "injection", ok: false, message: "Le document contient un texte ressemblant à des instructions (ignoré)", severity: "warning" });

  const reviewRequired = x.review_required || checks.some((c) => !c.ok);
  return { checks, reviewRequired };
}
