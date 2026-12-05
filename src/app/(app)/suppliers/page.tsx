import Link from "next/link";
import { Prisma } from "@/generated/prisma/client";
import { Store } from "lucide-react";
import { requirePageContext } from "@/server/tenancy";
import { db } from "@/server/db";
import { resolveRange } from "@/components/shell/period";
import { scopeSql, s } from "@/server/analytics/sql";
import { PageHeader, EmptyState } from "@/components/ui/misc";
import { Card } from "@/components/ui/card";
import { SuppliersTabs } from "./tabs-nav";
import { SuppliersTable, type SupplierListRow } from "./suppliers-table";
import { Suspense } from "react";
import { PeriodPicker } from "@/components/shell/period-picker";

export const metadata = { title: "Fournisseurs" };
const PAGE = 50;

export default async function SuppliersPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const ctx = await requirePageContext();
  const sp = await searchParams;
  const range = resolveRange(sp, "all");
  const q = (sp.q ?? "").trim().slice(0, 80);
  const page = Math.max(1, Number(sp.page) || 1);
  const sort = ({ total: Prisma.sql`total DESC`, count: Prisma.sql`n DESC`, recent: Prisma.sql`last DESC NULLS LAST`, name: Prisma.sql`m.name ASC` } as Record<string, Prisma.Sql>)[sp.sort ?? "total"] ?? Prisma.sql`total DESC`;
  const nameFilter = q ? Prisma.sql`AND (m.name ILIKE ${"%" + q + "%"} OR EXISTS (SELECT 1 FROM "MerchantAlias" a WHERE a."merchantId" = m.id AND a.alias ILIKE ${"%" + q + "%"}))` : Prisma.empty;

  const rows = await db.$queryRaw<{ id: string; name: string; country: string | null; logoUrl: string | null; total: unknown; n: bigint; last: Date | null; cat: string | null; catColor: string | null; subStatus: string | null }[]>`
    SELECT m.id, m.name, m.country, m."logoUrl", SUM(e."baseAmount") AS total, COUNT(e.id) AS n, MAX(e."transactionDate") AS last,
      (SELECT c.name FROM "Expense" e2 JOIN "Category" c ON c.id = e2."categoryId" WHERE e2."merchantId" = m.id AND e2."deletedAt" IS NULL GROUP BY c.name ORDER BY COUNT(*) DESC LIMIT 1) AS cat,
      (SELECT c.color FROM "Expense" e2 JOIN "Category" c ON c.id = e2."categoryId" WHERE e2."merchantId" = m.id AND e2."deletedAt" IS NULL GROUP BY c.color ORDER BY COUNT(*) DESC LIMIT 1) AS "catColor",
      (SELECT s.status::text FROM "Subscription" s WHERE s."merchantId" = m.id LIMIT 1) AS "subStatus"
    FROM "Merchant" m JOIN "Expense" e ON e."merchantId" = m.id
    WHERE m."organizationId" = ${ctx.orgId} AND m."mergedIntoId" IS NULL AND ${scopeSql(ctx, {}, range)} ${nameFilter}
    GROUP BY m.id ORDER BY ${sort} LIMIT ${PAGE + 1} OFFSET ${(page - 1) * PAGE}`;

  const list: SupplierListRow[] = rows.slice(0, PAGE).map((r) => ({
    id: r.id, name: r.name, country: r.country, logoUrl: r.logoUrl, total: s(r.total), count: Number(r.n),
    average: Number(r.n) ? (Number(s(r.total)) / Number(r.n)).toFixed(2) : "0", last: r.last?.toISOString().slice(0, 10) ?? null,
    category: r.cat, categoryColor: r.catColor, subscription: r.subStatus,
  }));

  return (
    <>
      <PageHeader title="Fournisseurs" description="Créés automatiquement à partir de vos justificatifs. Fusionnez les variantes et définissez des catégories par défaut." actions={<Suspense><PeriodPicker defaultPeriod="all" /></Suspense>} />
      <SuppliersTabs active="suppliers" />
      {list.length === 0 && !q ? (
        <Card><EmptyState icon={Store} title="Aucun fournisseur pour l’instant" description="Les fournisseurs apparaissent automatiquement à mesure que les justificatifs sont analysés." action={<Link className="text-sm font-medium text-brand" href="/capture">Numériser un justificatif</Link>} /></Card>
      ) : (
        <SuppliersTable rows={list} currency={ctx.org.baseCurrency} canManage={ctx.can("categories:manage")} q={q} sort={sp.sort ?? "total"} page={page} hasNext={rows.length > PAGE} />
      )}
    </>
  );
}
