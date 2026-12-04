"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { db } from "../db";
import { requireContext, HttpError, canWriteExpense } from "../tenancy";
import { action } from "../api";
import { audit } from "../audit";
import { updateExpense, validateExpense, createManualExpense, type ExpensePatch } from "./service";
import { learnFromCorrection } from "./rules";
import { assertUsable } from "../payment-methods";
import { deleteWithConsequences, previewDeletion } from "../documents/delete";
import type { Prisma } from "@/generated/prisma/client";

/** Accepts a decimal comma ("123,45") as well as a dot; spaces (thousand separators) are ignored. */
const normAmount = (v: unknown) => (typeof v === "string" ? v.trim().replace(/[\s\u00a0\u202f]/g, "").replace(",", ".") : v);
const amount = z.preprocess(normAmount, z.string().regex(/^-?\d+(\.\d{1,4})?$/, "Montant invalide (ex. : 123,45)"));
const nullableAmount = z.preprocess((v) => (v === "" ? null : normAmount(v)), z.string().regex(/^-?\d+(\.\d{1,4})?$/, "Montant invalide (ex. : 123,45)").nullable());
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const id = z.string().uuid();

const Patch = z.object({
  merchantName: z.string().trim().max(120).nullable(),
  description: z.string().trim().max(500).nullable(),
  transactionDate: date,
  invoiceNumber: z.string().trim().max(80).nullable(),
  currency: z.string().regex(/^[A-Z]{3}$/),
  total: amount,
  subtotal: nullableAmount,
  taxTotal: nullableAmount,
  serviceCharge: nullableAmount,
  tip: nullableAmount,
  categoryId: id.nullable(),
  subcategoryId: id.nullable(),
  projectId: id.nullable(),
  costCenterId: id.nullable(),
  accountCode: z.string().max(40).nullable(),
  paymentType: z.string().max(40).nullable(),
  paymentMethodId: id.nullable(),
  isPersonal: z.boolean(),
  isCompanyPaid: z.boolean(),
  notes: z.string().max(4000).nullable(),
  manualRate: z.preprocess(normAmount, z.string().regex(/^\d+(\.\d{1,10})?$/, "Taux invalide (ex. : 8,4231)").nullable()),
  bankDebitAmount: nullableAmount,
  bankFees: nullableAmount,
}).partial();

async function loadWritable(expenseId: string) {
  const ctx = await requireContext("expense:write:own");
  const e = await db.expense.findFirst({ where: { id: id.parse(expenseId), organizationId: ctx.orgId, deletedAt: null } });
  if (!e) throw new HttpError(404, "Dépense introuvable");
  if (!canWriteExpense(ctx, e.ownerId)) throw new HttpError(403, "Vous ne pouvez pas modifier cette dépense");
  return { ctx, e };
}

export async function saveExpense(expenseId: string, patch: ExpensePatch) {
  return action(async () => {
    const { ctx, e } = await loadWritable(expenseId);
    const p = Patch.parse(patch);
    if (e.status === "VALIDATED" && (p.total || p.currency || p.transactionDate || p.manualRate || p.bankDebitAmount))
      throw new Error("Cette dépense est validée — rouvrez-la avant de modifier les montants ou les dates");
    for (const k of ["categoryId", "subcategoryId", "projectId", "costCenterId"] as const) {
      const v = p[k];
      if (!v) continue;
      const model = k === "projectId" ? db.project : k === "costCenterId" ? db.costCenter : db.category;
      const ok = await (model as unknown as { count: (a: { where: { id: string; organizationId: string } }) => Promise<number> }).count({ where: { id: v, organizationId: ctx.orgId } });
      if (!ok) throw new HttpError(400, "Référence invalide");
    }
    const updated = await updateExpense(ctx.orgId, ctx.userId, e.id, p);
    revalidatePath(`/expenses/${e.id}`);
    return { learnedCard: updated.learnedCard };
  }, "Enregistré");
}

