import "server-only";
import { db } from "../db";
import { audit } from "../audit";
import { dec } from "@/lib/money";
import { ENGINE_VERSION, evaluate, type EngineResult, type EngineSettings, type Facts } from "./engine";
import { notifyByPreference } from "./notify";
import type { Prisma } from "@/generated/prisma/client";
import type { AnalysisStatus, ValidationStatus } from "@/generated/prisma/enums";

/** Organisation automation settings (row created with defaults on first read). */
export async function automationSettings(orgId: string) {
  const s = await db.organizationSettings.upsert({ where: { organizationId: orgId }, create: { organizationId: orgId }, update: {} });
  const engine: EngineSettings = {
    mode: s.processingMode,
    autoValidateScore: s.autoValidateScore,
    reviewScore: s.reviewScore,
    reviewAboveAmount: s.reviewAboveAmount?.toString() ?? null,
    reviewCategoryIds: s.reviewCategoryIds,
    reviewMerchantIds: s.reviewMerchantIds,
    reviewCreditNotes: s.reviewCreditNotes,
    duplicateDetection: s.duplicateDetection,
  };
  return { engine, autoAnalyze: s.autoAnalyze, autoCategorize: s.autoCategorize, autoConvert: s.autoConvert, autoRetry: s.autoRetry, duplicateDetection: s.duplicateDetection };
}

type LooseExtraction = {
  is_expense_document?: boolean;
  document_type?: string;
  merchant?: { name?: string | null };
  transaction?: Record<string, string | null | undefined>;
  line_items?: { amount?: string | null }[];
  confidence?: Partial<Facts["confidence"]>;
  quality?: { multiple_transactions?: boolean; illegible_fields?: string[]; total_candidates?: string[] };
  warnings?: string[];
};

const ACK_PREFIX = "ack:";

/**
 * Gathers the facts for one expense. Values come from the AI extraction, except for fields a human has
 * corrected (expense.manualOverrides), which come from the expense and count as confirmed.
 */
