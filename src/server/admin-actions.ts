"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { db } from "./db";
import { action } from "./api";
import { audit } from "./audit";
import { encryptSecret } from "./crypto";
import { requireSuperAdminAction } from "./admin";
import { AI_MODELS } from "./ai/pricing";
import { getExtractionProvider } from "./ai";
import { platformAi, resolveAiAccess } from "./ai/usage";

const AiConfig = z.object({
  aiEnabled: z.boolean(),
  aiAutoAnalyze: z.boolean(),
  aiModel: z.enum(AI_MODELS.map((m) => m.id) as [string, ...string[]]),
  aiReviewThreshold: z.number().min(0.5).max(0.99),
  aiMonthlyBudgetUsd: z.number().min(0).max(1_000_000),
});

export async function updatePlatformAi(input: z.input<typeof AiConfig>) {
  return action(async () => {
    const me = await requireSuperAdminAction();
    const v = AiConfig.parse(input);
    await platformAi();
    await db.platformSettings.update({ where: { id: "global" }, data: { ...v, aiReviewThreshold: v.aiReviewThreshold.toFixed(3), aiMonthlyBudgetUsd: v.aiMonthlyBudgetUsd.toFixed(2), updatedByEmail: me.email } });
    await audit({ userId: me.id, action: "platform.ai_updated", metadata: v });
    revalidatePath("/admin/ai");
  }, "Réglages IA enregistrés");
}

/** The key is encrypted at rest and never sent back to the browser (only its last 4 characters). */
export async function savePlatformMistralKey(apiKey: string) {
  return action(async () => {
    const me = await requireSuperAdminAction();
    const key = z.string().trim().min(20, "Cela ne ressemble pas à une clé API Mistral").max(300).regex(/^[\x21-\x7e]+$/, "Caractères non valides").parse(apiKey);
    await platformAi();
    await db.platformSettings.update({ where: { id: "global" }, data: { mistralKeyEncrypted: encryptSecret(key), mistralKeyLast4: key.slice(-4), updatedByEmail: me.email } });
    await audit({ userId: me.id, action: "platform.ai_key_replaced" });
    revalidatePath("/admin/ai");
  }, "Clé API enregistrée (chiffrée)");
}

export async function removePlatformMistralKey() {
  return action(async () => {
    const me = await requireSuperAdminAction();
    await platformAi();
    await db.platformSettings.update({ where: { id: "global" }, data: { mistralKeyEncrypted: null, mistralKeyLast4: null, updatedByEmail: me.email } });
    await audit({ userId: me.id, action: "platform.ai_key_removed" });
    revalidatePath("/admin/ai");
  }, "Clé API supprimée");
}

export async function testPlatformAi() {
  return action(async () => {
    const me = await requireSuperAdminAction();
    const a = await resolveAiAccess();
    if (!a.apiKey) return { ok: false, message: "Aucune clé API Mistral configurée" };
    const r = await getExtractionProvider().testConnection(a.apiKey, a.model);
    await audit({ userId: me.id, action: "platform.ai_tested", metadata: { ok: r.ok } });
    return r;
  });
}

const StoragePolicy = z.object({ orgId: z.string().min(1), retentionYears: z.number().int().min(1).max(30), maxUploadMb: z.number().int().min(1).max(100) });

/** Retention period and upload limit of one organisation (super administrator only; not editable by the organisation). */
export async function updateOrgStoragePolicy(input: z.input<typeof StoragePolicy>) {
  return action(async () => {
    const me = await requireSuperAdminAction();
    const v = StoragePolicy.parse(input);
    await db.organizationSettings.update({ where: { organizationId: v.orgId }, data: { retentionYears: v.retentionYears, maxUploadMb: v.maxUploadMb } });
    await audit({ orgId: v.orgId, userId: me.id, action: "platform.storage_policy_updated", metadata: { retentionYears: v.retentionYears, maxUploadMb: v.maxUploadMb } });
    revalidatePath("/admin/storage");
  }, "Politique enregistrée");
}
