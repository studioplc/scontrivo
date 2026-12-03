"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireContext } from "@/server/tenancy";
import { action } from "@/server/api";
import { db } from "@/server/db";
import { audit } from "@/server/audit";
import { normalizeMerchant } from "@/server/expenses/merchants";
import { detectSubscriptions } from "@/server/analytics/subscriptions";

const id = z.string().uuid();

/** Sets the supplier's default category AND an explicit classification rule (rules beat AI). */
export async function setSupplierCategory(merchantId: string, categoryId: string | null, applyToExisting: boolean) {
  return action(async () => {
    const ctx = await requireContext("categories:manage");
    const m = await db.merchant.findFirstOrThrow({ where: { id: id.parse(merchantId), organizationId: ctx.orgId } });
    if (categoryId) await db.category.findFirstOrThrow({ where: { id: id.parse(categoryId), organizationId: ctx.orgId } });
    await db.merchant.update({ where: { id: m.id }, data: { defaultCategoryId: categoryId } });
    const existing = await db.classificationRule.findFirst({ where: { organizationId: ctx.orgId, field: "MERCHANT", value: m.name, isLearned: false } });
    if (categoryId) {
      if (existing) await db.classificationRule.update({ where: { id: existing.id }, data: { categoryId, isActive: true } });
      else await db.classificationRule.create({ data: { organizationId: ctx.orgId, name: `${m.name} → catégorie`, field: "MERCHANT", value: m.name, categoryId, priority: 60 } });
    } else if (existing) await db.classificationRule.update({ where: { id: existing.id }, data: { isActive: false } });
    let updated = 0;
    if (applyToExisting && categoryId) {
      // Never touch validated expenses or fields the user corrected manually.
      const r = await db.expense.updateMany({
        where: { organizationId: ctx.orgId, merchantId: m.id, status: { not: "VALIDATED" }, NOT: { manualOverrides: { has: "categoryId" } } },
        data: { categoryId, subcategoryId: null, classificationSource: "rule" },
      });
      updated = r.count;
    }
    await audit({ orgId: ctx.orgId, userId: ctx.userId, action: "merchant.category_rule", entityType: "Merchant", entityId: m.id, metadata: { categoryId, updated } });
    revalidatePath(`/suppliers/${m.id}`);
    return { updated };
  }, "Règle fournisseur enregistrée");
}

/** Merges variant suppliers into a target. Keeps history via MerchantAlias; never deletes expenses. */
export async function mergeSuppliers(targetId: string, sourceIds: string[]) {
  return action(async () => {
    const ctx = await requireContext("categories:manage");
    const target = await db.merchant.findFirstOrThrow({ where: { id: id.parse(targetId), organizationId: ctx.orgId, mergedIntoId: null } });
    const sources = await db.merchant.findMany({ where: { id: { in: z.array(id).max(50).parse(sourceIds).filter((s) => s !== target.id) }, organizationId: ctx.orgId } });
    if (!sources.length) throw new Error("Sélectionnez au moins un fournisseur à fusionner");
    await db.$transaction(async (tx) => {
      for (const s of sources) {
        await tx.expense.updateMany({ where: { organizationId: ctx.orgId, merchantId: s.id }, data: { merchantId: target.id } });
        const targetSub = await tx.subscription.findUnique({ where: { organizationId_merchantId: { organizationId: ctx.orgId, merchantId: target.id } } });
        if (targetSub) await tx.subscription.deleteMany({ where: { merchantId: s.id, organizationId: ctx.orgId } });
        else await tx.subscription.updateMany({ where: { merchantId: s.id, organizationId: ctx.orgId }, data: { merchantId: target.id } });
        const aliases = await tx.merchantAlias.findMany({ where: { merchantId: s.id } });
        for (const a of [...aliases.map((x) => x.alias), s.name]) {
          const n = normalizeMerchant(a) || a.toLowerCase();
          await tx.merchantAlias.upsert({ where: { merchantId_normalized: { merchantId: target.id, normalized: n } }, create: { merchantId: target.id, alias: a, normalized: n }, update: {} });
        }
        await tx.merchant.update({ where: { id: s.id }, data: { mergedIntoId: target.id } });
        await tx.merchant.updateMany({ where: { mergedIntoId: s.id }, data: { mergedIntoId: target.id } });
      }
    });
    await audit({ orgId: ctx.orgId, userId: ctx.userId, action: "merchant.merged", entityType: "Merchant", entityId: target.id, metadata: { sources: sources.map((s) => s.id) } });
    revalidatePath("/suppliers");
    revalidatePath(`/suppliers/${target.id}`);
  }, "Fournisseurs fusionnés");
}

export async function runSubscriptionDetection() {
  return action(async () => {
    const ctx = await requireContext("expense:read:all");
    const r = await detectSubscriptions(ctx.orgId);
    revalidatePath("/suppliers/subscriptions");
    return r;
  });
}

export async function setSubscriptionStatus(subscriptionId: string, status: "CONFIRMED" | "DISMISSED" | "CANCELLED" | "DETECTED") {
  return action(async () => {
    const ctx = await requireContext("categories:manage");
    const st = z.enum(["CONFIRMED", "DISMISSED", "CANCELLED", "DETECTED"]).parse(status);
    const r = await db.subscription.updateMany({ where: { id: id.parse(subscriptionId), organizationId: ctx.orgId }, data: { status: st } });
    if (!r.count) throw new Error("Abonnement introuvable");
    await audit({ orgId: ctx.orgId, userId: ctx.userId, action: "subscription.status", entityType: "Subscription", entityId: subscriptionId, metadata: { status: st } });
    revalidatePath("/suppliers/subscriptions");
  }, "Mis à jour");
}
