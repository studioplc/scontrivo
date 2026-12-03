import Link from "next/link";
import { ArrowDownRight, ArrowUpRight, Globe2, Plane, Repeat } from "lucide-react";
import { requirePageContext } from "@/server/tenancy";
import { db } from "@/server/db";
import { periodRange, previousRange } from "@/components/shell/period";
import { parseFilters, expensesHref } from "@/server/analytics/filters";
import { getKpis, getMonthlyTrend, getByCategory, getByCurrency, getTopSuppliers, getByProject, getByUser, getByField, getReimbursementTrend, forecastNext } from "@/server/analytics";
import { getBudgets } from "@/server/analytics/budgets";
import { scopeSql, s } from "@/server/analytics/sql";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";
import { AreaTrend, BarBreakdown, DonutBreakdown, StackedMonthly } from "@/components/charts";
import { FiltersBar } from "@/components/analytics/filters-bar";
import { formatMoney, dec } from "@/lib/money";
import { cn } from "@/lib/utils";
import { getFilterOptions } from "./options";
import { BudgetDialog } from "./budget-dialog";

export const metadata = { title: "Analyses" };

const PERIOD_LABEL: Record<string, string> = { monthly: "mensuel", quarterly: "trimestriel", yearly: "annuel" };
const FREQ_LABEL: Record<string, string> = { weekly: "hebdomadaire", monthly: "mensuel", quarterly: "trimestriel", yearly: "annuel" };
const PAYMENT_LABEL: Record<string, string> = { CASH: "Espèces", CREDIT_CARD: "Carte de crédit", DEBIT_CARD: "Carte de débit", BANK_TRANSFER: "Virement", COMPANY_CARD: "Carte société", OCTOPUS: "Octopus", FPS: "FPS", PAYME: "PayMe", ALIPAY: "Alipay", WECHAT_PAY: "WeChat Pay", PAYPAL: "PayPal", CHEQUE: "Chèque", OTHER: "Autre" };

// Travel parent categories — English (older orgs) and French (current defaults) names.
const TRAVEL = ["Travel", "Accommodation", "Flights", "Ground Transportation", "Voyages", "Hébergement", "Vols", "Transport terrestre"];

