import type { PlanId, PlanVersion } from "@/lib/plans";
import { formatPrice, yearlyMonthlyEquivalent, yearlySavingPct } from "@/lib/plans";

export const PLAN_NAME: Record<PlanId, string> = { free: "Free", starter: "Personal", pro: "Pro", business: "Business" };
export const INTERVAL_LABEL = { month: "mensuel", year: "annuel" } as const;

export const STATUS_LABEL: Record<string, { label: string; tone: "neutral" | "brand" | "success" | "warning" | "danger" }> = {
  active: { label: "Actif", tone: "success" },
  trialing: { label: "Essai", tone: "brand" },
  past_due: { label: "Paiement en retard", tone: "warning" },
  incomplete: { label: "Paiement incomplet", tone: "warning" },
  incomplete_expired: { label: "Expiré", tone: "danger" },
  unpaid: { label: "Impayé", tone: "danger" },
  canceled: { label: "Résilié", tone: "neutral" },
  paused: { label: "En pause", tone: "warning" },
};

export function formatMb(mb: number) {
  return mb >= 1024 ? `${(mb / 1024).toLocaleString("fr-FR")} Go` : `${mb} Mo`;
}

export function priceLines(plan: PlanVersion, interval: "month" | "year") {
  if (interval === "month") return { main: `${formatPrice(plan.price.month)} / mois`, sub: null as string | null };
  return { main: `${formatPrice(plan.price.year)} / an`, sub: `soit ${formatPrice(yearlyMonthlyEquivalent(plan.id))} / mois · ${yearlySavingPct(plan.id).toLocaleString("fr-FR")} % d’économie vs mensuel` };
}

/** Feature lines shown before payment and in Billing — derived from plans.ts only. */
export function planFeatures(plan: PlanVersion): { label: string; included: boolean }[] {
  return [
    { label: `${plan.scansPerMonth.toLocaleString("fr-FR")} scans IA par mois (mutualisés, renouvelés chaque mois, sans report)`, included: true },
    { label: `${plan.maxUsers} utilisateur${plan.maxUsers > 1 ? "s" : ""}`, included: true },
    { label: `${formatMb(plan.storageMb)} de stockage des originaux`, included: true },
    { label: "Capture mobile, images et PDF, saisie manuelle, multidevise, détection des doublons", included: true },
    { label: plan.features.reports === "full" ? "Notes de frais et export CSV/PDF" : "Notes de frais et export CSV/PDF (basique)", included: true },
    { label: "Export XLSX et analyses avancées", included: plan.features.xlsxAdvancedAnalytics },
    { label: plan.assistantPerMonth > 0 ? `Assistant IA : ${plan.assistantPerMonth} requêtes par mois` : "Assistant IA", included: plan.assistantPerMonth > 0 },
    { label: "Workflow d’approbation et rôles avancés", included: plan.features.approvalsAdvancedRoles },
  ];
}
