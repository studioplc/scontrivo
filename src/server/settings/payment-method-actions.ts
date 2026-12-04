"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "../db";
import { action } from "../api";
import { audit } from "../audit";
import { requireContext } from "../tenancy";
import { pastByCardWhere } from "../payment-methods";
import { PM_COLORS, PM_NETWORKS, PM_TYPES, isCardType } from "@/lib/payment-methods";

const Input = z.object({
  id: z.string().uuid().optional(),
  scope: z.enum(["personal", "shared"]),
  label: z.string().trim().min(1, "Donnez un nom à ce moyen de paiement").max(60),
  type: z.enum(PM_TYPES),
  network: z.enum(PM_NETWORKS).nullable().optional(),
  last4: z.string().trim().regex(/^\d{4}$/, "Uniquement les 4 derniers chiffres").or(z.literal("")).nullable().optional().transform((x) => x || null),
  isCompanyPaid: z.boolean(),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/).default(PM_COLORS[0]),
  archived: z.boolean().default(false),
  makeDefault: z.boolean().default(false),
});

/** Personal methods: their owner. Shared methods: whoever manages the organisation's reference lists. */
async function editable(id: string | undefined, scope: "personal" | "shared") {
  const ctx = await requireContext(scope === "shared" ? "categories:manage" : "expense:write:own");
  if (!id) return { ctx, current: null };
  const current = await db.paymentMethod.findFirst({ where: { id, organizationId: ctx.orgId } });
  if (!current) throw new Error("Moyen de paiement introuvable");
  if (current.ownerId ? current.ownerId !== ctx.userId : !ctx.can("categories:manage")) throw new Error("Vous ne pouvez pas modifier ce moyen de paiement");
  return { ctx, current };
}

export async function savePaymentMethod(input: z.input<typeof Input>) {
  return action(async () => {
    const v = Input.parse(input);
    const { ctx, current } = await editable(v.id, v.scope);
    const ownerId = current ? current.ownerId : v.scope === "personal" ? ctx.userId : null;
    const card = isCardType(v.type);
    const dup = await db.paymentMethod.findFirst({ where: { organizationId: ctx.orgId, ownerId, label: { equals: v.label, mode: "insensitive" }, ...(current ? { id: { not: current.id } } : {}) } });
    if (dup) throw new Error("Vous avez déjà un moyen de paiement portant ce nom");
    // Same last 4 digits on two cards a member can use = ambiguous recognition: refused.
    // Personal card: vs the shared cards and the owner's own; shared card: vs every card of the organisation.
    if (card && v.last4 && !v.archived) {
      const clash = await db.paymentMethod.findFirst({
        where: { organizationId: ctx.orgId, last4: v.last4, archived: false, ...(current ? { id: { not: current.id } } : {}), ...(ownerId ? { OR: [{ ownerId: null }, { ownerId }] } : {}) },
        select: { label: true, ownerId: true },
      });
      if (clash) throw new Error(`« ${clash.ownerId && clash.ownerId !== ctx.userId ? "Une carte personnelle d'un membre" : clash.label} » se termine déjà par ${v.last4} : vérifiez les 4 derniers chiffres`);
    }
    const data = { label: v.label, type: v.type, network: card ? v.network ?? null : null, last4: card ? v.last4 : null, isCompanyPaid: v.isCompanyPaid, color: v.color, archived: v.archived };
    const m = current
      ? await db.paymentMethod.update({ where: { id: current.id }, data })
      : await db.paymentMethod.create({ data: { ...data, organizationId: ctx.orgId, ownerId } });
    if (v.makeDefault && !m.archived) await db.organizationMember.update({ where: { organizationId_userId: { organizationId: ctx.orgId, userId: ctx.userId } }, data: { defaultPaymentMethodId: m.id } });
    if (m.archived) await db.organizationMember.updateMany({ where: { organizationId: ctx.orgId, defaultPaymentMethodId: m.id }, data: { defaultPaymentMethodId: null } });
    await audit({ orgId: ctx.orgId, userId: ctx.userId, action: `paymentMethod.${current ? "updated" : "created"}`, entityType: "PaymentMethod", entityId: m.id });
    revalidatePath("/settings/payment-methods");
    // receipts already imported that show this card's digits and have no payment method yet
    const pending = m.last4 && !m.archived ? await db.expense.count({ where: pastByCardWhere(m) }) : 0;
    return { id: m.id, pending };
  }, "Moyen de paiement enregistré");
}