export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await requirePageContext();
  const sp = await searchParams;
  const period = typeof sp.period === "string" ? sp.period : "last-12m";
  const range = periodRange(period);
  const f = parseFilters(sp);
  const cur = ctx.org.baseCurrency;
  const yoyRange = { from: new Date(Date.UTC(range.from.getUTCFullYear() - 1, range.from.getUTCMonth(), range.from.getUTCDate())), to: new Date(Date.UTC(range.to.getUTCFullYear() - 1, range.to.getUTCMonth(), range.to.getUTCDate())) };

  const [kpis, trend, categories, currencies, suppliers, projects, users, countries, payments, reimb, budgets, options, yoy, subs, travelCats] = await Promise.all([
    getKpis(ctx, range, f),
    getMonthlyTrend(ctx, 12, f),
    getByCategory(ctx, range, f),
    getByCurrency(ctx, range, f),
    getTopSuppliers(ctx, range, 10, f),
    getByProject(ctx, range, f),
    ctx.can("expense:read:all") ? getByUser(ctx, range, f) : Promise.resolve([]),
    getByField(ctx, range, "country", f),
    getByField(ctx, range, "paymentType", f),
    getReimbursementTrend(ctx, 12),
    getBudgets(ctx),
    getFilterOptions(ctx),
    db.$queryRaw<{ total: unknown }[]>`SELECT COALESCE(SUM(e."baseAmount"),0) AS total FROM "Expense" e WHERE ${scopeSql(ctx, f, yoyRange)}`,
    db.subscription.findMany({ where: { organizationId: ctx.orgId, status: { in: ["CONFIRMED", "DETECTED"] } }, include: { merchant: true }, orderBy: { monthlyBase: "desc" } }),
    db.category.findMany({ where: { organizationId: ctx.orgId, OR: [{ name: { in: TRAVEL }, parentId: null }, { parent: { name: { in: TRAVEL } } }] }, select: { id: true } }),
  ]);
  const travelIds = new Set(travelCats.map((c) => c.id));

  // Travel analysis
  const travelRows = travelIds.size
    ? await db.$queryRaw<{ cat: string | null; country: string | null; total: unknown; n: bigint }[]>`
        SELECT c.name AS cat, e.country, SUM(e."baseAmount") AS total, COUNT(*) AS n
        FROM "Expense" e LEFT JOIN "Category" c ON c.id = e."categoryId"
        WHERE ${scopeSql(ctx, f, range)} AND (e."categoryId" = ANY(${[...travelIds]}) OR e."subcategoryId" = ANY(${[...travelIds]}))
        GROUP BY c.name, e.country`
    : [];
  const travelTotal = travelRows.reduce((a, r) => a.plus(dec(s(r.total))), dec(0));
  const travelByCat = new Map<string, number>();
  const travelByCountry = new Map<string, number>();
  for (const r of travelRows) {
    travelByCat.set(r.cat ?? "Autre", (travelByCat.get(r.cat ?? "Autre") ?? 0) + Number(s(r.total)));
    if (r.country) travelByCountry.set(r.country, (travelByCountry.get(r.country) ?? 0) + Number(s(r.total)));
  }

  // FX impact (indicative): historical conversion vs latest cached rate for each foreign currency.
  const foreign = currencies.filter((c) => c.currency !== cur);
  const latestRates = await Promise.all(
    foreign.map((c) => db.exchangeRate.findFirst({ where: { base: c.currency, quote: cur }, orderBy: { rateDate: "desc" } })),
  );
  const fx = foreign.map((c, i) => {
    const latest = latestRates[i];
    const atLatest = latest ? dec(c.original).mul(dec(latest.rate.toString())) : null;
    return { ...c, latestRate: latest?.rate.toString() ?? null, latestDate: latest?.rateDate.toISOString().slice(0, 10) ?? null, impact: atLatest ? atLatest.minus(dec(c.base)).toFixed(2) : null };
  });
  const foreignBase = foreign.reduce((a, c) => a.plus(dec(c.base)), dec(0));

  const forecast = forecastNext(trend, 3);
  const trendData = [
    ...trend.map((t) => ({ label: t.label, value: Number(t.total), compare: Number(t.previousYear), href: expensesHref({ ...f, from: `${t.month}-01`, to: lastDay(t.month) }) })),
    ...forecast.map((p, i) => ({ label: p.label, value: undefined as unknown as number, forecast: Number(p.forecast), ...(i === 0 ? {} : {}) })),
  ];
  // Join the forecast line to the last actual point.
  if (forecast.length && trendData.length > forecast.length) (trendData[trend.length - 1] as { forecast?: number }).forecast = Number(trend[trend.length - 1].total);

  const yoyTotal = dec(s(yoy[0].total));
  const yoyDelta = yoyTotal.isZero() ? null : dec(kpis.total).minus(yoyTotal).div(yoyTotal).mul(100).toDecimalPlaces(1).toNumber();
  const subsMonthly = subs.reduce((a, x) => a.plus(dec(x.monthlyBase.toString())), dec(0));

  return (
    <>
      <PageHeader title="Analyses" description={<>Tous les montants en {cur} au taux historique figé sur chaque dépense · {range.label}</>} />
      <FiltersBar options={options} showUsers={ctx.can("expense:read:all")} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Dépenses totales" value={formatMoney(kpis.total, cur)} sub={`${kpis.count} dépense${kpis.count > 1 ? "s" : ""}`} />
        <Kpi label="vs période précédente" value={formatMoney(kpis.previousTotal, cur)} delta={kpis.deltaPct} />
        <Kpi label="vs même période l’an dernier" value={formatMoney(yoyTotal.toFixed(2), cur)} delta={yoyDelta} />
        <Kpi label="Dépense moyenne" value={formatMoney(kpis.average, cur)} sub={`Professionnel ${formatMoney(kpis.business, cur, undefined, { compact: true })} · Personnel ${formatMoney(kpis.personal, cur, undefined, { compact: true })}`} />
      </div>

      <Card className="mt-4">
        <CardHeader>
          <div>
            <CardTitle>Dépenses mensuelles · 12 derniers mois</CardTitle>
            <p className="mt-0.5 text-xs text-subtle">Tirets gris : même mois l’an dernier · pointillés : prévision indicative (tendance + saisonnalité, pas une prédiction)</p>
          </div>
        </CardHeader>
        <CardContent><AreaTrend data={trendData} currency={cur} height={280} /></CardContent>
      </Card>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Par catégorie</CardTitle></CardHeader>
          <CardContent><DonutBreakdown items={categories.map((c) => ({ key: c.id ?? "none", label: c.name, value: Number(c.total), color: c.color, href: expensesHref({ ...f, range, category: c.id ?? undefined }) }))} currency={cur} /></CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Principaux fournisseurs</CardTitle><Link href="/suppliers" className="text-xs text-brand">Tous les fournisseurs</Link></CardHeader>
          <CardContent><BarBreakdown items={suppliers.map((m) => ({ key: m.id ?? m.name, label: m.name, value: Number(m.total), secondary: `${m.count}×`, href: m.id ? expensesHref({ ...f, range, supplier: m.id }) : undefined }))} currency={cur} /></CardContent>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader><CardTitle>Par projet</CardTitle></CardHeader>
          <CardContent><BarBreakdown items={projects.map((p) => ({ key: p.id ?? "none", label: p.name, value: Number(p.total), color: p.color, href: p.id ? expensesHref({ ...f, range, project: p.id }) : undefined }))} currency={cur} max={6} /></CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Par pays</CardTitle></CardHeader>
          <CardContent><BarBreakdown items={countries.map((c) => ({ key: c.id ?? "none", label: c.id ?? "Inconnu", value: Number(c.total), secondary: `${c.count}×`, href: c.id ? expensesHref({ ...f, range, country: c.id }) : undefined }))} currency={cur} max={6} /></CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Par moyen de paiement</CardTitle></CardHeader>
          <CardContent><BarBreakdown items={payments.map((c) => ({ key: c.id ?? "none", label: c.id ? (PAYMENT_LABEL[c.id] ?? c.id.replace(/_/g, " ")) : "Inconnu", value: Number(c.total), href: c.id ? expensesHref({ ...f, range, payment: c.id }) : undefined }))} currency={cur} max={6} /></CardContent>
        </Card>
      </div>

      {users.length > 1 && (
        <Card className="mt-4">
          <CardHeader><CardTitle>Par personne</CardTitle></CardHeader>
          <CardContent><BarBreakdown items={users.map((u) => ({ key: u.id ?? "x", label: u.name, value: Number(u.total), secondary: `${u.count}×`, href: u.id ? expensesHref({ ...f, range, user: u.id }) : undefined }))} currency={cur} /></CardContent>
        </Card>
      )}

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Comparaison annuelle</CardTitle></CardHeader>
          <CardContent>
            <StackedMonthly data={trend.map((t) => ({ label: t.label, thisYear: Number(t.total), lastYear: Number(t.previousYear), href: expensesHref({ ...f, from: `${t.month}-01`, to: lastDay(t.month) }) }))} series={[{ key: "lastYear", name: "Année précédente", color: "var(--chart-8)" }, { key: "thisYear", name: "Année en cours", color: "var(--brand)" }]} currency={cur} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Remboursements</CardTitle><Link href="/reports" className="text-xs text-brand">Notes de frais</Link></CardHeader>
          <CardContent>
            <StackedMonthly data={reimb.map((r) => ({ label: r.label, claimed: Number(r.claimed), reimbursed: Number(r.reimbursed) }))} series={[{ key: "claimed", name: "Dépenses remboursables", color: "var(--chart-3)" }, { key: "reimbursed", name: "Remboursé", color: "var(--chart-2)" }]} currency={cur} />
          </CardContent>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><Plane className="size-4" />Déplacements</CardTitle>
            <span className="tabular text-sm font-semibold">{formatMoney(travelTotal.toFixed(2), cur)}</span>
          </CardHeader>
          <CardContent className="grid gap-6 sm:grid-cols-2">
            <div>
              <p className="mb-2 text-xs text-muted">Par type</p>
              <BarBreakdown items={[...travelByCat].sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ key: k, label: k, value: v }))} currency={cur} emptyLabel="Aucun déplacement sur cette période" />
            </div>
            <div>
              <p className="mb-2 text-xs text-muted">Par destination</p>
              <BarBreakdown items={[...travelByCountry].sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ key: k, label: k, value: v, href: expensesHref({ ...f, range, country: k }) }))} currency={cur} emptyLabel="—" />
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><Globe2 className="size-4" />Devises étrangères</CardTitle>
            <span className="text-xs text-muted">{kpis.total !== "0.00" ? Math.round(foreignBase.div(dec(kpis.total)).mul(100).toNumber()) : 0} % des dépenses</span>
          </CardHeader>
          <CardContent>
            {fx.length === 0 ? <p className="py-8 text-center text-sm text-muted">Toutes les dépenses sont en {cur}.</p> : (
              <div className="-mx-1 overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-left text-xs text-muted">
                    <tr><th className="px-1 pb-2 font-medium">Devise</th><th className="px-1 pb-2 text-right font-medium">Montant d’origine</th><th className="px-1 pb-2 text-right font-medium">En {cur}</th><th className="px-1 pb-2 text-right font-medium">Taux moyen</th><th className="px-1 pb-2 text-right font-medium" title="Écart si la conversion se faisait au dernier taux en cache plutôt qu’au taux historique">Effet de change*</th></tr>
                  </thead>
                  <tbody className="tabular">
                    {fx.map((c) => (
                      <tr key={c.currency} className="border-t border-border">
                        <td className="px-1 py-2"><Link className="font-medium hover:text-brand" href={expensesHref({ ...f, range, currency: c.currency })}>{c.currency}</Link> <span className="text-xs text-muted">{c.count}×</span></td>
                        <td className="px-1 py-2 text-right">{formatMoney(c.original, c.currency)}</td>
                        <td className="px-1 py-2 text-right">{formatMoney(c.base, cur)}</td>
                        <td className="px-1 py-2 text-right text-muted">{c.avgRate ?? "—"}</td>
                        <td className={cn("px-1 py-2 text-right", c.impact && Number(c.impact) > 0 ? "text-danger" : c.impact && Number(c.impact) < 0 ? "text-success" : "text-muted")}>{c.impact ? formatMoney(c.impact, cur, undefined, { sign: true }) : "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="mt-2 text-[11px] text-subtle">*Indicatif : coût de ces mêmes dépenses au dernier taux disponible. Les montants enregistrés ne changent jamais.</p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><Repeat className="size-4" />Dépenses récurrentes</CardTitle>
            <Link href="/suppliers/subscriptions" className="text-xs text-brand">Gérer</Link>
          </CardHeader>
          <CardContent>
            <div className="mb-4 flex gap-6">
              <div><div className="text-xs text-muted">Par mois</div><div className="tabular text-lg font-semibold">{formatMoney(subsMonthly.toFixed(2), cur)}</div></div>
              <div><div className="text-xs text-muted">Estimation annuelle</div><div className="tabular text-lg font-semibold">{formatMoney(subsMonthly.mul(12).toFixed(2), cur)}</div></div>
            </div>
            <BarBreakdown items={subs.map((x) => ({ key: x.id, label: x.merchant.name, value: Number(x.monthlyBase), secondary: `${FREQ_LABEL[x.frequency] ?? x.frequency}${x.status === "DETECTED" ? " · à confirmer" : ""}`, href: `/suppliers/${x.merchantId}` }))} currency={cur} max={6} emptyLabel="Aucune dépense récurrente détectée pour l’instant" />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Budgets · période en cours</CardTitle>
            {ctx.can("categories:manage") && <BudgetDialog categories={options.categories.filter((c) => !c.parentId)} projects={options.projects} currency={cur} />}
          </CardHeader>
          <CardContent>
            {budgets.length === 0 ? <p className="py-8 text-center text-sm text-muted">Aucun budget pour l’instant. Définissez-en un par catégorie ou par projet pour suivre le réalisé.</p> : (
              <ul className="space-y-4">
                {budgets.map((b) => (
                  <li key={b.id}>
                    <div className="flex items-center justify-between gap-2 text-sm">
                      <span className="min-w-0 truncate font-medium">{b.name} <span className="text-xs font-normal text-muted">{PERIOD_LABEL[b.period] ?? b.period}{b.categoryName ? ` · ${b.categoryName}` : ""}{b.projectName ? ` · ${b.projectName}` : ""}</span></span>
                      <span className="flex items-center gap-1">
                        <span className="tabular text-xs text-muted">{formatMoney(b.spent, cur, undefined, { compact: true })} / {formatMoney(b.amount, cur, undefined, { compact: true })}</span>
                        {ctx.can("categories:manage") && <BudgetDialog budget={b} categories={options.categories.filter((c) => !c.parentId)} projects={options.projects} currency={cur} />}
                      </span>
                    </div>
                    <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-valuenow={Math.round(b.pct)} aria-valuemin={0} aria-valuemax={100} aria-label={`Budget ${b.name} consommé`}>
                      <div className={cn("h-full rounded-full", b.pct >= 100 ? "bg-danger" : b.pct >= b.alertAtPercent ? "bg-warning" : "bg-success")} style={{ width: `${Math.min(100, b.pct)}%` }} />
                    </div>
                    {b.pct >= b.alertAtPercent && <Badge tone={b.pct >= 100 ? "danger" : "warning"} className="mt-1.5">{b.pct >= 100 ? "Budget dépassé" : `${Math.round(b.pct)}\u00a0% consommé`}</Badge>}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}

function lastDay(month: string) {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

function Kpi({ label, value, sub, delta }: { label: string; value: string; sub?: string; delta?: number | null }) {
  return (
    <Card className="p-4">
      <div className="text-xs text-muted">{label}</div>
      <div className="tabular mt-1 truncate text-lg font-semibold tracking-tight sm:text-xl">{value}</div>
      {delta !== undefined && delta !== null ? (
        <div className={cn("mt-1 inline-flex items-center gap-0.5 text-xs font-medium", delta > 0 ? "text-danger" : "text-success")}>
          {delta > 0 ? <ArrowUpRight className="size-3.5" /> : <ArrowDownRight className="size-3.5" />}{Math.abs(delta)}\u00a0%
        </div>
      ) : sub ? <div className="mt-1 truncate text-xs text-muted">{sub}</div> : delta === null ? <div className="mt-1 text-xs text-subtle">aucune donnée de comparaison</div> : null}
    </Card>
  );
}
