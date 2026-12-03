import Link from "next/link";
import { FileStack, Plus, ChevronRight } from "lucide-react";
import { requirePageContext } from "@/server/tenancy";
import { db } from "@/server/db";
import { reportRef } from "@/server/expenses/service";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { EmptyState, Money, PageHeader } from "@/components/ui/misc";
import { ReportBadge } from "@/components/ui/status";
import { formatDate, cn } from "@/lib/utils";
import { dec, formatMoney } from "@/lib/money";
import type { ReportStatus } from "@/generated/prisma/enums";
import type { Prisma } from "@/generated/prisma/client";

export const metadata = { title: "Notes de frais" };

const TABS: { id: string; label: string; statuses?: ReportStatus[] }[] = [
  { id: "all", label: "Toutes" },
  { id: "draft", label: "Brouillons", statuses: ["DRAFT"] },
  { id: "pending", label: "En attente d’approbation", statuses: ["SUBMITTED", "UNDER_REVIEW"] },
  { id: "approved", label: "À payer", statuses: ["APPROVED"] },
  { id: "paid", label: "Payées", statuses: ["PAID"] },
  { id: "rejected", label: "Refusées", statuses: ["REJECTED"] },
];

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ tab?: string; scope?: string }> }) {
  const ctx = await requirePageContext();
  const sp = await searchParams;
  const tab = TABS.find((t) => t.id === sp.tab) ?? TABS[0];
  const canSeeAll = ctx.can("expense:read:all") || ctx.can("report:approve") || ctx.can("report:pay");
  const mine = !canSeeAll || sp.scope === "mine";
  const where: Prisma.ExpenseReportWhereInput = { organizationId: ctx.orgId, ...(mine ? { ownerId: ctx.userId } : {}), ...(tab.statuses ? { status: { in: tab.statuses } } : {}) };
  const [reports, counts, outstanding] = await Promise.all([
    db.expenseReport.findMany({ where, include: { owner: { select: { name: true } }, project: { select: { name: true } }, _count: { select: { items: true } } }, orderBy: { updatedAt: "desc" }, take: 200 }),
    db.expenseReport.groupBy({ by: ["status"], where: { organizationId: ctx.orgId, ...(mine ? { ownerId: ctx.userId } : {}) }, _count: true }),
    db.expenseReport.aggregate({ where: { organizationId: ctx.orgId, ...(mine ? { ownerId: ctx.userId } : {}), status: { in: ["APPROVED", "SUBMITTED", "UNDER_REVIEW"] } }, _sum: { reimbursable: true, paidAmount: true } }),
  ]);
  const count = (s?: ReportStatus[]) => counts.filter((c) => !s || s.includes(c.status)).reduce((a, c) => a + c._count, 0);
  const due = dec(outstanding._sum.reimbursable?.toString() ?? 0).minus(dec(outstanding._sum.paidAmount?.toString() ?? 0));

  return (
    <div>
      <PageHeader
        title="Notes de frais"
        description={<>Regroupez vos dépenses, soumettez-les pour approbation et suivez les remboursements. Restant dû : <span className="tabular font-medium text-fg">{formatMoney(due, ctx.org.baseCurrency)}</span></>}
        actions={<Button asChild><Link href="/reports/new"><Plus />Nouvelle note de frais</Link></Button>}
      />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="scrollbar-none -mx-4 flex gap-1 overflow-x-auto px-4 sm:mx-0 sm:px-0">
          {TABS.map((t) => (
            <Link key={t.id} href={`/reports?tab=${t.id}${sp.scope ? `&scope=${sp.scope}` : ""}`} className={cn("flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-[13px] font-medium transition", t.id === tab.id ? "border-transparent bg-ink text-white dark:bg-fg dark:text-bg" : "border-border bg-surface text-muted hover:text-fg")}>
              {t.label}<span className="tabular text-xs opacity-70">{count(t.statuses)}</span>
            </Link>
          ))}
        </div>
        {canSeeAll && (
          <div className="ml-auto flex rounded-lg bg-surface-2 p-1 text-[13px]">
            <Link href={`/reports?tab=${tab.id}`} className={cn("rounded-md px-3 py-1", !mine ? "bg-surface shadow-card" : "text-muted")}>Tout le monde</Link>
            <Link href={`/reports?tab=${tab.id}&scope=mine`} className={cn("rounded-md px-3 py-1", mine ? "bg-surface shadow-card" : "text-muted")}>Les miennes</Link>
          </div>
        )}
      </div>
      <Card className="overflow-hidden">
        {reports.length === 0 ? (
          <EmptyState icon={FileStack} title="Aucune note de frais pour le moment" description="Créez une note de frais à partir de vos dépenses — manuellement ou automatiquement sur une période." action={<Button asChild><Link href="/reports/new"><Plus />Nouvelle note de frais</Link></Button>} />
        ) : (
          <ul className="divide-y divide-border">
            {reports.map((r) => {
              const outstandingR = dec(r.reimbursable.toString()).minus(dec(r.paidAmount.toString()));
              return (
                <li key={r.id}>
                  <Link href={`/reports/${r.id}`} className="grid grid-cols-[1fr_auto] items-center gap-3 px-4 py-3.5 transition hover:bg-surface-2/60 sm:grid-cols-[minmax(0,2fr)_1fr_1fr_auto_auto] sm:px-5">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="tabular text-xs text-subtle">{reportRef(r.number)}</span>
                        <span className="sm:hidden"><ReportBadge status={r.status} /></span>
                      </div>
                      <div className="truncate font-medium">{r.title}</div>
                      <div className="truncate text-xs text-muted">{r.owner.name}{r.project ? ` · ${r.project.name}` : ""} · {r._count.items} dépense{r._count.items > 1 ? "s" : ""}</div>
                    </div>
                    <div className="hidden text-sm text-muted sm:block">{r.periodStart ? `${formatDate(r.periodStart, undefined, { day: "numeric", month: "short" })} – ${r.periodEnd ? formatDate(r.periodEnd) : "…"}` : formatDate(r.createdAt)}</div>
                    <div className="hidden sm:block"><ReportBadge status={r.status} /></div>
                    <div className="text-right">
                      <Money value={r.total} currency={r.currency} />
                      {["APPROVED", "PAID"].includes(r.status) && outstandingR.gt(0) && <div className="tabular text-xs text-warning">{formatMoney(outstandingR, r.currency)} dû</div>}
                    </div>
                    <ChevronRight className="hidden size-4 text-subtle sm:block" />
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}
