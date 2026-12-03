import { Badge } from "./badge";
import type { AnalysisStatus, ReimbursementStatus, ReportStatus } from "@/generated/prisma/enums";

const ANALYSIS: Record<AnalysisStatus, { label: string; tone: "neutral" | "brand" | "success" | "warning" | "danger" }> = {
  RECEIVED: { label: "Reçu", tone: "neutral" },
  PROCESSING: { label: "En analyse", tone: "brand" },
  NEEDS_REVIEW: { label: "À vérifier", tone: "warning" },
  READY: { label: "Prêt", tone: "brand" },
  VALIDATED: { label: "Validé", tone: "success" },
  DUPLICATE_SUSPECTED: { label: "Doublon ?", tone: "danger" },
  ERROR: { label: "Erreur", tone: "danger" },
};
const REIMB: Record<ReimbursementStatus, { label: string; tone: "neutral" | "brand" | "success" | "warning" | "danger" }> = {
  NOT_REIMBURSABLE: { label: "Non remboursable", tone: "neutral" },
  PENDING: { label: "À rembourser", tone: "warning" },
  IN_REPORT: { label: "Dans une note", tone: "brand" },
  APPROVED: { label: "Approuvé", tone: "brand" },
  PARTIALLY_PAID: { label: "Partiellement payé", tone: "warning" },
  PAID: { label: "Remboursé", tone: "success" },
  REJECTED: { label: "Refusé", tone: "danger" },
};
const REPORT: Record<ReportStatus, { label: string; tone: "neutral" | "brand" | "success" | "warning" | "danger" }> = {
  DRAFT: { label: "Brouillon", tone: "neutral" },
  SUBMITTED: { label: "Soumise", tone: "brand" },
  UNDER_REVIEW: { label: "En revue", tone: "warning" },
  APPROVED: { label: "Approuvée", tone: "success" },
  REJECTED: { label: "Refusée", tone: "danger" },
  PAID: { label: "Payée", tone: "success" },
};

export const analysisLabel = (s: AnalysisStatus) => ANALYSIS[s].label;
export function AnalysisBadge({ status }: { status: AnalysisStatus }) {
  const s = ANALYSIS[status];
  return <Badge tone={s.tone} dot>{s.label}</Badge>;
}
export function ReimbursementBadge({ status }: { status: ReimbursementStatus }) {
  const s = REIMB[status];
  return <Badge tone={s.tone}>{s.label}</Badge>;
}
export function ReportBadge({ status }: { status: ReportStatus }) {
  const s = REPORT[status];
  return <Badge tone={s.tone} dot>{s.label}</Badge>;
}
