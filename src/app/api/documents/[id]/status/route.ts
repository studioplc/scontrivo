import { NextResponse } from "next/server";
import { requireContext } from "@/server/tenancy";
import { route } from "@/server/api";
import { db } from "@/server/db";

export const runtime = "nodejs";

/** Lightweight processing status for the post-capture screen (polled every few seconds). */
export const GET = route(async (_req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const ctx = await requireContext();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Introuvable" }, { status: 404 });
  const doc = await db.document.findFirst({
    where: { id, organizationId: ctx.orgId },
    select: {
      uploadedById: true, status: true, processingStage: true, duplicateOfExpenseId: true, errorMessage: true,
      expense: { select: { id: true, ownerId: true, merchantName: true, total: true, currency: true, baseAmount: true, baseCurrency: true, transactionDate: true, validationStatus: true, reliabilityScore: true, reviewIssues: true, category: { select: { name: true, color: true } } } },
      aiJobs: { orderBy: { createdAt: "desc" }, take: 1, select: { error: true } },
    },
  });
  const ownerId = doc?.expense?.ownerId ?? doc?.uploadedById;
  if (!doc || (!ctx.can("expense:read:all") && ownerId !== ctx.userId)) return NextResponse.json({ error: "Introuvable" }, { status: 404 });
  const e = doc.expense;
  const issues = Array.isArray(e?.reviewIssues) ? (e.reviewIssues as { title: string; severity: string }[]).filter((i) => i.severity !== "info").map((i) => i.title) : [];
  return NextResponse.json({
    stage: doc.processingStage,
    status: doc.status,
    done: doc.processingStage === "COMPLETED" || doc.processingStage === "ERROR",
    error: doc.processingStage === "ERROR" ? doc.aiJobs[0]?.error ?? doc.errorMessage ?? "Échec du traitement" : null,
    duplicateOf: doc.duplicateOfExpenseId,
    expense: e ? {
      id: e.id, merchant: e.merchantName, total: e.total.toString(), currency: e.currency, baseAmount: e.baseAmount.toString(), baseCurrency: e.baseCurrency,
      date: e.transactionDate.toISOString().slice(0, 10), category: e.category, validationStatus: e.validationStatus, score: e.reliabilityScore, issues,
    } : null,
  }, { headers: { "Cache-Control": "no-store" } });
});
