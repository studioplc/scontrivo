import "server-only";
import { db } from "../db";
import { normalizeMerchant } from "./merchants";
import { dec } from "@/lib/money";

export type RuleContext = { merchantName?: string | null; /** normalized name of the resolved supplier (catches aliases and merged spellings) */ merchantKey?: string | null; description?: string | null; gmailSender?: string | null; currency?: string | null; total?: string | null };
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
      case "MERCHANT": { const k = normalizeMerchant(r.value); hit = (!!m && m === k) || (!!c.merchantKey && c.merchantKey === k); break; }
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

/**
 * Supplier recognition: "this supplier always goes in this category", learned from the organisation's own history.
 * Evidence = the supplier's expenses whose category a human set (correction, weight 2) or confirmed (manual validation, weight 1).
 * A learned rule exists only while the history is consistent; an ambiguous supplier is left to the AI.
 */
export const LEARN = { window: 30, minShare: 0.75 } as const;
export type CategoryEvidence = { categoryId: string; manual: boolean };

export function decideMerchantCategory(evidence: CategoryEvidence[]): { categoryId: string; share: number; corrections: number } | null {
  const votes = new Map<string, { w: number; corrections: number }>();
  let total = 0;
  for (const e of evidence.slice(0, LEARN.window)) {
    const w = e.manual ? 2 : 1;
    const v = votes.get(e.categoryId) ?? { w: 0, corrections: 0 };
    v.w += w; if (e.manual) v.corrections++;
    votes.set(e.categoryId, v);
    total += w;
  }
  let best: [string, { w: number; corrections: number }] | null = null;
  for (const entry of votes) if (!best || entry[1].w > best[1].w) best = entry;
  if (!best || !best[1].corrections) return null; // learned from corrections only, never from AI guesses alone
  const share = best[1].w / total;
  return share >= LEARN.minShare ? { categoryId: best[0], share, corrections: best[1].corrections } : null;
}

/**
 * Recomputes the learned category rule of one supplier. Never touches a rule the user wrote, nor a learned rule the user switched off.
 * Returns what happened, for the backfill report.
 */
export async function learnMerchantCategory(orgId: string, merchantId: string | null): Promise<"created" | "updated" | "removed" | "unchanged" | "skipped"> {
  if (!merchantId) return "skipped";
  const merchant = await db.merchant.findFirst({ where: { id: merchantId, organizationId: orgId } });
  if (!merchant) return "skipped";
  const target = merchant.mergedIntoId ? await db.merchant.findUniqueOrThrow({ where: { id: merchant.mergedIntoId } }) : merchant;
  const key = target.normalizedName;
  const rules = (await db.classificationRule.findMany({ where: { organizationId: orgId, field: "MERCHANT" } })).filter((r) => normalizeMerchant(r.value) === key);
  if (rules.some((r) => !r.isLearned)) return "skipped"; // the user's own rule wins
  const learned = rules.find((r) => r.isLearned);
  if (learned && !learned.isActive) return "skipped"; // switched off by the user: respected

  const merged = await db.merchant.findMany({ where: { organizationId: orgId, mergedIntoId: target.id }, select: { id: true } });
  const rows = await db.expense.findMany({
    where: {
      organizationId: orgId, deletedAt: null, categoryId: { not: null },
      merchantId: { in: [target.id, ...merged.map((m) => m.id)] },
      OR: [{ classificationSource: "manual" }, { validationStatus: "MANUALLY_VALIDATED" }],
    },
    select: { categoryId: true, classificationSource: true },
    orderBy: { updatedAt: "desc" },
    take: LEARN.window,
  });
  const decision = decideMerchantCategory(rows.map((r) => ({ categoryId: r.categoryId!, manual: r.classificationSource === "manual" })));

  if (!decision) {
    if (!learned) return "unchanged";
    await db.classificationRule.delete({ where: { id: learned.id } }); // system-generated rule; the supplier became ambiguous
    return "removed";
  }
  if (learned) {
    if (learned.categoryId === decision.categoryId) return "unchanged";
    await db.classificationRule.update({ where: { id: learned.id }, data: { categoryId: decision.categoryId } });
    return "updated";
  }
  await db.classificationRule.create({
    data: { organizationId: orgId, name: `Appris : ${target.name}`, field: "MERCHANT", value: target.name, categoryId: decision.categoryId, isLearned: true, priority: 500 },
  });
  return "created";
}

/** Called after every manual category change. */
export async function learnFromCorrection(orgId: string, merchantId: string | null) {
  await learnMerchantCategory(orgId, merchantId).catch((e) => console.error("[learn] merchant category", (e as Error).message));
}
