import "server-only";
import { db } from "../db";
import { dec } from "@/lib/money";

/**
 * Automation performance over a period (default: 30 days), for one organisation.
 * Targets (90 % auto / 8 % quick review / 2 % correction) are product goals, not guaranteed results —
 * "corrections after auto-validation" measures the precision of what was validated without a human.
 */
export async function automationStats(orgId: string, days = 30) {
  const since = new Date(Date.now() - days * 86400_000);
  const docWhere = { organizationId: orgId, isPrimary: true, createdAt: { gte: since } };
  const [received, analyzed, errors, duplicatesExact, byValidation, timing, cost, correctedAfterAuto, autoExpenses] = await Promise.all([
    db.document.count({ where: docWhere }),
    db.document.count({ where: { ...docWhere, extractions: { some: {} } } }),
    db.document.count({ where: { ...docWhere, processingStage: "ERROR" } }),
    db.document.count({ where: { ...docWhere, duplicateOfExpenseId: { not: null } } }),
    db.expense.groupBy({ by: ["validationStatus"], where: { organizationId: orgId, deletedAt: null, documents: { some: { isPrimary: true, createdAt: { gte: since } } } }, _count: true }),
    db.document.findMany({ where: { ...docWhere, processingStartedAt: { not: null }, processingFinishedAt: { not: null } }, select: { createdAt: true, processingFinishedAt: true }, take: 2000 }),
    db.aIUsageLog.aggregate({ where: { organizationId: orgId, purpose: "extraction", createdAt: { gte: since } }, _sum: { costUsd: true }, _count: true }),
    db.correctionLog.groupBy({ by: ["expenseId"], where: { organizationId: orgId, afterAutoValidation: true, createdAt: { gte: since } } }),
    db.expense.count({ where: { organizationId: orgId, validationStatus: "AUTO_VALIDATED", validatedAt: { gte: since } } }),
  ]);
  const v = Object.fromEntries(byValidation.map((r) => [r.validationStatus, r._count])) as Record<string, number>;
  const decided = Object.values(v).reduce((s, n) => s + n, 0);
  const reviewed = (v.REVIEW_REQUIRED ?? 0) + (v.MANUALLY_VALIDATED ?? 0);
  const pct = (n: number, d: number) => (d ? Math.round((1000 * n) / d) / 10 : null);
  const durations = timing.map((t) => t.processingFinishedAt!.getTime() - t.createdAt.getTime()).filter((ms) => ms >= 0).sort((a, b) => a - b);
  const avgSeconds = durations.length ? Math.round(durations.reduce((s, x) => s + x, 0) / durations.length / 1000) : null;
  const medianSeconds = durations.length ? Math.round(durations[Math.floor(durations.length / 2)] / 1000) : null;
  const costUsd = dec(cost._sum.costUsd?.toString() ?? 0);
  return {
    days,
    received,
    analyzed,
    autoValidatedPct: pct(v.AUTO_VALIDATED ?? 0, decided),
    reviewPct: pct(reviewed, decided),
    correctionPct: pct(v.CORRECTION_REQUIRED ?? 0, decided),
    counts: { auto: v.AUTO_VALIDATED ?? 0, review: v.REVIEW_REQUIRED ?? 0, manual: v.MANUALLY_VALIDATED ?? 0, correction: v.CORRECTION_REQUIRED ?? 0, duplicate: v.DUPLICATE_DETECTED ?? 0 },
    duplicates: duplicatesExact + (v.DUPLICATE_DETECTED ?? 0) + (await db.duplicateCandidate.count({ where: { organizationId: orgId, kind: { not: "SIMILAR" }, createdAt: { gte: since } } })),
    errors,
    errorRatePct: pct(errors, received),
    avgSeconds,
    medianSeconds,
    avgCostUsd: analyzed ? costUsd.div(Math.max(cost._count, 1)).toFixed(4) : null,
    totalCostUsd: costUsd.toFixed(2),
    correctedAfterAuto: correctedAfterAuto.length,
    autoPrecisionPct: autoExpenses ? pct(autoExpenses - correctedAfterAuto.length, autoExpenses) : null,
  };
}

export type AutomationStats = Awaited<ReturnType<typeof automationStats>>;
