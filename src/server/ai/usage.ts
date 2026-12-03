import "server-only";
import { db } from "../db";
import { decryptSecret } from "../crypto";
import { dec } from "@/lib/money";
import { DEFAULT_MODEL, isAiModel } from "./pricing";

/** The single platform-wide AI configuration row (created on first read). */
export async function platformAi() {
  return db.platformSettings.upsert({ where: { id: "global" }, create: { id: "global" }, update: {} });
}

/** AI spend of the whole platform this calendar month (UTC), all organisations together. */
export async function monthToDateCostUsd() {
  const start = new Date();
  start.setUTCDate(1);
  start.setUTCHours(0, 0, 0, 0);
  const agg = await db.aIUsageLog.aggregate({ where: { createdAt: { gte: start } }, _sum: { costUsd: true } });
  return dec(agg._sum.costUsd?.toString() ?? 0);
}

/** Operator key from the server environment (.env), used when no key is saved in the administration. */
export function envMistralKey(): string | null {
  return process.env.MISTRAL_API_KEY || null;
}

/**
 * Everything needed to call Mistral. Key saved in /admin/ai (encrypted) takes precedence over MISTRAL_API_KEY.
 * The operator is responsible for informing users that documents are processed by Mistral AI.
 */
export async function resolveAiAccess() {
  const s = await platformAi();
  const model = isAiModel(s.aiModel) ? s.aiModel : DEFAULT_MODEL;
  const apiKey = s.mistralKeyEncrypted ? decryptSecret(s.mistralKeyEncrypted) : envMistralKey();
  return {
    enabled: s.aiEnabled,
    autoAnalyze: s.aiAutoAnalyze,
    model,
    apiKey,
    keySource: s.mistralKeyEncrypted ? ("admin" as const) : apiKey ? ("env" as const) : null,
    reviewThreshold: Number(s.aiReviewThreshold),
    budgetUsd: dec(s.aiMonthlyBudgetUsd.toString()),
  };
}

/** True when documents can be analysed right now (enabled + key present). */
export async function aiReady() {
  const a = await resolveAiAccess();
  return a.enabled && !!a.apiKey;
}
