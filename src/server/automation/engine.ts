/**
 * Validation engine — decides, for one analysed document, whether the expense can be validated without a human.
 *
 * Pure functions only (no database, no network): the pipeline gathers the facts, the engine decides, the
 * pipeline applies the decision. This keeps every decision reproducible and unit-testable.
 *
 * Principles
 * - The AI's self-reported confidence is one input among others, never the decision itself.
 * - A missing value is never counted as verified: it earns 0 points. Criteria that do not apply to the
 *   document (e.g. arithmetic on a ticket that only shows a total) are removed from the denominator.
 * - Essential controls are blocking: a high score can never bypass them.
 * - Explicit organisation rules (amount threshold, categories, suppliers, credit notes) always force a review.
 * - The score is an operational indicator, not a statistically proven probability of correctness.
 */
import { dec, CURRENCY_CODES } from "@/lib/money";

export const ENGINE_VERSION = "engine-v1";

export type ProcessingMode = "AUTOPILOT" | "SMART_REVIEW" | "MANUAL_REVIEW";
export type Decision = "AUTO_VALIDATED" | "REVIEW_REQUIRED" | "CORRECTION_REQUIRED" | "DUPLICATE_DETECTED";

/** blocking: essential control failed · significant: needs a human in every mode · minor: tolerated by Autopilot · info: never affects the decision */
export type Severity = "blocking" | "significant" | "minor" | "info";
export type IssueField = "document" | "merchant" | "date" | "currency" | "total" | "fx" | "category" | "duplicate" | "amount" | "quality";

export type Issue = {
  code: string;
  field: IssueField;
  severity: Severity;
  /** For blocking issues: whether a quick confirmation is enough ("review") or the data must be corrected / re-captured ("correction"). */
  resolution?: "review" | "correction";
  title: string;
  message: string;
  /** Quick answers offered in the targeted review UI (e.g. currencies, candidate totals). */
  options?: { label: string; value: string }[];
  duplicateExpenseId?: string;
  duplicateCandidateId?: string;
};

export type Facts = {
  isExpenseDocument: boolean;
  documentType: string | null;
  merchantName: string | null;
  merchantId: string | null;
  date: string | null; // YYYY-MM-DD
  currency: string | null;
  total: string | null;
  subtotal: string | null;
  taxTotal: string | null;
  serviceCharge: string | null;
  tip: string | null;
  discount: string | null;
  lineItemAmounts: string[];
  totalCandidates: string[];
  confidence: { overall: number; merchant: number; date: number; currency: number; total: number };
  aiWarnings: string[];
  illegibleFields: string[];
  multipleTransactions: boolean;
  quality: { kind: "image" | "pdf" | "other"; blurScore: number | null; lowResolution: boolean };
  /** Fields a human has confirmed or corrected — treated as certain. */
  confirmed: string[];
  /** Issue codes a human explicitly acknowledged ("this is correct"). */
  acknowledged: string[];
  category: { id: string | null; source: "rule" | "learned" | "merchant" | "ai" | "manual" | null };
  baseCurrency: string;
  fx: { needed: boolean; available: boolean; baseAmount: string | null; automatic: boolean };
  duplicates: { kind: "EXACT" | "PROBABLE" | "SIMILAR"; expenseId: string; candidateId?: string; reasons: string[] }[];
  merchantHistory: { count: number; medianBase: string | null; currencies: string[] } | null;
  today: Date;
};

export type EngineSettings = {
  mode: ProcessingMode;
  autoValidateScore: number; // default 95
  reviewScore: number; // default 75
  reviewAboveAmount: string | null; // base currency
  reviewCategoryIds: string[];
  reviewMerchantIds: string[];
  reviewCreditNotes: boolean;
  duplicateDetection: boolean;
};

export type ScoreLine = { criterion: string; label: string; weight: number; earned: number; applicable: boolean; note: string };
export type EngineResult = { decision: Decision; score: number; breakdown: ScoreLine[]; issues: Issue[]; reasons: string[] };

