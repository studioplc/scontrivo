import "server-only";
import { db } from "../db";
import { storage } from "../storage";
import { deriveImageCopies } from "../documents/ingest";
import { getExtractionProvider } from "../ai";
import { ExtractionSchema, PROMPT_VERSION } from "../ai/schema";
import { runChecks } from "../ai/checks";
import { automationSettings, decideExpense } from "../automation/pipeline";
import { notifyByPreference } from "../automation/notify";
import { estimateCostUsd } from "../ai/pricing";
import { monthToDateCostUsd, resolveAiAccess } from "../ai/usage";
import { upsertExpenseFromExtraction } from "../expenses/service";
import { reserveUsage, commitUsage, releaseUsage, quotaMessage } from "../billing/entitlements";
import { scansForPages } from "@/lib/plans";
import type { Prisma } from "@/generated/prisma/client";

export class PermanentError extends Error {}

type ExtractionData = { orgId: string; documentId: string; aiJobId: string; force?: boolean };

/**
 * Scan quota: cache hits (same sha256) consume nothing; otherwise `scansForPages(pageCount)` credits are reserved
 * atomically right before the Mistral call (idempotency key per AI job, so BullMQ retries never double-charge),
 * committed on success and released on any failure (technical errors don't consume credits).
 */
export async function processExtraction(data: ExtractionData, attempt: number) {
  const usage: { key: string | null } = { key: null };
  try {
    await runExtraction(data, attempt, usage);
    if (usage.key) await commitUsage(usage.key);
  } catch (e) {
    if (usage.key) await releaseUsage(usage.key).catch((err) => console.error("[billing] release failed", (err as Error).message));
    throw e;
  }
}

