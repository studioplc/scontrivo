import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, FileText, MapPin, Phone, Receipt, Repeat } from "lucide-react";
import { requirePageContext } from "@/server/tenancy";
import { db } from "@/server/db";
import { scopeWhere } from "@/server/analytics/sql";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { AnalysisBadge } from "@/components/ui/status";
import { AreaTrend } from "@/components/charts";
import { formatMoney, dec } from "@/lib/money";
import { formatDate } from "@/lib/utils";
import { SupplierAvatar } from "../avatar";
import { SupplierRuleForm } from "./rule-form";
import { SubscriptionActions } from "../subscriptions/subscription-actions";
import { freqLabel, SUBSCRIPTION_STATUS_LABEL } from "../labels";

export const metadata = { title: "Fournisseur" };

export default async function SupplierPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requirePageContext();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const m = await db.merchant.findFirst({ where: { id, organizationId: ctx.orgId }, include: { aliases: true, defaultCategory: true, subscriptions: true } });
  if (!m) notFound();
  if (m.mergedIntoId) return <p className="text-sm text-muted">Ce fournisseur a été fusionné. <Link className="text-brand" href={`/suppliers/${m.mergedIntoId}`}>Ouvrir le fournisseur fusionné</Link>.</p>;

  const where = { ...scopeWhere(ctx), merchantId: m.id };
  const [expenses, agg, docs, rules, categories] = await Promise.all([
    db.expense.findMany({ where, orderBy: { transactionDate: "desc" }, take: 100, include: { category: { select: { name: true, color: true } }, _count: { select: { documents: true } } } }),
    db.expense.aggregate({ where, _sum: { baseAmount: true }, _count: true, _avg: { baseAmount: true }, _max: { transactionDate: true }, _min: { transactionDate: true } }),
    db.document.findMany({ where: { organizationId: ctx.orgId, expense: where }, orderBy: { createdAt: "desc" }, take: 12, select: { id: true, originalFilename: true, mimeType: true, thumbnailKey: true, expenseId: true } }),
    db.classificationRule.findMany({ where: { organizationId: ctx.orgId, field: { in: ["MERCHANT", "MERCHANT_CONTAINS"] } }, include: { category: true } }),
    db.category.findMany({ where: { organizationId: ctx.orgId, archived: false, parentId: null }, orderBy: { sortOrder: "asc" }, select: { id: true, name: true } }),
  ]);
  const myRules = rules.filter((r) => (r.field === "MERCHANT" ? r.value.toLowerCase() === m.name.toLowerCase() : m.name.toLowerCase().includes(r.value.toLowerCase())));
  const cur = ctx.org.baseCurrency;
  const sub = m.subscriptions[0];

  // Monthly history (last 12 months) from the fetched rows.
  const now = new Date();
  const months = Array.from({ length: 12 }, (_, i) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11 + i, 1)));
  const byMonth = new Map<string, number>();
  for (const e of expenses) {
    const k = e.transactionDate.toISOString().slice(0, 7);
    byMonth.set(k, (byMonth.get(k) ?? 0) + Number(e.baseAmount));
  }

  return (
    <>
      <Link href="/suppliers" className="mb-4 inline-flex items-center gap-1 text-sm text-muted hover:text-fg"><ArrowLeft className="size-4" />Fournisseurs</Link>
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center">
        <SupplierAvatar name={m.name} logoUrl={m.logoUrl} size={56} />
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-semibold tracking-tight">{m.name}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted">
            {m.legalName && <span>{m.legalName}</span>}
            {m.country && <span className="inline-flex items-center gap-1"><MapPin className="size-3.5" />{m.address ? `${m.address}, ` : ""}{m.country}</span>}
            {m.phone && <span className="inline-flex items-center gap-1"><Phone className="size-3.5" />{m.phone}</span>}
            {m.taxId && <span>N° fiscal {m.taxId}</span>}
            {sub && sub.status !== "DISMISSED" && <Badge tone="brand"><Repeat className="size-3" />{freqLabel(sub.frequency)}</Badge>}
          </div>
          {m.aliases.length > 0 && <p className="mt-1 text-xs text-subtle">Également appelé : {m.aliases.map((a) => a.alias).join(", ")}</p>}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Total dépensé" value={formatMoney(agg._sum.baseAmount?.toString() ?? 0, cur)} />
        <Stat label="Transactions" value={String(agg._count)} />
        <Stat label="Moyenne" value={formatMoney(agg._avg.baseAmount?.toString() ?? 0, cur)} />
        <Stat label="Dernière transaction" value={agg._max.transactionDate ? formatDate(agg._max.transactionDate) : "—"} />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader><CardTitle>Dépenses mensuelles</CardTitle></CardHeader>
          <CardContent>
            <AreaTrend currency={cur} height={200} data={months.map((d) => { const k = d.toISOString().slice(0, 7); return { label: new Intl.DateTimeFormat("fr-FR", { month: "short", timeZone: "UTC" }).format(d), value: byMonth.get(k) ?? 0, href: `/expenses?supplier=${m.id}&from=${k}-01&to=${new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).toISOString().slice(0, 10)}` }; })} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Classement</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            {ctx.can("categories:manage") ? (
              <SupplierRuleForm merchantId={m.id} categories={categories} current={m.defaultCategoryId} />
            ) : <p className="text-sm">{m.defaultCategory?.name ?? "Aucune catégorie par défaut"}</p>}
            <div>
              <p className="mb-1.5 text-xs font-medium text-muted">Règles applicables à ce fournisseur</p>
              {myRules.length === 0 ? <p className="text-xs text-subtle">Aucune — les suggestions de l’IA sont utilisées.</p> : (
                <ul className="space-y-1 text-xs">
                  {myRules.map((r) => <li key={r.id} className="flex items-center justify-between gap-2"><span className="truncate">{r.name}</span><Badge tone={r.isActive ? (r.isLearned ? "neutral" : "brand") : "neutral"}>{!r.isActive ? "inactive" : r.isLearned ? "apprise" : r.category?.name ?? "règle"}</Badge></li>)}
                </ul>
              )}
            </div>
            {sub && (
              <div className="rounded-xl bg-surface-2 p-3 text-sm">
                <div className="flex items-center justify-between"><span className="font-medium">Abonnement</span><Badge tone={sub.status === "CONFIRMED" ? "success" : sub.status === "DETECTED" ? "warning" : "neutral"}>{SUBSCRIPTION_STATUS_LABEL[sub.status] ?? sub.status.toLowerCase()}</Badge></div>
                <div className="tabular mt-1 text-xs text-muted">{formatMoney(sub.lastAmount.toString(), sub.currency)} {freqLabel(sub.frequency)} · ≈ {formatMoney(dec(sub.monthlyBase.toString()).mul(12).toFixed(2), cur)}/an{sub.nextExpectedAt ? ` · prochain ≈ ${formatDate(sub.nextExpectedAt)}` : ""}</div>
                {ctx.can("categories:manage") && <SubscriptionActions id={sub.id} status={sub.status} className="mt-2" />}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card className="overflow-hidden lg:col-span-2">
          <CardHeader><CardTitle>Historique des achats</CardTitle><Link href={`/expenses?supplier=${m.id}`} className="text-xs text-brand">Ouvrir dans les dépenses</Link></CardHeader>
          <ul className="mt-3 divide-y divide-border">
            {expenses.slice(0, 30).map((e) => (
              <li key={e.id}>
                <Link href={`/expenses/${e.id}`} className="flex items-center gap-3 px-5 py-3 hover:bg-surface-2/60">
                  <Receipt className="size-4 shrink-0 text-subtle" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm">{e.description ?? e.merchantName}</span>
                    <span className="text-xs text-muted">{formatDate(e.transactionDate)}{e.category ? ` · ${e.category.name}` : ""}{e.invoiceNumber ? ` · #${e.invoiceNumber}` : ""}{e._count.documents === 0 ? " · sans justificatif" : ""}</span>
                  </span>
                  <AnalysisBadge status={e.status} />
                  <span className="tabular w-32 text-right text-sm font-medium">{formatMoney(e.total.toString(), e.currency)}{e.currency !== cur && <span className="block text-xs font-normal text-muted">≈ {formatMoney(e.baseAmount.toString(), cur)}</span>}</span>
                </Link>
              </li>
            ))}
            {expenses.length === 0 && <li className="px-5 py-8 text-center text-sm text-muted">Aucune dépense visible pour vous.</li>}
          </ul>
        </Card>
        <Card>
          <CardHeader><CardTitle>Justificatifs</CardTitle></CardHeader>
          <CardContent>
            {docs.length === 0 ? <p className="text-sm text-muted">Aucun justificatif.</p> : (
              <div className="grid grid-cols-3 gap-2">
                {docs.map((d) => (
                  <Link key={d.id} href={d.expenseId ? `/expenses/${d.expenseId}` : "#"} className="group relative aspect-[3/4] overflow-hidden rounded-lg border border-border bg-surface-2" title={d.originalFilename}>
                    {d.thumbnailKey ? <img src={`/api/documents/${d.id}/file?variant=thumb`} alt={d.originalFilename} loading="lazy" className="size-full object-cover transition group-hover:scale-105" /> : <span className="grid size-full place-items-center"><FileText className="size-6 text-subtle" /></span>}
                  </Link>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return <Card className="p-4"><div className="text-xs text-muted">{label}</div><div className="tabular mt-1 truncate text-lg font-semibold">{value}</div></Card>;
}
