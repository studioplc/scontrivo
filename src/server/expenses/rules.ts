import "server-only";
import { db } from "../db";
import { normalizeMerchant } from "./merchants";
import { dec } from "@/lib/money";

export type RuleContext = { merchantName?: string | null; description?: string | null; gmailSender?: string | null; currency?: string | null; total?: string | null };
export type RuleOutcome = { categoryId?: string; projectId?: string; isPersonal?: boolean; tagIds?: string[]; ruleId?: string; source: "rule" | "learned" };

/**
 * Explicit rules always win over AI suggestions. Rules are evaluated by priority (lower = first);
 * learned rules (from user corrections) come after explicit ones.
 */
export async function applyRules(orgId: string, c: RuleContext): Promise<RuleOutcome | null> {
  const rules = await db.classificationRule.findMany({ where: { organizationId: orgId, isActive: true }, orderBy: [{ isLearned: "asc" }, { priority: "asc" }, { createdAt: "asc" }] });
  const m = c.merchantName ? normalizeMerchant(c.merchantName) : "";
  for (const r of rules) {
    const v = r.value.toLowerCase();
    let hit = false;
    switch (r.field) {
      case "MERCHANT": hit = !!m && m === normalizeMerchant(r.value); break;
      case "MERCHANT_CONTAINS": hit = !!m && m.includes(normalizeMerchant(r.value)); break;
      case "GMAIL_SENDER": hit = !!c.gmailSender && c.gmailSender.toLowerCase().includes(v); break;
      case "DESCRIPTION_CONTAINS": hit = !!c.description && c.description.toLowerCase().includes(v); break;
      case "CURRENCY": hit = c.currency?.toUpperCase() === r.value.toUpperCase(); break;
      case "AMOUNT_GT": hit = !!c.total && dec(c.total).gt(dec(r.value)); break;
    }
    if (hit) {
      await db.classificationRule.update({ where: { id: r.id }, data: { timesApplied: { increment: 1 } } });
      return { categoryId: r.categoryId ?? undefined, projectId: r.projectId ?? undefined, isPersonal: r.isPersonal ?? undefined, tagIds: r.tagIds, ruleId: r.id, source: r.isLearned ? "learned" : "rule" };
    }
  }
  return null;
}

/** Progressive learning without retraining: a manual category correction becomes a (learned) merchant rule. */
export async function learnFromCorrection(orgId: string, merchantName: string | null, categoryId: string | null) {
  if (!merchantName || !categoryId) return;
  const explicit = await db.classificationRule.findFirst({ where: { organizationId: orgId, field: "MERCHANT", value: merchantName, isLearned: false } });
  if (explicit) return; // never override a rule the user wrote
  const existing = await db.classificationRule.findFirst({ where: { organizationId: orgId, field: "MERCHANT", value: merchantName, isLearned: true } });
  if (existing) await db.classificationRule.update({ where: { id: existing.id }, data: { categoryId } });
  else
    await db.classificationRule.create({
      data: { organizationId: orgId, name: `Appris : ${merchantName}`, field: "MERCHANT", value: merchantName, categoryId, isLearned: true, priority: 500 },
    });
}