export const DEFAULT_ENGINE_SETTINGS: EngineSettings = {
  mode: "SMART_REVIEW", autoValidateScore: 95, reviewScore: 75, reviewAboveAmount: null, reviewCategoryIds: [], reviewMerchantIds: [], reviewCreditNotes: true, duplicateDetection: true,
};

const WEIGHTS = { total: 20, currency: 15, date: 15, merchant: 10, arithmetic: 15, quality: 10, documentType: 10, category: 5 } as const;
const ORDINARY_TYPES = new Set(["receipt", "invoice", "tax_invoice", "restaurant_bill", "hotel_folio", "flight_ticket", "train_ticket", "taxi_receipt", "subscription_invoice", "software_invoice"]);
const CREDIT_TYPES = new Set(["credit_note", "refund"]);
const AMOUNT_RE = /^-?\d+(\.\d+)?$/;
const fr = (s: string) => s.replace(".", ",");

function isValidDate(s: string | null): s is string {
  return !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(`${s}T00:00:00Z`));
}
const conf = (f: Facts, field: keyof Facts["confidence"]) => (f.confirmed.includes(fieldName(field)) ? 1 : Math.max(0, Math.min(1, f.confidence[field])));
function fieldName(k: keyof Facts["confidence"]) {
  return k === "merchant" ? "merchantName" : k === "date" ? "transactionDate" : k;
}

/** Arithmetic check: subtotal + tax + service + tip − discount ≈ total (only when a subtotal is printed). */
export function arithmetic(f: Facts): { applicable: boolean; ok: boolean; computed: string | null } {
  if (!f.total || !AMOUNT_RE.test(f.total)) return { applicable: false, ok: false, computed: null };
  if (f.subtotal && AMOUNT_RE.test(f.subtotal)) {
    const computed = dec(f.subtotal).plus(dec(f.taxTotal)).plus(dec(f.serviceCharge)).plus(dec(f.tip)).minus(dec(f.discount).abs());
    const tolerance = dec(f.total).abs().mul(0.005).plus(0.02);
    return { applicable: true, ok: computed.minus(dec(f.total)).abs().lte(tolerance), computed: computed.toFixed(2) };
  }
  const items = f.lineItemAmounts.filter((a) => AMOUNT_RE.test(a));
  if (items.length >= 2 && !f.taxTotal && !f.serviceCharge && !f.tip && !f.discount) {
    // Ticket with item lines and a bare total: the lines should add up to the total.
    const sum = items.reduce((s, a) => s.plus(dec(a)), dec(0));
    const tolerance = dec(f.total).abs().mul(0.01).plus(0.05);
    return { applicable: true, ok: sum.minus(dec(f.total)).abs().lte(tolerance), computed: sum.toFixed(2) };
  }
  return { applicable: false, ok: false, computed: null };
}

function qualityFactor(f: Facts): { factor: number; note: string } {
  const illegibleKey = f.illegibleFields.some((x) => ["total", "date", "currency", "merchant"].includes(x));
  if (f.quality.kind === "pdf") return illegibleKey ? { factor: 0.5, note: "PDF, champs partiellement illisibles" } : { factor: 1, note: "PDF" };
  if (f.quality.kind !== "image") return { factor: 0.5, note: "Format non analysé visuellement" };
  let factor = 1;
  const notes: string[] = [];
  const b = f.quality.blurScore;
  if (b != null) {
    if (b < 60) { factor = 0.3; notes.push("image floue"); }
    else if (b < 150) { factor = 0.3 + (0.7 * (b - 60)) / 90; notes.push("netteté moyenne"); }
  }
  if (f.quality.lowResolution) { factor *= 0.5; notes.push("faible résolution"); }
  if (illegibleKey) { factor *= 0.5; notes.push("champs difficiles à lire"); }
  return { factor, note: notes.length ? notes.join(", ") : "image nette" };
}