async function runExtraction(data: ExtractionData, attempt: number, usage: { key: string | null }) {
  const { orgId, documentId, aiJobId } = data;
  const doc = await db.document.findFirst({ where: { id: documentId, organizationId: orgId }, include: { gmailMessage: true } });
  if (!doc) throw new PermanentError("Document introuvable");
  await db.aIProcessingJob.update({ where: { id: aiJobId }, data: { status: "running", attempts: attempt, startedAt: new Date(), progress: 10 } });
  await db.document.update({ where: { id: documentId }, data: { processingStage: "PREPROCESSING", processingStartedAt: doc.processingStartedAt ?? new Date() } });
  await db.documentEvent.create({ data: { documentId, type: "analysis_started", message: `Analyse lancée (tentative ${attempt})` } });

  const org = await db.organization.findUniqueOrThrow({ where: { id: orgId } });
  const access = await resolveAiAccess();
  if (!access.enabled) throw new PermanentError("L'analyse par IA est désactivée sur ce service");

  // Cache: same file + same prompt + same model → reuse, no API call.
  const cached = data.force ? null : await db.extractionCache.findUnique({ where: { sha256: doc.sha256 } });
  let raw: unknown;
  let model: string = access.model;
  let provider = "mistral";
  if (cached && cached.promptVersion === PROMPT_VERSION && cached.model === access.model) {
    raw = cached.rawJson;
    provider = "cache";
  } else {
    if ((await monthToDateCostUsd()).gte(access.budgetUsd)) {
      throw new PermanentError("Analyse momentanément suspendue : le plafond mensuel du service d'IA est atteint. Relancez l'analyse plus tard ou saisissez la dépense manuellement.");
    }
    const apiKey = access.apiKey;
    if (!apiKey) throw new PermanentError("Le service d'IA n'est pas encore configuré — contactez l'administrateur");

    const store = storage();
    let key = doc.mimeType.startsWith("image/") ? doc.optimizedKey : doc.mimeType === "application/pdf" ? doc.storageKey : null;
    if (!key && doc.mimeType.startsWith("image/")) {
      // Imported before HEIC conversion existed (or a transient decode failure): derive the working copy now.
      try {
        const d = await deriveImageCopies(orgId, await store.get(doc.storageKey), doc.mimeType);
        await db.document.update({ where: { id: documentId }, data: { optimizedKey: d.optimizedKey, thumbnailKey: d.thumbKey, width: d.info.width, height: d.info.height, blurScore: d.info.blurScore, perceptualHash: d.info.dHash, errorMessage: d.warning } });
        key = d.optimizedKey;
      } catch (e) {
        console.error("[extract] image decode", (e as Error).message);
      }
    }
    if (!key) throw new PermanentError("Ce fichier ne peut pas être analysé (image non prise en charge ou illisible). Importez une copie JPEG/PNG/PDF.");
    const buf = await store.get(key);
    const mimeType = doc.mimeType.startsWith("image/") ? "image/jpeg" : "application/pdf";
    const categories = (await db.category.findMany({ where: { organizationId: orgId, parentId: null, archived: false }, orderBy: { sortOrder: "asc" } })).map((c) => c.name);
    const credits = scansForPages(doc.pageCount);
    const reservation = await reserveUsage({ orgId, kind: "scan", quantity: credits, idempotencyKey: `scan:${aiJobId}`, documentId, aiJobId });
    if (!reservation.ok) {
      // Quota reached: no API call. The document stays readable and editable; analysis is paused (shown in the inbox with a retry).
      const msg = quotaMessage("scan", reservation);
      await db.aIProcessingJob.update({ where: { id: aiJobId }, data: { status: "skipped", progress: 0, error: msg, finishedAt: new Date() } });
      await db.document.update({ where: { id: documentId }, data: { status: "ERROR", processingStage: "ERROR", errorMessage: msg } });
      await db.documentEvent.create({ data: { documentId, type: "quota_paused", message: msg } });
      return;
    }
    usage.key = `scan:${aiJobId}`;
    if (!reservation.duplicate)
      await db.documentEvent.create({ data: { documentId, type: "usage_reserved", message: `${credits} crédit${credits > 1 ? "s" : ""} de scan réservé${credits > 1 ? "s" : ""} (${doc.pageCount} page${doc.pageCount > 1 ? "s" : ""})${reservation.enforced ? "" : " — non décompté du quota"}` } });
    await db.aIProcessingJob.update({ where: { id: aiJobId }, data: { progress: 40 } });
    await db.document.update({ where: { id: documentId }, data: { processingStage: "ANALYZING" } });
    try {
      const res = await getExtractionProvider().extract({ files: [{ mimeType, data: buf }], categories, baseCurrency: org.baseCurrency, model: access.model, apiKey });
      raw = stripCardNumber(res.extraction);
      model = res.model;
      await db.aIUsageLog.create({
        data: { organizationId: orgId, purpose: "extraction", model: res.model, documentId, inputTokens: res.usage.input, outputTokens: res.usage.output, cacheReadTokens: res.usage.cacheRead, costUsd: estimateCostUsd(access.model, res.usage).toFixed(6) },
      });
      await db.extractionCache.upsert({ where: { sha256: doc.sha256 }, create: { sha256: doc.sha256, promptVersion: PROMPT_VERSION, model: access.model, rawJson: raw as Prisma.InputJsonValue }, update: { promptVersion: PROMPT_VERSION, model: access.model, rawJson: raw as Prisma.InputJsonValue } });
    } catch (e) {
      await db.aIUsageLog.create({ data: { organizationId: orgId, purpose: "extraction", model: access.model, documentId, success: false, error: (e as Error).message.slice(0, 500) } });
      throw e;
    }
  }

  const extraction = ExtractionSchema.parse(raw);
  await db.document.update({ where: { id: documentId }, data: { processingStage: "EXTRACTED" } });
  const { checks, reviewRequired } = runChecks(extraction, { reviewThreshold: access.reviewThreshold });
  await db.documentExtraction.create({
    data: { documentId, provider, model, promptVersion: PROMPT_VERSION, rawJson: extraction as unknown as Prisma.InputJsonValue, overallConfidence: extraction.confidence.overall.toFixed(3), checks: checks as unknown as Prisma.InputJsonValue, warnings: extraction.warnings, reviewRequired },
  });
  await db.aIProcessingJob.update({ where: { id: aiJobId }, data: { progress: 80 } });
  await db.document.update({ where: { id: documentId }, data: { processingStage: "CHECKING" } });

  if (!extraction.is_expense_document) {
    // Not proof of a purchase: no expense is created; the user decides (delete or enter manually).
    await db.document.update({ where: { id: documentId }, data: { status: "NEEDS_REVIEW", processingStage: "COMPLETED", processingFinishedAt: new Date(), errorMessage: "Non reconnu comme un justificatif de dépense" } });
    const last = await db.documentExtraction.findFirst({ where: { documentId }, orderBy: { createdAt: "desc" } });
    if (last) await db.documentExtraction.update({ where: { id: last.id }, data: { decision: "CORRECTION_REQUIRED", issues: [{ code: "not_expense", field: "document", severity: "blocking", resolution: "correction", title: "Ce document n'est pas une dépense", message: "Il ne ressemble pas à un justificatif d'achat." }] } });
    if (doc.uploadedById) await notifyByPreference(orgId, doc.uploadedById, "action", { type: "needs_review", title: "Document non reconnu", body: "Ce document ne ressemble pas à un justificatif de dépense.", href: "/inbox?tab=attention" });
  } else {
    const settings = await automationSettings(orgId);
    const { expense } = await upsertExpenseFromExtraction({ orgId, documentId, ownerId: doc.uploadedById ?? (await ownerFallback(orgId)), extraction, reviewRequired, gmailSender: doc.gmailMessage?.fromAddress, autoCategorize: settings.autoCategorize, duplicateDetection: settings.duplicateDetection });
    // Validation engine: score + essential controls + organisation rules → decision (auto-validated, review, correction…)
    await decideExpense(orgId, expense.id, { notify: true });
  }
  await db.aIProcessingJob.update({ where: { id: aiJobId }, data: { status: "succeeded", progress: 100, finishedAt: new Date() } });
  await db.documentEvent.create({ data: { documentId, type: "analysis_done", message: provider === "cache" ? "Analyse réutilisée depuis le cache (aucun appel API)" : `Analysé avec ${model} (${PROMPT_VERSION})` } });
}

