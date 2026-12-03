import { isSuperAdminEmail } from "@/server/admin-emails";
import { db } from "@/server/db";
import { requirePageContext } from "@/server/tenancy";
import { PageHeader } from "@/components/ui/misc";
import { InboxView, type InboxDoc } from "@/components/inbox/inbox-view";
import { resolveAiAccess } from "@/server/ai/usage";

export const metadata = { title: "Boîte de réception" };

type Where = NonNullable<Parameters<typeof db.document.findMany>[0]>["where"];
const TAB_WHERE: Record<string, Where> = {
  attention: { status: { in: ["NEEDS_REVIEW", "READY", "DUPLICATE_SUSPECTED"] } },
  processing: { status: { in: ["RECEIVED", "PROCESSING"] } },
  auto: { status: "VALIDATED", expense: { validationStatus: "AUTO_VALIDATED" } },
  duplicates: { status: "DUPLICATE_SUSPECTED" },
  errors: { status: "ERROR" },
  validated: { status: "VALIDATED" },
};
const daysAgo = (n: number) => new Date(Date.now() - n * 86400_000);

/** Old tab names (bookmarks, notifications) map onto the new sections. */
const ALIAS: Record<string, string> = { all: "attention", review: "attention", ready: "attention" };

export default async function InboxPage({ searchParams }: { searchParams: Promise<{ tab?: string; upload?: string }> }) {
  const ctx = await requirePageContext();
  const { tab: rawTab = "attention", upload } = await searchParams;
  const tab = TAB_WHERE[rawTab] ? rawTab : ALIAS[rawTab] ?? "attention";
  const scope = { organizationId: ctx.orgId, isPrimary: true, ...(ctx.can("expense:read:all") ? {} : { uploadedById: ctx.userId }) };
  const weekAgo = daysAgo(7);
  const keys = Object.keys(TAB_WHERE);
  const [docs, countList, autoWeek, openDups, aiAccess] = await Promise.all([
    db.document.findMany({
      where: { ...scope, ...TAB_WHERE[tab] },
      orderBy: { createdAt: "desc" },
      take: 120,
      include: {
        expense: { select: { id: true, number: true, merchantName: true, total: true, currency: true, baseAmount: true, baseCurrency: true, transactionDate: true, status: true, validationStatus: true, reliabilityScore: true, reviewIssues: true, category: { select: { name: true, color: true } } } },
        extractions: { orderBy: { createdAt: "desc" }, take: 1, select: { overallConfidence: true, warnings: true, checks: true, decision: true, issues: true } },
        aiJobs: { orderBy: { createdAt: "desc" }, take: 1, select: { status: true, progress: true, attempts: true, error: true } },
        _count: { select: { pages: true } },
      },
    }),
    Promise.all(keys.map((k) => db.document.count({ where: { ...scope, ...TAB_WHERE[k] } }))),
    db.document.count({ where: { ...scope, status: "VALIDATED", expense: { validationStatus: "AUTO_VALIDATED", validatedAt: { gte: weekAgo } } } }),
    db.duplicateCandidate.findMany({ where: { organizationId: ctx.orgId, resolution: "OPEN", kind: { not: "SIMILAR" } }, select: { id: true, expenseAId: true, expenseBId: true } }),
    resolveAiAccess(),
  ]);
  const tabCounts = Object.fromEntries(keys.map((k, i) => [k, countList[i]]));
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
    issues: issuesFor(d.expense?.reviewIssues ?? d.extractions[0]?.issues, d.extractions[0]?.checks),
    score: d.expense?.reliabilityScore ?? null,
    validation: d.expense?.validationStatus ?? (d.extractions[0]?.decision === "CORRECTION_REQUIRED" ? "CORRECTION_REQUIRED" : null),
    exactDuplicateOf: d.duplicateOfExpenseId,
    job: d.aiJobs[0] ? { status: d.aiJobs[0].status, progress: d.aiJobs[0].progress, attempts: d.aiJobs[0].attempts, error: d.aiJobs[0].error } : null,
    duplicateId: d.expense ? dupByExpense.get(d.expense.id) ?? null : null,
    expense: d.expense ? { id: d.expense.id, number: d.expense.number, merchant: d.expense.merchantName, total: d.expense.total.toString(), currency: d.expense.currency, baseAmount: d.expense.baseAmount.toString(), baseCurrency: d.expense.baseCurrency, date: d.expense.transactionDate.toISOString(), category: d.expense.category } : null,
  }));

  const aiReady = aiAccess.enabled && !!aiAccess.apiKey;
  return (
    <>
      <PageHeader title="Boîte de réception" description="Seuls les justificatifs qui ont besoin de vous apparaissent ici. Les autres sont analysés, classés et validés automatiquement." />
      <InboxView items={items} tab={tab} counts={tabCounts} autoWeek={autoWeek} openUpload={upload === "1"} aiReady={aiReady} canDelete={ctx.can("expense:delete")} superAdmin={isSuperAdminEmail(ctx.user.email)} />
    </>
  );
}

/** Actionable issues (engine output), falling back to failed checks for documents analysed before the engine existed. */
function issuesFor(issues: unknown, checks: unknown): { title: string; severity: string }[] {
  if (Array.isArray(issues) && issues.length) return (issues as { title: string; severity: string }[]).filter((i) => i.severity !== "info").map((i) => ({ title: i.title, severity: i.severity }));
  return ((checks as { ok: boolean; message: string; severity: string }[] | undefined) ?? []).filter((x) => !x.ok).map((x) => ({ title: x.message, severity: x.severity === "error" ? "blocking" : "minor" }));
}