async function gatherFacts(expenseId: string, autoConvert: boolean): Promise<{ facts: Facts; extractionId: string | null; documentId: string | null; expense: Awaited<ReturnType<typeof loadExpense>> }> {
  const e = await loadExpense(expenseId);
  const doc = e.documents.find((d) => d.isPrimary) ?? e.documents[0] ?? null;
  const ext = doc?.extractions[0] ?? null;
  const x = (ext?.rawJson ?? {}) as LooseExtraction;
  const t = x.transaction ?? {};
  const ov = new Set(e.manualOverrides);
  const pick = (field: string, fromAi: string | null | undefined, fromExpense: string | null) => (ov.has(field) || !ext ? fromExpense : fromAi ?? null);
  const s = (v: { toString(): string } | null | undefined) => (v == null ? null : v.toString());

  const [dups, history] = await Promise.all([
    db.duplicateCandidate.findMany({ where: { resolution: "OPEN", OR: [{ expenseAId: e.id }, { expenseBId: e.id }] } }),
    e.merchantId
      ? db.expense.findMany({ where: { organizationId: e.organizationId, merchantId: e.merchantId, id: { not: e.id }, deletedAt: null, status: "VALIDATED" }, select: { baseAmount: true, currency: true }, orderBy: { transactionDate: "desc" }, take: 50 })
      : Promise.resolve([]),
  ]);
  const sorted = history.map((h) => dec(h.baseAmount.toString()).abs()).sort((a, b) => a.cmp(b));
  const median = sorted.length ? sorted[Math.floor(sorted.length / 2)] : null;

  const currency = pick("currency", t.currency?.toUpperCase(), e.currency);
  const facts: Facts = {
    isExpenseDocument: x.is_expense_document ?? true,
    documentType: e.documentType ?? x.document_type ?? null,
    merchantName: pick("merchantName", x.merchant?.name, e.merchantName),
    merchantId: e.merchantId,
    date: pick("transactionDate", t.date, e.transactionDate.toISOString().slice(0, 10)),
    currency,
    total: pick("total", t.total, s(e.total)),
    subtotal: pick("subtotal", t.subtotal, s(e.subtotal)),
    taxTotal: pick("taxTotal", t.tax_total, s(e.taxTotal)),
    serviceCharge: pick("serviceCharge", t.service_charge, s(e.serviceCharge)),
    tip: pick("tip", t.tip, s(e.tip)),
    discount: pick("discount", t.discount, s(e.discount)),
    lineItemAmounts: e.lineItems.map((l) => s(l.amount)).filter((a): a is string => !!a),
    totalCandidates: x.quality?.total_candidates ?? [],
    confidence: { overall: 0.5, merchant: 0.5, date: 0.5, currency: 0.5, total: 0.5, ...(ext ? x.confidence : { overall: 1, merchant: 1, date: 1, currency: 1, total: 1 }) },
    aiWarnings: x.warnings ?? [],
    illegibleFields: x.quality?.illegible_fields ?? [],
    multipleTransactions: !!x.quality?.multiple_transactions && !e.manualOverrides.includes(`${ACK_PREFIX}multiple_transactions`),
    quality: {
      kind: !doc ? "other" : doc.mimeType === "application/pdf" ? "pdf" : doc.mimeType.startsWith("image/") ? "image" : "other",
      blurScore: doc?.blurScore ?? null,
      lowResolution: !!doc?.width && !!doc?.height && (doc.width < 400 || doc.height < 400),
    },
    confirmed: e.manualOverrides.filter((f) => !f.startsWith(ACK_PREFIX)),
    acknowledged: e.manualOverrides.filter((f) => f.startsWith(ACK_PREFIX)).map((f) => f.slice(ACK_PREFIX.length)),
    category: { id: e.categoryId, source: e.categoryId ? (e.classificationSource as Facts["category"]["source"]) ?? "ai" : null },
    baseCurrency: e.baseCurrency,
    fx: {
      needed: !!currency && currency !== e.baseCurrency,
      available: currency === e.baseCurrency || !!e.fxRate || e.conversionMode === "BANK_DEBIT",
      baseAmount: s(e.baseAmount),
      automatic: autoConvert || ov.has("fx") || e.conversionMode !== "AUTO_HISTORICAL",
    },
    duplicates: dups.map((d) => ({ kind: d.kind, expenseId: d.expenseAId === e.id ? d.expenseBId : d.expenseAId, candidateId: d.id, reasons: d.reasons })),
    merchantHistory: e.merchantId ? { count: history.length, medianBase: median?.toString() ?? null, currencies: [...new Set(history.map((h) => h.currency))] } : null,
    today: new Date(),
  };
  return { facts, extractionId: ext?.id ?? null, documentId: doc?.id ?? null, expense: e };
}

function loadExpense(id: string) {
  return db.expense.findUniqueOrThrow({
    where: { id },
    include: { lineItems: { select: { amount: true } }, documents: { include: { extractions: { orderBy: { createdAt: "desc" }, take: 1 } } } },
  });
}

const ACTIONABLE = (r: EngineResult) => r.issues.filter((i) => i.severity !== "info");

/**
 * Runs the validation engine on an expense and applies the decision.
 * - Never changes an expense that is already validated (mode changes are not retroactive).
 * - `humanReviewed`: called after a targeted correction → a clean result finalises the expense as manually validated.
 */
