import { isSuperAdminEmail } from "@/server/admin-emails";
import { db } from "@/server/db";
import { requirePageContext } from "@/server/tenancy";
import { PageHeader } from "@/components/ui/misc";
import { InboxView, type InboxDoc } from "@/components/inbox/inbox-view";
import type { AnalysisStatus } from "@/generated/prisma/enums";
import { resolveAiAccess } from "@/server/ai/usage";

export const metadata = { title: "Boîte de réception" };

const TABS: Record<string, AnalysisStatus[] | null> = {
  all: null,
  processing: ["RECEIVED", "PROCESSING"],
  review: ["NEEDS_REVIEW"],
  ready: ["READY"],
  duplicates: ["DUPLICATE_SUSPECTED"],
  errors: ["ERROR"],
  validated: ["VALIDATED"],
};

export default async function InboxPage({ searchParams }: { searchParams: Promise<{ tab?: string; upload?: string }> }) {
  const ctx = await requirePageContext();
  const { tab = "all", upload } = await searchParams;
  const scope = { organizationId: ctx.orgId, isPrimary: true, ...(ctx.can("expense:read:all") ? {} : { uploadedById: ctx.userId }) };
  const statuses = TABS[tab] ?? null;
  const [docs, counts, openDups, aiAccess] = await Promise.all([
    db.document.findMany({
      where: { ...scope, ...(statuses ? { status: { in: statuses } } : { status: { not: "VALIDATED" } }) },
      orderBy: { createdAt: "desc" },
      take: 120,
      include: {
        expense: { select: { id: true, number: true, merchantName: true, total: true, currency: true, baseAmount: true, baseCurrency: true, transactionDate: true, status: true, category: { select: { name: true, color: true } } } },
        extractions: { orderBy: { createdAt: "desc" }, take: 1, select: { overallConfidence: true, warnings: true, checks: true } },
        aiJobs: { orderBy: { createdAt: "desc" }, take: 1, select: { status: true, progress: true, attempts: true, error: true } },
        _count: { select: { pages: true } },
      },
    }),
    db.document.groupBy({ by: ["status"], where: scope, _count: true }),
    db.duplicateCandidate.findMany({ where: { organizationId: ctx.orgId, resolution: "OPEN", kind: { not: "SIMILAR" } }, select: { id: true, expenseAId: true, expenseBId: true } }),
    resolveAiAccess(),
  ]);
  const c = Object.fromEntries(counts.map((x) => [x.status, x._count])) as Partial<Record<AnalysisStatus, number>>;
  const tabCounts = Object.fromEntries(Object.entries(TABS).map(([k, v]) => [k, v ? v.reduce((s, st) => s + (c[st] ?? 0), 0) : Object.entries(c).filter(([s]) => s !== "VALIDATED").reduce((s, [, n]) => s + (n ?? 0), 0)]));
  const dupByExpense = new Map<string, string>();
  for (const d of openDups) { dupByExpense.set(d.expenseAId, d.id); dupByExpense.set(d.expenseBId, d.id); }

  const items: InboxDoc[] = docs.map((d) => ({
    id: d.id,
    filename: d.originalFilename,
    mimeType: d.mimeType,
    source: d.source,
    status: d.status,
    createdAt: d.createdAt.toISOString(),
    hasThumb: !!d.thumbnailKey,
    pageCount: d.pageCount,
    warning: d.errorMessage,
    confidence: d.extractions[0]?.overallConfidence ? Number(d.extractions[0].overallConfidence) : null,
    issues: ((d.extractions[0]?.checks as { ok: boolean; message: string; severity: string }[] | undefined) ?? []).filter((x) => !x.ok).map((x) => x.message),
    job: d.aiJobs[0] ? { status: d.aiJobs[0].status, progress: d.aiJobs[0].progress, attempts: d.aiJobs[0].attempts, error: d.aiJobs[0].error } : null,
    duplicateId: d.expense ? dupByExpense.get(d.expense.id) ?? null : null,
    expense: d.expense ? { id: d.expense.id, number: d.expense.number, merchant: d.expense.merchantName, total: d.expense.total.toString(), currency: d.expense.currency, baseAmount: d.expense.baseAmount.toString(), baseCurrency: d.expense.baseCurrency, date: d.expense.transactionDate.toISOString(), category: d.expense.category } : null,
  }));

  const aiReady = aiAccess.enabled && !!aiAccess.apiKey;
  return (
    <>
      <PageHeader title="Boîte de réception" description="Tout ce qui arrive — photos et imports. L’IA lit chaque document et prépare la dépense pour vous." />
      <InboxView items={items} tab={tab} counts={tabCounts} openUpload={upload === "1"} aiReady={aiReady} canDelete={ctx.can("expense:delete")} superAdmin={isSuperAdminEmail(ctx.user.email)} />
    </>
  );
}
