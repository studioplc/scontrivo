import "server-only";
import { db } from "./db";
import { isCardType, resolvePaymentMethod, type PmSource } from "@/lib/payment-methods";

/** Methods a member can use: the organisation's shared ones + their own personal ones (archived excluded). */
export function usableMethods(orgId: string, ownerId: string, opts: { includeArchived?: boolean } = {}) {
  return db.paymentMethod.findMany({
    where: { organizationId: orgId, OR: [{ ownerId: null }, { ownerId }], ...(opts.includeArchived ? {} : { archived: false }) },
    orderBy: [{ archived: "asc" }, { ownerId: { sort: "desc", nulls: "last" } }, { label: "asc" }],
  });
}

/** Can this method be put on an expense owned by `expenseOwnerId`? (shared, or personal to that owner) */
export async function assertUsable(orgId: string, methodId: string, expenseOwnerId: string) {
  const m = await db.paymentMethod.findFirst({ where: { id: methodId, organizationId: orgId, OR: [{ ownerId: null }, { ownerId: expenseOwnerId }] } });
  if (!m) throw new Error("Ce moyen de paiement n'est pas disponible pour cette dépense");
  return m;
}

/** Fields to write on a new expense: method, how it was found, and "paid by the company" when the method says so. */
export async function autoPaymentFields(orgId: string, ownerId: string, receipt: { cardLast4: string | null; paymentType: string | null }) {
  const [methods, member] = await Promise.all([
    usableMethods(orgId, ownerId),
    db.organizationMember.findUnique({ where: { organizationId_userId: { organizationId: orgId, userId: ownerId } }, select: { defaultPaymentMethodId: true } }),
  ]);
  const hit = resolvePaymentMethod(receipt, methods, { ownerId, defaultId: member?.defaultPaymentMethodId });
  if (!hit) return null;
  const m = methods.find((x) => x.id === hit.id)!;
  return { paymentMethodId: m.id, paymentMethodSource: hit.source as PmSource, isCompanyPaid: m.isCompanyPaid };
}

/**
 * Learning: the user put a card without known digits on a receipt that shows the last 4 digits → the card gets them,
 * so the next receipts paid with it are recognised. Only when no other usable method already has those digits.
 */
export async function learnCardDigits(orgId: string, ownerId: string, methodId: string, cardLast4: string | null) {
  if (!cardLast4 || !/^\d{4}$/.test(cardLast4)) return null;
  const m = await db.paymentMethod.findFirst({ where: { id: methodId, organizationId: orgId } });
  if (!m || m.last4 || !isCardType(m.type)) return null;
  const taken = await db.paymentMethod.count({ where: { organizationId: orgId, last4: cardLast4, OR: [{ ownerId: null }, { ownerId }] } });
  if (taken) return null;
  await db.paymentMethod.update({ where: { id: m.id }, data: { last4: cardLast4 } });
  return { label: m.label, last4: cardLast4 };
}

/** Expenses without a payment method whose receipt shows this card's last 4 digits (catch-up after adding a card). */
export function pastByCardWhere(m: { organizationId: string; ownerId: string | null; last4: string | null }) {
  return {
    organizationId: m.organizationId,
    deletedAt: null,
    paymentMethodId: null,
    cardLast4: m.last4 ?? "____",
    ...(m.ownerId ? { ownerId: m.ownerId } : {}),
  };
}