export async function decideExpense(orgId: string, expenseId: string, opts: { humanReviewed?: boolean; userId?: string | null; notify?: boolean } = {}) {
  const settings = await automationSettings(orgId);
  const { facts, extractionId, documentId, expense } = await gatherFacts(expenseId, settings.autoConvert);
  const result = evaluate(facts, settings.engine, { humanReviewed: opts.humanReviewed });
  if (expense.organizationId !== orgId) throw new Error("Organisation invalide");

  if (extractionId)
    await db.documentExtraction.update({
      where: { id: extractionId },
      data: {
        reliabilityScore: result.score, decision: result.decision, processingMode: settings.engine.mode, engineVersion: ENGINE_VERSION,
        issues: result.issues as unknown as Prisma.InputJsonValue, scoreBreakdown: result.breakdown as unknown as Prisma.InputJsonValue,
        reviewRequired: result.decision !== "AUTO_VALIDATED",
      },
    });

  if (expense.status === "VALIDATED") {
    await db.expense.update({ where: { id: expense.id }, data: { reliabilityScore: result.score } });
    return { result, applied: false as const };
  }

  const hasDuplicate = result.issues.some((i) => i.code === "duplicate_probable");
  const onlyManualMode = result.decision === "REVIEW_REQUIRED" && ACTIONABLE(result).length === 0;
  let status: AnalysisStatus;
  let validationStatus: ValidationStatus;
  const validate = result.decision === "AUTO_VALIDATED";
  if (validate) { status = "VALIDATED"; validationStatus = opts.humanReviewed ? "MANUALLY_VALIDATED" : "AUTO_VALIDATED"; }
  else if (result.decision === "CORRECTION_REQUIRED") { status = "NEEDS_REVIEW"; validationStatus = "CORRECTION_REQUIRED"; }
  else if (result.decision === "DUPLICATE_DETECTED") { status = "DUPLICATE_SUSPECTED"; validationStatus = "DUPLICATE_DETECTED"; }
  else { status = hasDuplicate ? "DUPLICATE_SUSPECTED" : onlyManualMode ? "READY" : "NEEDS_REVIEW"; validationStatus = "REVIEW_REQUIRED"; }

  const changes: Record<string, { from: unknown; to: unknown }> = {};
  if (expense.status !== status) changes.status = { from: expense.status, to: status };
  if (expense.validationStatus !== validationStatus) changes.validationStatus = { from: expense.validationStatus, to: validationStatus };

  await db.$transaction(async (tx) => {
    await tx.expense.update({
      where: { id: expense.id },
      data: {
        status, validationStatus, reliabilityScore: result.score,
        reviewIssues: result.issues as unknown as Prisma.InputJsonValue,
        ...(validate ? { fxLocked: true, validatedAt: new Date(), validatedById: opts.humanReviewed ? opts.userId ?? null : null } : {}),
        ...(Object.keys(changes).length
          ? { revisions: { create: { source: opts.humanReviewed ? "user" : "system", userId: opts.userId ?? null, changes: { ...changes, decision: { from: null, to: `${result.decision} · score ${result.score}/100 · ${result.reasons.join(" ; ")}` } } as Prisma.InputJsonValue } } }
          : {}),
      },
    });
    await tx.document.updateMany({ where: { expenseId: expense.id }, data: { status, processingStage: "COMPLETED", processingFinishedAt: new Date(), errorMessage: null } });
    if (documentId)
      await tx.documentEvent.create({ data: { documentId, type: "decision", message: decisionMessage(result, !!opts.humanReviewed), data: { decision: result.decision, score: result.score, mode: settings.engine.mode, engine: ENGINE_VERSION, reasons: result.reasons } } });
  });
  if (validate && !opts.humanReviewed)
    await audit({ orgId, action: "expense.auto_validated", entityType: "Expense", entityId: expense.id, metadata: { score: result.score, mode: settings.engine.mode, engine: ENGINE_VERSION } });

  if (opts.notify) {
    const owner = expense.documents.find((d) => d.isPrimary)?.uploadedById ?? expense.ownerId;
    const name = expense.merchantName ?? "justificatif";
    if (validate) await notifyByPreference(orgId, owner, "routine", { type: "auto_validated", title: `Dépense enregistrée : ${name}`, body: "Analysée, classée et validée automatiquement. Aucune action requise.", href: `/expenses/${expense.id}` });
    else await notifyByPreference(orgId, owner, "action", { type: hasDuplicate ? "duplicate" : "needs_review", title: hasDuplicate ? `Doublon possible : ${name}` : `Action requise : ${name}`, body: result.reasons[0], href: `/expenses/${expense.id}` });
  }
  return { result, applied: true as const };
}

function decisionMessage(r: EngineResult, human: boolean) {
  const label = { AUTO_VALIDATED: human ? "Validée après correction" : "Validée automatiquement", REVIEW_REQUIRED: "Vérification nécessaire", CORRECTION_REQUIRED: "Correction nécessaire", DUPLICATE_DETECTED: "Doublon détecté" }[r.decision];
  return `${label} — score ${r.score}/100. ${r.reasons.join(" ; ")}`;
}

export const ackCode = (code: string) => `${ACK_PREFIX}${code}`;