export function reliabilityScore(f: Facts): { score: number; breakdown: ScoreLine[] } {
  const lines: ScoreLine[] = [];
  const add = (criterion: keyof typeof WEIGHTS, label: string, applicable: boolean, ratio: number, note: string) =>
    lines.push({ criterion, label, weight: WEIGHTS[criterion], applicable, earned: applicable ? Math.round(WEIGHTS[criterion] * Math.max(0, Math.min(1, ratio)) * 10) / 10 : 0, note });

  const totalOk = !!f.total && AMOUNT_RE.test(f.total) && !dec(f.total).isZero();
  add("total", "Montant total", true, totalOk ? conf(f, "total") : 0, totalOk ? `${fr(f.total!)} lu` : "introuvable");
  const curOk = !!f.currency && CURRENCY_CODES.has(f.currency);
  add("currency", "Devise", true, curOk ? conf(f, "currency") : 0, curOk ? f.currency! : "non identifiée");
  const dateOk = isValidDate(f.date);
  add("date", "Date", true, dateOk ? conf(f, "date") : 0, dateOk ? f.date! : "introuvable");
  add("merchant", "Fournisseur", true, f.merchantName ? conf(f, "merchant") : 0, f.merchantName ?? "introuvable");
  const ar = arithmetic(f);
  add("arithmetic", "Cohérence des montants", ar.applicable, ar.ok || f.confirmed.includes("total") ? 1 : 0, ar.applicable ? (ar.ok ? "les montants concordent" : `calculé ${fr(ar.computed!)} ≠ ${fr(f.total!)}`) : "non applicable (pas de détail)");
  const q = qualityFactor(f);
  add("quality", "Qualité du document", true, q.factor, q.note);
  const typeRatio = !f.isExpenseDocument ? 0 : f.documentType && (ORDINARY_TYPES.has(f.documentType) || CREDIT_TYPES.has(f.documentType)) ? 1 : 0.5;
  add("documentType", "Type de document", true, typeRatio, f.isExpenseDocument ? f.documentType ?? "inconnu" : "pas une dépense");
  const catRatio = !f.category.id ? 0 : f.category.source === "ai" ? 0.8 : 1;
  add("category", "Catégorie", true, catRatio, f.category.id ? sourceLabel(f.category.source) : "non déterminée");

  const applicable = lines.filter((l) => l.applicable);
  const max = applicable.reduce((s, l) => s + l.weight, 0);
  const earned = applicable.reduce((s, l) => s + l.earned, 0);
  return { score: max ? Math.round((100 * earned) / max) : 0, breakdown: lines };
}

function sourceLabel(s: Facts["category"]["source"]) {
  return s === "rule" ? "règle de l'organisation" : s === "learned" ? "appris de vos corrections" : s === "merchant" ? "catégorie habituelle du fournisseur" : s === "manual" ? "choisie manuellement" : "suggestion de l'IA";
}

const CURRENCY_OPTIONS = ["EUR", "USD", "GBP", "CHF", "HKD", "JPY", "CNY"];