/** Deletes an unused method; a method already used by expenses is archived instead (history and stats stay intact). */
export async function deletePaymentMethod(id: string) {
  return action(async () => {
    const m = await db.paymentMethod.findUnique({ where: { id: z.string().uuid().parse(id) } });
    if (!m) throw new Error("Moyen de paiement introuvable");
    const { ctx } = await editable(m.id, m.ownerId ? "personal" : "shared");
    const used = await db.expense.count({ where: { paymentMethodId: m.id } });
    if (used) await db.paymentMethod.update({ where: { id: m.id }, data: { archived: true } });
    else await db.paymentMethod.delete({ where: { id: m.id } });
    await db.organizationMember.updateMany({ where: { organizationId: ctx.orgId, defaultPaymentMethodId: m.id }, data: { defaultPaymentMethodId: null } });
    await audit({ orgId: ctx.orgId, userId: ctx.userId, action: used ? "paymentMethod.archived" : "paymentMethod.deleted", entityType: "PaymentMethod", entityId: m.id });
    revalidatePath("/settings/payment-methods");
    return used ? "archived" : "deleted";
  });
}

export async function setDefaultPaymentMethod(id: string | null) {
  return action(async () => {
    const ctx = await requireContext("expense:write:own");
    if (id) {
      const ok = await db.paymentMethod.count({ where: { id, organizationId: ctx.orgId, archived: false, OR: [{ ownerId: null }, { ownerId: ctx.userId }] } });
      if (!ok) throw new Error("Moyen de paiement introuvable");
    }
    await db.organizationMember.update({ where: { organizationId_userId: { organizationId: ctx.orgId, userId: ctx.userId } }, data: { defaultPaymentMethodId: id } });
    revalidatePath("/settings/payment-methods");
  }, id ? "Moyen de paiement par défaut enregistré" : "Plus de moyen de paiement par défaut");
}

/**
 * Catch-up: puts this card on past expenses that have no payment method yet and whose receipt shows its last 4 digits.
 * Personal card: only its owner's expenses. "Paid by the company" follows the card on expenses not validated yet.
 */
export async function assignPastByCard(id: string) {
  return action(async () => {
    const m = await db.paymentMethod.findUnique({ where: { id: z.string().uuid().parse(id) } });
    if (!m || !m.last4) throw new Error("Ce moyen de paiement n'a pas de numéro de carte");
    const { ctx } = await editable(m.id, m.ownerId ? "personal" : "shared");
    const where = pastByCardWhere(m);
    const { count } = await db.expense.updateMany({ where, data: { paymentMethodId: m.id, paymentMethodSource: "card" } });
    if (m.isCompanyPaid)
      await db.expense.updateMany({ where: { organizationId: m.organizationId, paymentMethodId: m.id, paymentMethodSource: "card", status: { not: "VALIDATED" }, isCompanyPaid: false, reimbursementStatus: "PENDING" }, data: { isCompanyPaid: true, reimbursementStatus: "NOT_REIMBURSABLE" } });
    await audit({ orgId: ctx.orgId, userId: ctx.userId, action: "paymentMethod.assigned_past", entityType: "PaymentMethod", entityId: m.id, metadata: { count } });
    revalidatePath("/settings/payment-methods");
    revalidatePath("/expenses");
    return count;
  }, "Dépenses associées");
}