export async function validateOne(expenseId: string) {
  return action(async () => {
    const { ctx, e } = await loadWritable(expenseId);
    await validateExpense(ctx.orgId, ctx.userId, e.id);
    await audit({ orgId: ctx.orgId, userId: ctx.userId, action: "expense.validate", entityType: "Expense", entityId: e.id });
    revalidatePath(`/expenses/${e.id}`);
  }, "Dépense validée");
}

export async function unvalidate(expenseId: string) {
  return action(async () => {
    const { ctx, e } = await loadWritable(expenseId);
    if (!ctx.can("expense:write:all") && e.reimbursementStatus !== "PENDING" && e.reimbursementStatus !== "NOT_REIMBURSABLE") throw new Error("Cette dépense est déjà dans un circuit de note de frais");
    await db.expense.update({ where: { id: e.id }, data: { status: "READY", validationStatus: "REVIEW_REQUIRED", fxLocked: false, validatedAt: null, revisions: { create: { source: "user", userId: ctx.userId, changes: { status: { from: "VALIDATED", to: "READY" } } } } } });
    await audit({ orgId: ctx.orgId, userId: ctx.userId, action: "expense.unvalidate", entityType: "Expense", entityId: e.id });
    revalidatePath(`/expenses/${e.id}`);
  }, "Dépense rouverte");
}

export async function previewExpenseDeletion(expenseId: string) {
  return action(async () => previewDeletion(await requireContext("expense:write:own"), { expenseIds: [id.parse(expenseId)] }));
}

export async function deleteExpense(expenseId: string, confirmValidated = false) {
  return action(async () => {
    const ctx = await requireContext("expense:write:own");
    await deleteWithConsequences(ctx, { expenseIds: [id.parse(expenseId)] }, { confirmValidated });
    revalidatePath("/expenses");
    revalidatePath("/inbox");
    revalidatePath("/reports", "layout");
  }, "Dépense et documents supprimés");
}

export async function addComment(expenseId: string, body: string) {
  return action(async () => {
    const ctx = await requireContext("expense:read:own");
    const e = await db.expense.findFirst({ where: { id: id.parse(expenseId), organizationId: ctx.orgId } });
    if (!e || (!ctx.can("expense:read:all") && e.ownerId !== ctx.userId)) throw new HttpError(404, "Introuvable");
    const text = z.string().trim().min(1).max(2000).parse(body);
    await db.expenseComment.create({ data: { expenseId: e.id, userId: ctx.userId, body: text } });
    if (e.ownerId !== ctx.userId) await db.notification.create({ data: { organizationId: ctx.orgId, userId: e.ownerId, type: "comment", title: `Nouveau commentaire sur EXP-${String(e.number).padStart(6, "0")}`, body: text.slice(0, 140), href: `/expenses/${e.id}` } });
    revalidatePath(`/expenses/${e.id}`);
  });
}

export async function setTags(expenseId: string, tagNames: string[]) {
  return action(async () => {
    const { ctx, e } = await loadWritable(expenseId);
    const names = z.array(z.string().trim().min(1).max(40)).max(20).parse(tagNames);
    const tags = await Promise.all(names.map((name) => db.tag.upsert({ where: { organizationId_name: { organizationId: ctx.orgId, name } }, create: { organizationId: ctx.orgId, name }, update: {} })));
    await db.$transaction([db.expenseTag.deleteMany({ where: { expenseId: e.id } }), db.expenseTag.createMany({ data: tags.map((t) => ({ expenseId: e.id, tagId: t.id })) })]);
    revalidatePath(`/expenses/${e.id}`);
  });
}

const Bulk = z.object({ categoryId: id.nullable().optional(), projectId: id.nullable().optional(), paymentMethodId: id.nullable().optional(), isPersonal: z.boolean().optional(), isCompanyPaid: z.boolean().optional(), validate: z.boolean().optional() });