export function collectIssues(f: Facts, s: EngineSettings): Issue[] {
  const issues: Issue[] = [];
  const push = (i: Issue) => { if (!f.acknowledged.includes(i.code) || i.severity === "blocking") issues.push(i); };
  const confirmed = (k: string) => f.confirmed.includes(k);

  // ── Essential (blocking) controls ──
  if (!f.isExpenseDocument)
    push({ code: "not_expense", field: "document", severity: "blocking", resolution: "correction", title: "Ce document n'est pas une dépense", message: "Il ne ressemble pas à un justificatif d'achat (publicité, newsletter, document sans transaction…). Supprimez-le ou saisissez la dépense manuellement." });
  const totalOk = !!f.total && AMOUNT_RE.test(f.total) && !dec(f.total).isZero();
  if (!totalOk)
    push({ code: "total_missing", field: "total", severity: "blocking", resolution: "correction", title: "Montant total introuvable", message: "Le total n'a pas pu être lu. Saisissez-le ou reprenez la photo.", options: f.totalCandidates.filter((a) => AMOUNT_RE.test(a)).map((a) => ({ label: fr(a), value: a })) });
  if (!isValidDate(f.date))
    push({ code: "date_missing", field: "date", severity: "blocking", resolution: "correction", title: "Date introuvable", message: "La date de transaction n'a pas pu être lue. Indiquez-la." });
  if (!f.currency || !CURRENCY_CODES.has(f.currency))
    push({ code: "currency_missing", field: "currency", severity: "blocking", resolution: "review", title: "Devise à confirmer", message: f.total ? `Nous avons lu un total de ${fr(f.total)}, mais la devise n'a pas pu être identifiée.` : "La devise n'a pas pu être identifiée.", options: currencyOptions(f) });
  if (!f.merchantName)
    push({ code: "merchant_missing", field: "merchant", severity: "blocking", resolution: "review", title: "Fournisseur à indiquer", message: "Le nom du fournisseur n'a pas pu être lu." });
  if (f.fx.needed && !f.fx.available)
    push({ code: "fx_missing", field: "fx", severity: "blocking", resolution: "review", title: "Taux de change indisponible", message: `Aucun taux ${f.currency}/${f.baseCurrency} n'est disponible pour cette date. Saisissez le taux ou le montant débité.` });
  if (f.quality.kind === "image" && f.quality.blurScore != null && f.quality.blurScore < 30 && conf(f, "total") < 0.6)
    push({ code: "illegible", field: "quality", severity: "blocking", resolution: "correction", title: "Photo illisible", message: "L'image est trop floue pour une lecture fiable. Reprenez la photo." });
  if (f.multipleTransactions)
    push({ code: "multiple_transactions", field: "document", severity: "blocking", resolution: "correction", title: "Plusieurs transactions sur un même document", message: "Ce document semble contenir plusieurs achats. Photographiez chaque justificatif séparément ou scindez le PDF." });

  // ── Duplicates ──
  if (s.duplicateDetection) {
    const dup = f.duplicates.find((d) => d.kind !== "SIMILAR");
    if (dup)
      push({ code: "duplicate_probable", field: "duplicate", severity: "significant", title: "Doublon possible", message: `Ce justificatif ressemble à une dépense déjà enregistrée (${dup.reasons.slice(0, 3).join(", ").toLowerCase()}).`, duplicateExpenseId: dup.expenseId, duplicateCandidateId: dup.candidateId });
  }

  // ── Ambiguities (significant: a human must look, in every mode) ──
  if (f.currency && CURRENCY_CODES.has(f.currency) && !confirmed("currency") && f.confidence.currency < 0.7)
    push({ code: "currency_uncertain", field: "currency", severity: "significant", title: "Devise à confirmer", message: `Nous avons lu ${f.currency}, mais le document est ambigu (« $ » ou « ¥ » sans autre indice).`, options: currencyOptions(f) });
  const ar = arithmetic(f);
  const candidates = [...new Set([...(ar.applicable && !ar.ok && ar.computed ? [ar.computed] : []), ...f.totalCandidates])].filter((a) => AMOUNT_RE.test(a) && a !== f.total);
  if (totalOk && !confirmed("total") && (candidates.length > 0 || f.confidence.total < 0.7))
    push({ code: "total_uncertain", field: "total", severity: "significant", title: "Montant total à confirmer", message: candidates.length ? "Plusieurs montants peuvent correspondre au total." : "Le total est difficile à lire.", options: [{ label: fr(f.total!), value: f.total! }, ...candidates.map((a) => ({ label: fr(a), value: a }))] });
  if (isValidDate(f.date) && !confirmed("transactionDate") && f.confidence.date < 0.6)
    push({ code: "date_uncertain", field: "date", severity: "significant", title: "Date à confirmer", message: `Nous avons lu le ${f.date}, mais la date est partiellement lisible ou ambiguë.` });
  if (isValidDate(f.date) && new Date(`${f.date}T00:00:00Z`).getTime() > f.today.getTime() + 2 * 86400_000)
    push({ code: "date_future", field: "date", severity: "significant", title: "Date dans le futur", message: `La date lue (${f.date}) est postérieure à aujourd'hui.` });
  if (f.documentType === "order_confirmation")
    push({ code: "order_confirmation", field: "document", severity: "significant", title: "Confirmation de commande", message: "Ce n'est peut-être pas une facture définitive. Confirmez qu'il s'agit bien d'une dépense." });
  if (f.documentType && CREDIT_TYPES.has(f.documentType))
    push({ code: "credit_note", field: "document", severity: s.reviewCreditNotes ? "significant" : "minor", title: "Avoir ou remboursement", message: "Ce document diminue vos dépenses (montant négatif). Vérifiez qu'il est rattaché à la bonne dépense." });
  if (f.aiWarnings.some((w) => /instruction/i.test(w)))
    push({ code: "injection", field: "document", severity: "significant", title: "Texte suspect dans le document", message: "Le document contient un texte ressemblant à des instructions ; il a été ignoré. Vérifiez les valeurs extraites." });

  // ── Organisation rules (explicit, always win over the AI) ──
  if (s.reviewAboveAmount && f.fx.baseAmount && dec(f.fx.baseAmount).abs().gt(dec(s.reviewAboveAmount)))
    push({ code: "rule_amount", field: "amount", severity: "significant", title: "Montant au-dessus du seuil de vérification", message: `Votre organisation demande une vérification au-delà de ${fr(s.reviewAboveAmount)} ${f.baseCurrency}.` });
  if (f.category.id && s.reviewCategoryIds.includes(f.category.id))
    push({ code: "rule_category", field: "category", severity: "significant", title: "Catégorie soumise à vérification", message: "Votre organisation demande une vérification pour cette catégorie." });
  if (f.merchantId && s.reviewMerchantIds.includes(f.merchantId))
    push({ code: "rule_merchant", field: "merchant", severity: "significant", title: "Fournisseur soumis à vérification", message: "Votre organisation demande une vérification pour ce fournisseur." });

  // ── Contextual alerts (proportionate: tolerated by Autopilot) ──
  if (!f.category.id)
    push({ code: "category_missing", field: "category", severity: "minor", title: "Catégorie à choisir", message: "Aucune catégorie n'a pu être déterminée avec certitude." });
  if (f.fx.needed && f.fx.available && !f.fx.automatic && !confirmed("fx"))
    push({ code: "fx_confirm", field: "fx", severity: "minor", title: "Conversion à confirmer", message: "La conversion automatique est désactivée : confirmez le montant converti." });
  const h = f.merchantHistory;
  if (h && h.count >= 3 && h.medianBase && f.fx.baseAmount && dec(h.medianBase).gt(0) && dec(f.fx.baseAmount).abs().gt(dec(h.medianBase).mul(3)))
    push({ code: "unusual_amount", field: "amount", severity: "minor", title: "Montant inhabituel", message: `Ce montant est plus de trois fois supérieur à vos dépenses habituelles chez ce fournisseur (médiane ${fr(dec(h.medianBase).toFixed(2))} ${f.baseCurrency}).` });
  if (h && h.count >= 3 && f.currency && h.currencies.length && !h.currencies.includes(f.currency))
    push({ code: "unusual_currency", field: "currency", severity: "minor", title: "Devise inhabituelle", message: `Vos dépenses chez ce fournisseur sont d'habitude en ${h.currencies.join(", ")}.` });
  if (isValidDate(f.date) && new Date(`${f.date}T00:00:00Z`).getTime() < f.today.getTime() - 365 * 86400_000)
    push({ code: "date_old", field: "date", severity: "minor", title: "Date ancienne", message: `Cette dépense date de plus d'un an (${f.date}) : elle n'apparaîtra pas dans les périodes récentes.` });
  if (ar.applicable && !ar.ok && !candidates.length && !confirmed("total"))
    push({ code: "arithmetic", field: "total", severity: "minor", title: "Montants incohérents", message: `Le détail donne ${fr(ar.computed!)} pour un total de ${fr(f.total!)}.` });
  if (f.currency === "HKD" && f.taxTotal && dec(f.taxTotal).gt(0))
    push({ code: "hk_tax", field: "total", severity: "minor", title: "Taxe sur un reçu de Hong Kong", message: "Hong Kong n'applique pas de TVA : vérifiez qu'il ne s'agit pas de frais de service." });
  for (const [i, w] of f.aiWarnings.entries()) if (!/instruction/i.test(w)) issues.push({ code: `ai_note_${i}`, field: "document", severity: "info", title: "Remarque de l'IA", message: w });
  return issues;
}

