import "server-only";
import { db } from "../db";
import { convert } from "../fx";
import { normalizeMerchant, resolveMerchant } from "./merchants";
import { applyRules, learnFromCorrection } from "./rules";
import { assertUsable, autoPaymentFields, learnCardDigits } from "../payment-methods";
import { detectDuplicates } from "./duplicates";
import { dec } from "@/lib/money";
import type { Extraction } from "../ai/schema";
import type { Prisma } from "@/generated/prisma/client";
import type { AnalysisStatus } from "@/generated/prisma/enums";

export async function nextNumber(tx: Prisma.TransactionClient, orgId: string, kind: "expense" | "report") {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${orgId + kind}))`;
  const agg = kind === "expense"
    ? await tx.expense.aggregate({ where: { organizationId: orgId }, _max: { number: true } })
    : await tx.expenseReport.aggregate({ where: { organizationId: orgId }, _max: { number: true } });
  return (agg._max.number ?? 0) + 1;
}

export const expenseRef = (n: number) => `EXP-${String(n).padStart(6, "0")}`;
export const reportRef = (n: number) => `RPT-${String(n).padStart(5, "0")}`;

/** The default "personal" category is named "Personal" in older organisations and "Dépenses personnelles" in new ones. */
const isPersonalCategory = (name?: string | null) => !!name && ["personal", "dépenses personnelles", "personnel"].includes(name.trim().toLowerCase());

function buildSearchText(p: { merchantName?: string | null; description?: string | null; invoiceNumber?: string | null; notes?: string | null; lineItems?: string[]; currency?: string; total?: string }) {
  return [p.merchantName, p.description, p.invoiceNumber, p.notes, p.currency, p.total, ...(p.lineItems ?? [])].filter(Boolean).join(" ").toLowerCase().slice(0, 4000);
}

/** Fields the AI may fill. Any field listed in expense.manualOverrides is never overwritten. */
const AI_FIELDS = ["merchantName", "merchantId", "documentType", "invoiceNumber", "receiptNumber", "description", "transactionDate", "transactionTime", "dueDate", "country", "language", "currency", "subtotal", "taxTotal", "serviceCharge", "tip", "discount", "total", "taxBreakdown", "paymentType", "cardLast4", "categoryId", "subcategoryId"] as const;

export async function upsertExpenseFromExtraction(opts: {
  orgId: string;
  documentId: string;
  ownerId: string;
  extraction: Extraction;
  reviewRequired: boolean;
  gmailSender?: string | null;
  /** Settings › Traitement & automatisation. Explicit user rules always apply; when off, no AI / learned category is proposed. */
  autoCategorize?: boolean;
  duplicateDetection?: boolean;
}) {
  const { orgId, extraction: x } = opts;
  const org = await db.organization.findUniqueOrThrow({ where: { id: orgId } });
  const doc = await db.document.findUniqueOrThrow({ where: { id: opts.documentId } });
  const t = x.transaction;
  const currency = (t.currency ?? org.baseCurrency).toUpperCase();
  const date = t.date && !isNaN(Date.parse(t.date)) ? new Date(`${t.date}T00:00:00Z`) : doc.createdAt;
  const total = t.total ?? "0";

  const merchant = x.merchant.name
    ? await resolveMerchant(orgId, x.merchant.name, { country: x.merchant.country, address: x.merchant.address, phone: x.merchant.phone, taxId: x.merchant.tax_id, legalName: x.merchant.legal_name })
    : null;

  // Classification priority: explicit rule > learned rule > merchant default > AI suggestion
  const rule = await applyRules(orgId, { merchantName: x.merchant.name, merchantKey: merchant?.normalizedName, description: x.classification.description, gmailSender: opts.gmailSender, currency, total });
  const cats = await db.category.findMany({ where: { organizationId: orgId, archived: false } });
  const aiCat = cats.find((c) => !c.parentId && c.name.toLowerCase() === x.classification.category.toLowerCase());
  const aiSub = x.classification.subcategory ? cats.find((c) => c.parentId === aiCat?.id && c.name.toLowerCase() === x.classification.subcategory!.toLowerCase()) : undefined;
  const auto = opts.autoCategorize !== false;
  const explicit = rule?.categoryId && (rule.source === "rule" || auto) ? rule : null;
  const categoryId = explicit?.categoryId ?? (auto ? merchant?.defaultCategoryId ?? aiCat?.id ?? null : null);
  const classificationSource = explicit?.categoryId ? explicit.source : !auto ? null : merchant?.defaultCategoryId ? "merchant" : aiCat ? "ai" : null;

  const fx = await convert({ amount: total, from: currency, to: org.baseCurrency, date });

  const data = {
    merchantName: x.merchant.name,
    merchantId: merchant?.id ?? null,
    documentType: x.document_type,
    invoiceNumber: t.invoice_number,
    receiptNumber: t.receipt_number,
    description: x.classification.description,
    transactionDate: date,
    transactionTime: t.time && /^\d{2}:\d{2}$/.test(t.time) ? t.time : null,
    dueDate: t.due_date && !isNaN(Date.parse(t.due_date)) ? new Date(`${t.due_date}T00:00:00Z`) : null,
    country: x.merchant.country?.slice(0, 2).toUpperCase() ?? null,
    language: x.language?.slice(0, 10) ?? null,
    currency,
    subtotal: t.subtotal,
    taxTotal: t.tax_total,
    serviceCharge: t.service_charge,
    tip: t.tip,
    discount: t.discount,
    total,
    taxBreakdown: x.tax_breakdown as unknown as Prisma.InputJsonValue,
    paymentType: t.payment_method,
    cardLast4: t.card_last_four && /^\d{4}$/.test(t.card_last_four) ? t.card_last_four : null,
    categoryId,
    subcategoryId: explicit?.categoryId || !auto ? null : aiSub?.id ?? null,
  };

  const status: AnalysisStatus = opts.reviewRequired ? "NEEDS_REVIEW" : "READY";
  // Payment method: last 4 digits on the receipt → payment type → the owner's default (never a guess between two).
  const pay = await autoPaymentFields(orgId, opts.ownerId, { cardLast4: data.cardLast4, paymentType: data.paymentType }).catch(() => null);
  const searchText = buildSearchText({ ...data, total, lineItems: x.line_items.map((l) => l.description) });

  const expense = await db.$transaction(async (tx) => {
    if (doc.expenseId) {
      // Re-analysis: respect manual corrections and validated/locked values.
      const existing = await tx.expense.findUniqueOrThrow({ where: { id: doc.expenseId } });
      const patch: Record<string, unknown> = {};
      const changes: Record<string, { from: unknown; to: unknown }> = {};
      for (const f of AI_FIELDS) {
        if (existing.manualOverrides.includes(f)) continue;
        if (existing.status === "VALIDATED") continue;
        const to = (data as Record<string, unknown>)[f];
        const from = (existing as Record<string, unknown>)[f];
        if (String(from ?? "") !== String(to ?? "")) { patch[f] = to; changes[f] = { from: from?.toString() ?? null, to: to?.toString() ?? null }; }
      }
      if (pay && !existing.paymentMethodId && existing.status !== "VALIDATED" && !existing.manualOverrides.includes("paymentMethodId")) {
        Object.assign(patch, { paymentMethodId: pay.paymentMethodId, paymentMethodSource: pay.paymentMethodSource });
        changes.paymentMethodId = { from: null, to: pay.paymentMethodId };
      }
      if (!existing.fxLocked && existing.status !== "VALIDATED") Object.assign(patch, { baseCurrency: org.baseCurrency, baseAmount: fx.baseAmount.toString(), fxRate: fx.fxRate?.toString() ?? null, fxRateDate: fx.fxRateDate, fxSource: fx.fxSource, conversionMode: fx.conversionMode });
      const updated = await tx.expense.update({ where: { id: existing.id }, data: { ...patch, status: existing.status === "VALIDATED" ? "VALIDATED" : status, searchText } });
      if (Object.keys(changes).length) await tx.expenseRevision.create({ data: { expenseId: existing.id, source: "ai", changes: changes as Prisma.InputJsonValue } });
      return updated;
    }
    const number = await nextNumber(tx, orgId, "expense");
    const created = await tx.expense.create({
      data: {
        ...data,
        number,
        organizationId: orgId,
        ownerId: opts.ownerId,
        status,
        classificationSource,
        projectId: rule?.projectId ?? null,
        isPersonal: rule?.isPersonal ?? isPersonalCategory(x.classification.category),
        paymentMethodId: pay?.paymentMethodId ?? null,
        paymentMethodSource: pay?.paymentMethodSource ?? null,
        isCompanyPaid: pay?.isCompanyPaid ?? false,
        reimbursementStatus: rule?.isPersonal || isPersonalCategory(x.classification.category) || pay?.isCompanyPaid ? "NOT_REIMBURSABLE" : "PENDING",
        baseCurrency: org.baseCurrency,
        baseAmount: fx.baseAmount.toString(),
        fxRate: fx.fxRate?.toString() ?? null,
        fxRateDate: fx.fxRateDate,
        fxSource: fx.fxSource,
        conversionMode: fx.conversionMode,
        searchText,
        lineItems: {
          create: x.line_items.slice(0, 200).map((l, i) => ({
            position: i,
            description: l.description.slice(0, 500),
            quantity: l.quantity && /^-?\d+(\.\d+)?$/.test(l.quantity) ? l.quantity : null,
            unitPrice: l.unit_price,
            amount: l.amount,
          })),
        },
        tags: rule?.tagIds?.length ? { create: rule.tagIds.map((tagId) => ({ tagId })) } : undefined,
        revisions: { create: { source: "ai", changes: { created: { from: null, to: "Extraction par l'IA" } } } },
      },
    });
    await tx.document.update({ where: { id: doc.id }, data: { expenseId: created.id } });
    return created;
  });

  // Duplicate candidates are recorded here; the validation engine decides what they mean (src/server/automation).
  const dups = opts.duplicateDetection === false ? [] : await detectDuplicates(orgId, expense.id);
  return { expense, duplicates: dups, fxError: "error" in fx ? fx.error : undefined };
}

export type ExpensePatch = Partial<{
  merchantName: string | null;
  description: string | null;
  transactionDate: string;
  invoiceNumber: string | null;
  currency: string;
  total: string;
  subtotal: string | null;
  taxTotal: string | null;
  serviceCharge: string | null;
  tip: string | null;
  categoryId: string | null;
  subcategoryId: string | null;
  projectId: string | null;
  costCenterId: string | null;
  accountCode: string | null;
  paymentType: string | null;
  paymentMethodId: string | null;
  isPersonal: boolean;
  isCompanyPaid: boolean;
  notes: string | null;
  manualRate: string | null;
  bankDebitAmount: string | null;
  bankFees: string | null;
}>;

/** Manual edit: records a revision, marks fields as user-owned, recomputes FX unless locked, learns rules. */
export async function updateExpense(orgId: string, userId: string, id: string, patch: ExpensePatch) {
  const e = await db.expense.findFirstOrThrow({ where: { id, organizationId: orgId } });
  const data: Record<string, unknown> = {};
  const changes: Record<string, { from: unknown; to: unknown }> = {};
  const set = (k: string, v: unknown, cur: unknown) => {
    if (String(cur ?? "") === String(v ?? "")) return;
    data[k] = v;
    changes[k] = { from: cur?.toString() ?? null, to: v?.toString() ?? null };
  };
  for (const [k, v] of Object.entries(patch)) {
    if (["manualRate", "bankDebitAmount"].includes(k)) continue;
    if (k === "transactionDate") set(k, new Date(`${v}T00:00:00Z`), e.transactionDate.toISOString().slice(0, 10) === v ? v : e.transactionDate);
    else set(k, v, (e as Record<string, unknown>)[k]);
  }
  let learnedCard: { label: string; last4: string } | null = null;
  if ("paymentMethodId" in data) {
    data.paymentMethodSource = data.paymentMethodId ? "manual" : null;
    if (data.paymentMethodId) {
      const m = await assertUsable(orgId, data.paymentMethodId as string, e.ownerId);
      // the method decides who paid, unless the user sets it explicitly in the same edit
      if (!("isCompanyPaid" in patch) && m.isCompanyPaid !== e.isCompanyPaid) set("isCompanyPaid", m.isCompanyPaid, e.isCompanyPaid);
      learnedCard = await learnCardDigits(orgId, e.ownerId, m.id, e.cardLast4);
    }
  }
  if (patch.merchantName && patch.merchantName !== e.merchantName) {
    const m = await resolveMerchant(orgId, patch.merchantName);
    data.merchantId = m.id;
  }
  if ("isPersonal" in data || "isCompanyPaid" in data) {
    const personal = (data.isPersonal as boolean | undefined) ?? e.isPersonal;
    const company = (data.isCompanyPaid as boolean | undefined) ?? e.isCompanyPaid;
    if (personal || company) data.reimbursementStatus = "NOT_REIMBURSABLE";
    else if (e.reimbursementStatus === "NOT_REIMBURSABLE") data.reimbursementStatus = "PENDING";
  }

  const needsFx = !e.fxLocked && (data.total !== undefined || data.currency !== undefined || data.transactionDate !== undefined || patch.manualRate !== undefined || patch.bankDebitAmount !== undefined);
  if (needsFx) {
    const fx = await convert({
      amount: (data.total as string) ?? e.total.toString(),
      from: (data.currency as string) ?? e.currency,
      to: e.baseCurrency,
      date: (data.transactionDate as Date) ?? e.transactionDate,
      manualRate: patch.manualRate,
      bankDebitAmount: patch.bankDebitAmount,
    });
    Object.assign(data, { baseAmount: fx.baseAmount.toString(), fxRate: fx.fxRate?.toString() ?? null, fxRateDate: fx.fxRateDate, fxSource: fx.fxSource, conversionMode: fx.conversionMode, bankDebitAmount: patch.bankDebitAmount ?? e.bankDebitAmount });
    changes.baseAmount = { from: e.baseAmount.toString(), to: fx.baseAmount.toString() };
  }
  if (!Object.keys(changes).length) return Object.assign(e, { learnedCard });
  const overrides = Array.from(new Set([...e.manualOverrides, ...Object.keys(changes).filter((k) => k !== "baseAmount")]));
  const updated = await db.expense.update({
    where: { id },
    data: {
      ...data,
      manualOverrides: overrides,
      classificationSource: "categoryId" in data ? "manual" : undefined,
      searchText: buildSearchText({ merchantName: (data.merchantName as string) ?? e.merchantName, description: (data.description as string) ?? e.description, invoiceNumber: e.invoiceNumber, notes: (data.notes as string) ?? e.notes, currency: e.currency, total: e.total.toString() }),
      revisions: { create: { source: "user", userId, changes: changes as Prisma.InputJsonValue } },
    },
  });
  if ("categoryId" in data) await learnFromCorrection(orgId, updated.merchantId);
  await logCorrections(orgId, userId, e, changes);
  return Object.assign(updated, { learnedCard });
}

const LEARNABLE = new Set(["merchantName", "transactionDate", "currency", "total", "subtotal", "taxTotal", "serviceCharge", "tip", "categoryId", "subcategoryId", "projectId", "invoiceNumber", "paymentType", "isPersonal"]);

/**
 * Learning from corrections: every change of a value proposed by the AI or a rule is logged (per organisation only).
 * A corrected supplier name also becomes an alias, so the next receipt with the same spelling maps to the right supplier.
 */
async function logCorrections(orgId: string, userId: string, before: { id: string; merchantName: string | null; merchantId: string | null; documentType: string | null; validationStatus: string; manualOverrides: string[] }, changes: Record<string, { from: unknown; to: unknown }>) {
  const rows = Object.entries(changes)
    .filter(([k]) => LEARNABLE.has(k) && !before.manualOverrides.includes(k))
    .map(([field, c]) => ({ organizationId: orgId, expenseId: before.id, userId, field, fromValue: c.from == null ? null : String(c.from).slice(0, 500), toValue: c.to == null ? null : String(c.to).slice(0, 500), merchantName: before.merchantName, documentType: before.documentType, afterAutoValidation: before.validationStatus === "AUTO_VALIDATED" }));
  if (rows.length) await db.correctionLog.createMany({ data: rows });
  const m = changes.merchantName;
  if (m && typeof m.from === "string" && m.from.trim() && typeof m.to === "string") {
    const target = await resolveMerchant(orgId, m.to);
    const normalized = normalizeMerchant(m.from) || m.from.toLowerCase();
    if (normalized && normalized !== target.normalizedName)
      await db.merchantAlias.upsert({ where: { merchantId_normalized: { merchantId: target.id, normalized } }, create: { merchantId: target.id, alias: m.from.slice(0, 120), normalized }, update: {} });
  }
}

/** Validation freezes the converted amount: later market moves never change it. */
export async function validateExpense(orgId: string, userId: string, id: string) {
  const e = await db.expense.findFirstOrThrow({ where: { id, organizationId: orgId } });
  if (e.status === "VALIDATED") return e;
  if (dec(e.total.toString()).isZero()) throw new Error("Impossible de valider une dépense dont le total est nul");
  if (!e.fxRate && e.currency !== e.baseCurrency) throw new Error("Taux de change manquant — saisissez un taux manuel ou le montant débité");
  const updated = await db.expense.update({
    where: { id },
    data: { status: "VALIDATED", validationStatus: "MANUALLY_VALIDATED", fxLocked: true, validatedAt: new Date(), validatedById: userId, revisions: { create: { source: "user", userId, changes: { status: { from: e.status, to: "VALIDATED" } } } } },
  });
  await db.document.updateMany({ where: { expenseId: id, status: { not: "VALIDATED" } }, data: { status: "VALIDATED" } });
  if (updated.categoryId) await learnFromCorrection(orgId, updated.merchantId); // a human confirmed the category
  return updated;
}

/** Manual entry (AI disabled or user preference). */
export async function createManualExpense(orgId: string, userId: string, input: { merchantName: string; transactionDate: string; currency: string; total: string; categoryId?: string | null; description?: string | null; isPersonal?: boolean; documentId?: string | null }) {
  const org = await db.organization.findUniqueOrThrow({ where: { id: orgId } });
  const date = new Date(`${input.transactionDate}T00:00:00Z`);
  const merchant = await resolveMerchant(orgId, input.merchantName);
  const fx = await convert({ amount: input.total, from: input.currency, to: org.baseCurrency, date });
  const pay = await autoPaymentFields(orgId, userId, { cardLast4: null, paymentType: null }).catch(() => null); // the user's default method
  return db.$transaction(async (tx) => {
    const number = await nextNumber(tx, orgId, "expense");
    const e = await tx.expense.create({
      data: {
        number, organizationId: orgId, ownerId: userId, status: "READY", merchantName: input.merchantName, merchantId: merchant.id,
        description: input.description, transactionDate: date, currency: input.currency, total: input.total,
        categoryId: input.categoryId ?? merchant.defaultCategoryId, classificationSource: "manual", isPersonal: !!input.isPersonal,
        paymentMethodId: pay?.paymentMethodId ?? null, paymentMethodSource: pay?.paymentMethodSource ?? null, isCompanyPaid: pay?.isCompanyPaid ?? false,
        reimbursementStatus: input.isPersonal || pay?.isCompanyPaid ? "NOT_REIMBURSABLE" : "PENDING",
        baseCurrency: org.baseCurrency, baseAmount: fx.baseAmount.toString(), fxRate: fx.fxRate?.toString() ?? null, fxRateDate: fx.fxRateDate, fxSource: fx.fxSource, conversionMode: fx.conversionMode,
        manualOverrides: ["merchantName", "transactionDate", "currency", "total", "categoryId", "description"],
        searchText: buildSearchText({ merchantName: input.merchantName, description: input.description, currency: input.currency, total: input.total }),
        revisions: { create: { source: "user", userId, changes: { created: { from: null, to: "Saisie manuelle" } } } },
      },
    });
    if (input.documentId) await tx.document.update({ where: { id: input.documentId, organizationId: orgId }, data: { expenseId: e.id, status: "READY" } });
    return e;
  });
}