async function ownerFallback(orgId: string) {
  const owner = await db.organizationMember.findFirstOrThrow({ where: { organizationId: orgId, role: "OWNER" } });
  return owner.userId;
}

export async function markExtractionFailed(data: { orgId: string; documentId: string; aiJobId: string }, err: Error, final: boolean) {
  const job = await db.aIProcessingJob.findUnique({ where: { id: data.aiJobId } });
  const history = [...((job?.errorHistory as { at: string; message: string }[] | null) ?? []), { at: new Date().toISOString(), message: err.message.slice(0, 500) }];
  await db.aIProcessingJob.update({ where: { id: data.aiJobId }, data: { status: final ? "failed" : "queued", error: err.message.slice(0, 500), errorHistory: history } });
  if (!final) await db.document.update({ where: { id: data.documentId }, data: { processingStage: "QUEUED" } }).catch(() => undefined);
  await db.documentEvent.create({ data: { documentId: data.documentId, type: "analysis_error", message: err.message.slice(0, 500) } });
  if (final) {
    const doc = await db.document.update({ where: { id: data.documentId }, data: { status: "ERROR", processingStage: "ERROR", processingFinishedAt: new Date(), errorMessage: err.message.slice(0, 500) } });
    if (doc.uploadedById) await notifyByPreference(data.orgId, doc.uploadedById, "essential", { type: "analysis_error", title: "Échec de l'analyse", body: err.message.slice(0, 200), href: "/inbox?tab=errors" });
  }
}

/** Never persist more than the last 4 card digits, even in the immutable raw AI output. */
function stripCardNumber<T>(x: T): T {
  const t = (x as { transaction?: { card_last_four?: string | null } }).transaction;
  if (t?.card_last_four) {
    const digits = t.card_last_four.replace(/\D/g, "");
    t.card_last_four = digits.length >= 4 ? digits.slice(-4) : null;
  }
  return x;
}
