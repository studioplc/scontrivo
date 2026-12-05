import { notFound } from "next/navigation";
import { db } from "@/server/db";
import { getContext } from "@/server/tenancy";
import { requirePageContext, canWriteExpense } from "@/server/tenancy";
import { ExpenseDetail } from "@/components/expenses/expense-detail";
import { expenseRef } from "@/server/expenses/service";
import { usableMethods } from "@/server/payment-methods";
import type { DecisionTrace, ReviewIssue } from "@/components/expenses/review-panel";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await getContext();
  const e = ctx && /^[0-9a-f-]{36}$/i.test(id) ? await db.expense.findFirst({ where: { id, organizationId: ctx.orgId }, select: { number: true } }) : null;
  return { title: e ? `Dépense ${expenseRef(e.number)}` : "Dépense" };
}

export default async function ExpensePage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requirePageContext();
  const { id } = await params;
  const e = await db.expense.findFirst({
    where: { id, organizationId: ctx.orgId, deletedAt: null },
    include: {
      documents: { orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }], include: { extractions: { orderBy: { createdAt: "asc" } }, events: { orderBy: { createdAt: "desc" }, take: 20 } } },
      lineItems: { orderBy: { position: "asc" } },
      revisions: { orderBy: { createdAt: "desc" }, take: 50 },
      comments: { orderBy: { createdAt: "asc" }, include: { user: { select: { name: true } } } },
      tags: { include: { tag: true } },
      owner: { select: { id: true, name: true } },
      reportItems: { include: { report: { select: { id: true, number: true, title: true, status: true } } } },
      merchant: { select: { id: true, name: true } },
    },
  });
  if (!e) notFound();
  if (!ctx.can("expense:read:all") && e.ownerId !== ctx.userId) notFound();
  const [categories, projects, costCenters, users, methods] = await Promise.all([
    db.category.findMany({ where: { organizationId: ctx.orgId, archived: false }, orderBy: { sortOrder: "asc" }, select: { id: true, name: true, parentId: true, color: true, accountCode: true } }),
    db.project.findMany({ where: { organizationId: ctx.orgId, archived: false }, select: { id: true, name: true } }),
    db.costCenter.findMany({ where: { organizationId: ctx.orgId }, select: { id: true, name: true } }),
    db.user.findMany({ where: { id: { in: [...new Set(e.revisions.map((r) => r.userId).filter(Boolean) as string[])] } }, select: { id: true, name: true } }),
    usableMethods(ctx.orgId, e.ownerId, { includeArchived: true }),
  ]);
  const primary = e.documents.find((d) => d.isPrimary) ?? e.documents[0];
  const firstExtraction = primary?.extractions[0];
  const lastExtraction = primary?.extractions.at(-1);
  const userName = new Map(users.map((u) => [u.id, u.name]));

  return (
    <ExpenseDetail
      canEdit={canWriteExpense(ctx, e.ownerId)}
      canDelete={ctx.can("expense:delete") && canWriteExpense(ctx, e.ownerId)}
      categories={categories}
      projects={projects}
      costCenters={costCenters}
      paymentMethods={methods.filter((m) => !m.archived || m.id === e.paymentMethodId).map((m) => ({ id: m.id, label: m.label, type: m.type, last4: m.last4, isCompanyPaid: m.isCompanyPaid, shared: !m.ownerId }))}
      e={{
        id: e.id, ref: expenseRef(e.number), status: e.status, owner: e.owner.name, merchantName: e.merchantName, merchantId: e.merchant?.id ?? null, description: e.description,
        transactionDate: e.transactionDate.toISOString().slice(0, 10), transactionTime: e.transactionTime, invoiceNumber: e.invoiceNumber, receiptNumber: e.receiptNumber, documentType: e.documentType,
        currency: e.currency, total: e.total.toString(), subtotal: e.subtotal?.toString() ?? null, taxTotal: e.taxTotal?.toString() ?? null, serviceCharge: e.serviceCharge?.toString() ?? null, tip: e.tip?.toString() ?? null, discount: e.discount?.toString() ?? null,
        baseCurrency: e.baseCurrency, baseAmount: e.baseAmount.toString(), fxRate: e.fxRate?.toString() ?? null, fxRateDate: e.fxRateDate?.toISOString().slice(0, 10) ?? null, fxSource: e.fxSource, conversionMode: e.conversionMode, fxLocked: e.fxLocked,
        bankDebitAmount: e.bankDebitAmount?.toString() ?? null, bankFees: e.bankFees?.toString() ?? null,
        categoryId: e.categoryId, subcategoryId: e.subcategoryId, classificationSource: e.classificationSource, projectId: e.projectId, costCenterId: e.costCenterId, accountCode: e.accountCode,
        paymentType: e.paymentType, paymentMethodId: e.paymentMethodId, paymentMethodSource: e.paymentMethodSource, cardLast4: e.cardLast4, isPersonal: e.isPersonal, isCompanyPaid: e.isCompanyPaid, reimbursementStatus: e.reimbursementStatus, reimbursedAmount: e.reimbursedAmount.toString(),
        notes: e.notes, manualOverrides: e.manualOverrides, country: e.country, language: e.language,
        tags: e.tags.map((t) => t.tag.name),
        lineItems: e.lineItems.map((l) => ({ id: l.id, description: l.description, quantity: l.quantity?.toString() ?? null, unitPrice: l.unitPrice?.toString() ?? null, amount: l.amount?.toString() ?? null })),
        reports: e.reportItems.map((r) => ({ id: r.report.id, number: r.report.number, title: r.report.title, status: r.report.status })),
        documents: e.documents.map((d) => ({ id: d.id, isPrimary: d.isPrimary, filename: d.originalFilename, mimeType: d.mimeType, size: d.sizeBytes, sha256: d.sha256, source: d.source, createdAt: d.createdAt.toISOString(), hasOptimized: !!d.optimizedKey, hasThumb: !!d.thumbnailKey, pageCount: d.pageCount, events: d.events.map((ev) => ({ type: ev.type, message: ev.message, at: ev.createdAt.toISOString() })) })),
        aiInitial: firstExtraction ? { model: firstExtraction.model, at: firstExtraction.createdAt.toISOString(), json: firstExtraction.rawJson, confidence: firstExtraction.overallConfidence?.toString() ?? null } : null,
        checks: ((lastExtraction?.checks as { id: string; ok: boolean; message: string; severity: string }[] | undefined) ?? []),
        warnings: lastExtraction?.warnings ?? [],
        validationStatus: e.validationStatus,
        reviewIssues: Array.isArray(e.reviewIssues) ? (e.reviewIssues as unknown as ReviewIssue[]) : null,
        decision: lastExtraction && lastExtraction.reliabilityScore != null ? {
          decision: lastExtraction.decision, score: lastExtraction.reliabilityScore, mode: lastExtraction.processingMode, engine: lastExtraction.engineVersion, model: lastExtraction.model, promptVersion: lastExtraction.promptVersion, at: lastExtraction.createdAt.toISOString(),
          breakdown: (lastExtraction.scoreBreakdown as unknown as DecisionTrace["breakdown"] | null) ?? [],
        } : null,
        revisions: e.revisions.map((r) => ({ id: r.id, source: r.source, user: r.userId ? userName.get(r.userId) ?? "Utilisateur" : null, at: r.createdAt.toISOString(), changes: r.changes as Record<string, { from: unknown; to: unknown }> })),
        comments: e.comments.map((c) => ({ id: c.id, user: c.user.name, body: c.body, at: c.createdAt.toISOString() })),
      }}
    />
  );
}