function currencyOptions(f: Facts) {
  const set = [f.baseCurrency, ...(f.currency && CURRENCY_CODES.has(f.currency) ? [f.currency] : []), ...CURRENCY_OPTIONS];
  return [...new Set(set)].slice(0, 5).map((c) => ({ label: c, value: c }));
}

/**
 * Main entry point.
 * `humanReviewed`: the user has just corrected / confirmed something — the score threshold no longer applies
 * (a human looked at the document), but every remaining issue still does, and Manual Review still requires an explicit validation.
 */
export function evaluate(f: Facts, s: EngineSettings = DEFAULT_ENGINE_SETTINGS, opts: { humanReviewed?: boolean } = {}): EngineResult {
  const { score, breakdown } = reliabilityScore(f);
  const issues = collectIssues(f, s);
  const blocking = issues.filter((i) => i.severity === "blocking");
  const significant = issues.filter((i) => i.severity === "significant");
  const minor = issues.filter((i) => i.severity === "minor");
  const reasons: string[] = [];

  let decision: Decision;
  if (s.duplicateDetection && f.duplicates.some((d) => d.kind === "EXACT" && d.reasons.some((r) => /SHA-256/i.test(r)))) {
    decision = "DUPLICATE_DETECTED";
    reasons.push("Fichier identique déjà importé");
  } else if (blocking.some((i) => i.resolution === "correction")) {
    decision = "CORRECTION_REQUIRED";
    reasons.push(...blocking.filter((i) => i.resolution === "correction").map((i) => i.title));
  } else if (blocking.length) {
    decision = "REVIEW_REQUIRED";
    reasons.push(...blocking.map((i) => i.title));
  } else if (!opts.humanReviewed && score < s.reviewScore) {
    decision = "CORRECTION_REQUIRED";
    reasons.push(`Score de fiabilité ${score}/100, sous le seuil de ${s.reviewScore}`);
  } else if (s.mode === "MANUAL_REVIEW") {
    decision = "REVIEW_REQUIRED";
    reasons.push("Mode Vérification manuelle : chaque dépense doit être validée par vous");
  } else if (significant.length) {
    decision = "REVIEW_REQUIRED";
    reasons.push(...significant.map((i) => i.title));
  } else if (s.mode === "SMART_REVIEW" && minor.length) {
    decision = "REVIEW_REQUIRED";
    reasons.push(...minor.map((i) => i.title));
  } else if (s.mode === "SMART_REVIEW" && !opts.humanReviewed && score < s.autoValidateScore) {
    decision = "REVIEW_REQUIRED";
    reasons.push(`Score de fiabilité ${score}/100, sous le seuil de validation automatique (${s.autoValidateScore})`);
  } else {
    decision = "AUTO_VALIDATED";
    reasons.push(minor.length ? `Contrôles essentiels satisfaits (Autopilot) — ${minor.length} alerte${minor.length > 1 ? "s" : ""} mineure${minor.length > 1 ? "s" : ""} signalée${minor.length > 1 ? "s" : ""}` : "Tous les contrôles sont satisfaits");
  }
  return { decision, score, breakdown, issues, reasons };
}

export const MODE_LABEL: Record<ProcessingMode, string> = { AUTOPILOT: "Autopilot", SMART_REVIEW: "Vérification intelligente", MANUAL_REVIEW: "Vérification manuelle" };
