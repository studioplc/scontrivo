import { db } from "@/server/db";
import { requirePageContext } from "@/server/tenancy";
import { buildExpenseWhere, buildOrderBy } from "@/server/expenses/query";
import { PageHeader } from "@/components/ui/misc";
import { ExpensesView, type ExpenseRow } from "@/components/expenses/expenses-view";
import { periodRange, resolveRange } from "@/components/shell/period";
import { parseSearchQuery } from "@/server/search/parse";
import { searchWhere } from "@/server/search/query";
import { Suspense } from "react";
import { PeriodPicker } from "@/components/shell/period-picker";

export const metadata = { title: "Toutes les dépenses" };
const PAGE_SIZE = 50;

export default async function ExpensesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await requirePageContext();
  const sp = await searchParams;
  const one = (k: string) => (Array.isArray(sp[k]) ? sp[k]![0] : (sp[k] as string | undefined));
  const view = one("view") ?? "table";
  const page = Math.max(1, Number(one("page") ?? 1) || 1);
  // default period: last 12 months unless filtering explicitly
  const effective = { ...sp };
  if (!one("period") && !one("from") && !one("to") && !one("q")) effective.period = "all";

  const q = one("q");
  const parsed = q ? parseSearchQuery(q) : null;
  const parsedText = parsed ? searchWhere(ctx, parsed) : undefined;
  const where = buildExpenseWhere(ctx, effective, { parsedText });
  const pageSize = view === "gallery" ? 48 : PAGE_SIZE;
  const [rows, total, agg, categories, projects, members, savedFilters, currencies, merchants, methods] = await Promise.all([
    db.expense.findMany({
      where, orderBy: buildOrderBy(one("sort")), skip: (page - 1) * pageSize, take: pageSize,
      include: {
        category: { select: { id: true, name: true, color: true } },
        project: { select: { id: true, name: true } },
        owner: { select: { id: true, name: true } },
        paymentMethod: { select: { label: true } },
        documents: { where: { isPrimary: true }, select: { id: true, thumbnailKey: true, mimeType: true }, take: 1 },
        _count: { select: { documents: true } },
      },
    }),
    db.expense.count({ where }),
    db.expense.aggregate({ where, _sum: { baseAmount: true } }),
    db.category.findMany({ where: { organizationId: ctx.orgId, archived: false }, orderBy: { sortOrder: "asc" }, select: { id: true, name: true, parentId: true, color: true } }),
    db.project.findMany({ where: { organizationId: ctx.orgId, archived: false }, select: { id: true, name: true } }),
    ctx.can("expense:read:all") ? db.organizationMember.findMany({ where: { organizationId: ctx.orgId }, select: { user: { select: { id: true, name: true } } } }) : Promise.resolve([]),
    db.savedFilter.findMany({ where: { organizationId: ctx.orgId, userId: ctx.userId }, orderBy: { createdAt: "asc" } }),
    db.expense.findMany({ where: { organizationId: ctx.orgId, deletedAt: null }, distinct: ["currency"], select: { currency: true } }),
    db.merchant.findMany({ where: { organizationId: ctx.orgId, mergedIntoId: null }, select: { id: true, name: true }, orderBy: { name: "asc" }, take: 500 }),
    // filters: everything the viewer can see (admins also see members' personal methods); bulk: shared + own only
    db.paymentMethod.findMany({
      where: { organizationId: ctx.orgId, ...(ctx.can("expense:read:all") ? {} : { OR: [{ ownerId: null }, { ownerId: ctx.userId }] }) },
      select: { id: true, label: true, last4: true, ownerId: true, archived: true, owner: { select: { name: true } } },
      orderBy: [{ archived: "asc" }, { label: "asc" }],
    }),
  ]);
  const paymentMethods = methods.map((m) => ({
    id: m.id,
    name: `${m.label}${m.last4 ? ` •••• ${m.last4}` : ""}${m.ownerId && m.ownerId !== ctx.userId ? ` (${m.owner?.name ?? "membre"})` : ""}${m.archived ? " · archivé" : ""}`,
    assignable: !m.archived && (!m.ownerId || m.ownerId === ctx.userId),
  }));

  const data: ExpenseRow[] = rows.map((e) => ({
    id: e.id, number: e.number, date: e.transactionDate.toISOString(), merchant: e.merchantName, merchantId: e.merchantId, description: e.description,
    category: e.category, project: e.project, owner: e.owner, total: e.total.toString(), currency: e.currency, baseAmount: e.baseAmount.toString(), baseCurrency: e.baseCurrency,
    payment: e.paymentMethod?.label ?? e.paymentType, status: e.status, reimbursement: e.reimbursementStatus, isPersonal: e.isPersonal,
    doc: e.documents[0] ? { id: e.documents[0].id, thumb: !!e.documents[0].thumbnailKey, mime: e.documents[0].mimeType } : null, docCount: e._count.documents,
  }));

  const periodLabel = one("from") || one("to") ? resolveRange({ from: one("from"), to: one("to") }, "all").label : periodRange(one("period") ?? effective.period as string).label;
  return (
    <>
      <PageHeader title="Toutes les dépenses" description={<span className="tabular">{total.toLocaleString("fr-FR")} dépense{total > 1 ? "s" : ""} · {periodLabel}</span>} actions={<Suspense><PeriodPicker defaultPeriod="all" /></Suspense>} />
      <ExpensesView
        rows={data} total={total} page={page} pageSize={pageSize} view={view} sum={agg._sum.baseAmount?.toString() ?? "0"} baseCurrency={ctx.org.baseCurrency}
        categories={categories} projects={projects} paymentMethods={paymentMethods} members={members.map((m) => m.user)} merchants={merchants} currencies={currencies.map((c) => c.currency).sort()}
        savedFilters={savedFilters.map((f) => ({ id: f.id, name: f.name, qs: (f.query as { qs: string }).qs }))}
        canBulk={ctx.can("expense:write:own")}
      />
    </>
  );
}