export async function bulkUpdate(ids: string[], patch: z.infer<typeof Bulk>) {
  return action(async () => {
    const ctx = await requireContext("expense:write:own");
    const list = z.array(id).min(1).max(500).parse(ids);
    const p = Bulk.parse(patch);
    const rows = await db.expense.findMany({ where: { id: { in: list }, organizationId: ctx.orgId, deletedAt: null } });
    let n = 0, skipped = 0;
    for (const e of rows) {
      if (!canWriteExpense(ctx, e.ownerId)) continue;
      const { validate, ...fields } = p;
      if (Object.keys(fields).length && e.status !== "VALIDATED") {
        // one expense the method cannot apply to (someone else's personal card) never blocks the others
        try { await updateExpense(ctx.orgId, ctx.userId, e.id, fields); n++; } catch { skipped++; }
      }
      else if (Object.keys(fields).length && ("categoryId" in fields || "projectId" in fields || "paymentMethodId" in fields)) {
        // Classification changes are allowed on validated expenses (amounts and "paid by" stay frozen).
        if (fields.paymentMethodId) { try { await assertUsable(ctx.orgId, fields.paymentMethodId, e.ownerId); } catch { skipped++; continue; } }
        await db.expense.update({ where: { id: e.id }, data: { ...("categoryId" in fields ? { categoryId: fields.categoryId, classificationSource: "manual" } : {}), ...("projectId" in fields ? { projectId: fields.projectId } : {}), ...("paymentMethodId" in fields ? { paymentMethodId: fields.paymentMethodId, paymentMethodSource: fields.paymentMethodId ? "manual" : null } : {}), revisions: { create: { source: "user", userId: ctx.userId, changes: fields as Prisma.InputJsonValue } } } });
        if ("categoryId" in fields) await learnFromCorrection(ctx.orgId, e.merchantId);
        n++;
      }
      if (validate) { try { await validateExpense(ctx.orgId, ctx.userId, e.id); n++; } catch {} }
    }
    await audit({ orgId: ctx.orgId, userId: ctx.userId, action: "expense.bulk_update", metadata: { count: list.length, patch: p } });
    revalidatePath("/expenses");
    if (skipped && !n) throw new Error("Ce moyen de paiement ne peut pas être appliqué à ces dépenses (carte personnelle d'un autre membre)");
    return n;
  }, "Mis à jour");
}

export async function saveFilter(name: string, query: string) {
  return action(async () => {
    const ctx = await requireContext();
    const f = await db.savedFilter.create({ data: { organizationId: ctx.orgId, userId: ctx.userId, name: z.string().trim().min(1).max(60).parse(name), query: { qs: z.string().max(2000).parse(query) } } });
    revalidatePath("/expenses");
    return f.id;
  }, "Filtre enregistré");
}

export async function deleteFilter(filterId: string) {
  return action(async () => {
    const ctx = await requireContext();
    await db.savedFilter.deleteMany({ where: { id: id.parse(filterId), userId: ctx.userId, organizationId: ctx.orgId } });
    revalidatePath("/expenses");
  });
}

const Manual = z.object({ merchantName: z.string().trim().min(1).max(120), transactionDate: date, currency: z.string().regex(/^[A-Z]{3}$/), total: amount, categoryId: id.nullable().optional(), description: z.string().max(500).nullable().optional(), isPersonal: z.boolean().optional(), documentId: id.nullable().optional() });

export async function createManual(input: z.infer<typeof Manual>) {
  return action(async () => {
    const ctx = await requireContext("expense:write:own");
    const p = Manual.parse(input);
    if (p.documentId && !(await db.document.count({ where: { id: p.documentId, organizationId: ctx.orgId } }))) throw new HttpError(400, "Document invalide");
    const e = await createManualExpense(ctx.orgId, ctx.userId, p);
    await audit({ orgId: ctx.orgId, userId: ctx.userId, action: "expense.create_manual", entityType: "Expense", entityId: e.id });
    return e.id;
  }, "Dépense créée");
}
