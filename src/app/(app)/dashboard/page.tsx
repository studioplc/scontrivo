import Link from "next/link";
import { ArrowDownRight, ArrowUpRight, Camera, FileWarning, Inbox, Loader2, PenLine, Receipt, Sparkles, Wallet } from "lucide-react";
import { requirePageContext } from "@/server/tenancy";
import { db } from "@/server/db";
import { getKpis, getMonthlyTrend, getByCategory, getTopSuppliers, getRecentExpenses, getInsights, forecastNext } from "@/server/analytics";
import { rangeQuery, resolveRange } from "@/components/shell/period";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/misc";
import { AreaTrend, BarBreakdown, DonutBreakdown } from "@/components/charts";
import { InsightsList } from "@/components/analytics/insights-list";
import { formatMoney } from "@/lib/money";
import { cn, formatDate } from "@/lib/utils";
import { BRAND } from "@/lib/brand";
import { Suspense } from "react";
import { PeriodPicker } from "@/components/shell/period-picker";

export const metadata = { title: "Tableau de bord" };

export default async function DashboardPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const ctx = await requirePageContext();
  const sp = await searchParams;
  const range = resolveRange(sp, "this-month");
  const cur = ctx.org.baseCurrency;
  const anyExpense = await db.expense.findFirst({ where: { organizationId: ctx.orgId, deletedAt: null }, select: { id: true } });
  const anyDoc = anyExpense ? true : !!(await db.document.findFirst({ where: { organizationId: ctx.orgId }, select: { id: true } }));
  const firstName = ctx.user.name?.split(" ")[0] ?? "";
  const hello = (word: string) => (firstName ? `${word}, ${firstName}` : word);

  if (!anyExpense && !anyDoc) {
    return (
      <div className="mx-auto max-w-3xl">
        <h1 className="text-2xl font-semibold tracking-tight">{hello("Bienvenue")}</h1>
        <p className="mt-1 text-muted">{BRAND.tagline}</p>
        <div className="mt-8 grid gap-4 sm:grid-cols-3">
          {[
            { href: "/capture", icon: Camera, title: "Capturer un justificatif", text: "Utilisez l’appareil photo de votre téléphone — les bords sont détectés et l’image améliorée." },
            { href: "/inbox?upload=1", icon: Receipt, title: "Importer des fichiers", text: "Déposez des PDF, photos ou fichiers HEIC. Ils sont analysés en arrière-plan." },
            { href: "/expenses/new", icon: PenLine, title: "Saisir une dépense", text: "Pas de justificatif sous la main ? Saisissez la dépense à la main et joignez le document plus tard." },
          ].map((s) => (
            <Link key={s.href} href={s.href} className="group rounded-2xl border border-border bg-surface p-5 shadow-card transition hover:-translate-y-0.5 hover:shadow-pop">
              <s.icon className="size-6 text-brand" /><div className="mt-3 font-medium">{s.title}</div><p className="mt-1 text-sm text-muted">{s.text}</p>
            </Link>
          ))}
        </div>
        <EmptyState className="mt-6" icon={Wallet} title="Aucune dépense pour l’instant" description="Votre tableau de bord se remplit dès que votre premier justificatif est analysé." />
      </div>
    );
  }

  const [kpis, trend, byCat, suppliers, recent, insights] = await Promise.all([
    getKpis(ctx, range), getMonthlyTrend(ctx, 12), getByCategory(ctx, range), getTopSuppliers(ctx, range, 6), getRecentExpenses(ctx, 8), getInsights(ctx, 5),
  ]);
  const forecast = forecastNext(trend, 2);
  const trendData = [
    ...trend.map((p) => ({ label: p.label, value: Number(p.total), compare: Number(p.previousYear), href: `/expenses?from=${p.month}-01&to=${p.month}-31` })),
    ...forecast.map((p) => ({ label: p.label, value: NaN, forecast: Number(p.forecast) })),
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{hello(greeting())}</h1>
          <p className="text-sm text-muted">{range.label} · montants en {cur}</p>
        </div>
        <div className="flex flex-wrap gap-2"><Suspense><PeriodPicker defaultPeriod="this-month" /></Suspense><Button variant="secondary" asChild><Link href="/inbox?upload=1">Importer</Link></Button><Button asChild><Link href="/capture"><Camera />Capturer</Link></Button></div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Dépenses" value={formatMoney(kpis.total, cur)} delta={kpis.deltaPct} sub={`vs ${formatMoney(kpis.previousTotal, cur, undefined, { compact: true })} sur la période précédente`} href="/expenses" primary />
        <Kpi label="Depuis le début de l’année" value={formatMoney(kpis.ytd, cur)} sub={`Depuis le 1er janvier · ${kpis.count} sur la période`} href="/analytics?period=ytd" />
        <Kpi label="À rembourser" value={formatMoney(kpis.toReimburse, cur)} sub={`${formatMoney(kpis.reimbursed, cur, undefined, { compact: true })} remboursés`} href="/expenses?reimbursement=PENDING" />
        <Kpi label="Dépense moyenne" value={formatMoney(kpis.average, cur)} sub={`${kpis.receiptsCount} avec justificatif`} href="/analytics" />
      </div>

      {(kpis.needsReview > 0 || kpis.processing > 0) && (
        <div className="flex flex-wrap gap-2">
          {kpis.needsReview > 0 && <Alert href="/inbox?tab=attention" icon={FileWarning} tone="warning" text={`${kpis.needsReview} justificatif${kpis.needsReview > 1 ? "s" : ""} à vérifier`} />}
          {kpis.processing > 0 && <Alert href="/inbox?tab=processing" icon={Loader2} tone="brand" text={`${kpis.processing} en cours d’analyse`} spin />}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="p-5 lg:col-span-2">
          <div className="mb-3 flex items-center justify-between"><h2 className="text-sm font-semibold">Dépenses mensuelles</h2><span className="text-xs text-muted">12 derniers mois · tirets = année précédente{forecast.length ? " · pointillés = prévision indicative" : ""}</span></div>
          <AreaTrend data={trendData} currency={cur} height={250} />
        </Card>
        <Card className="p-5">
          <h2 className="mb-3 text-sm font-semibold">Par catégorie</h2>
          <DonutBreakdown items={byCat.map((c) => ({ key: c.id ?? "none", label: c.name, value: Number(c.total), color: c.color, share: c.share, href: c.id ? `/expenses?category=${c.id}&${rangeQuery(range)}` : undefined }))} currency={cur} />
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="p-5">
          <div className="mb-3 flex items-center justify-between"><h2 className="text-sm font-semibold">Principaux fournisseurs</h2><Link href="/suppliers" className="text-xs text-brand">Tout voir</Link></div>
          <BarBreakdown items={suppliers.map((s) => ({ key: s.id ?? s.name, label: s.name, value: Number(s.total), secondary: `${s.count}×`, href: s.id ? `/suppliers/${s.id}` : undefined }))} currency={cur} max={6} />
        </Card>
        <Card className="p-5">
          <div className="mb-3 flex items-center justify-between"><h2 className="text-sm font-semibold">Dépenses récentes</h2><Link href="/expenses" className="text-xs text-brand">Tout voir</Link></div>
          <ul className="divide-y divide-border">
            {recent.map((e) => (
              <li key={e.id}><Link href={`/expenses/${e.id}`} className="-mx-2 flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-surface-2">
                <span className="size-2 shrink-0 rounded-full" style={{ background: e.categoryColor ?? "var(--fg-subtle)" }} />
                <div className="min-w-0 flex-1"><div className="truncate text-sm font-medium">{e.merchantName ?? e.description ?? "Sans titre"}</div><div className="text-xs text-muted">{formatDate(e.date)} · {e.categoryName ?? "Sans catégorie"}</div></div>
                <div className="text-right text-sm tabular">{formatMoney(e.total, e.currency)}{e.currency !== cur && <div className="text-[11px] text-muted">{formatMoney(e.baseAmount, cur)}</div>}</div>
              </Link></li>
            ))}
          </ul>
        </Card>
        <Card className="p-5">
          <div className="mb-1 flex items-center gap-2"><Sparkles className="size-4 text-brand" /><h2 className="text-sm font-semibold">Suggestions</h2></div>
          <p className="mb-3 text-[11px] text-muted">Suggestions automatiques issues de vos données — vérifiez-les avant d’agir.</p>
          {insights.length ? <InsightsList insights={insights} /> : <p className="text-sm text-muted">Rien d’inhabituel détecté.</p>}
        </Card>
      </div>
    </div>
  );
}

function greeting() {
  const h = Number(new Intl.DateTimeFormat("fr-FR", { hour: "numeric", hour12: false, timeZone: "Europe/Paris" }).format(new Date()));
  return h >= 5 && h < 18 ? "Bonjour" : "Bonsoir";
}

function Kpi({ label, value, sub, delta, href, primary }: { label: string; value: string; sub?: string; delta?: number | null; href: string; primary?: boolean }) {
  const up = (delta ?? 0) > 0;
  return (
    <Link href={href} className={cn("rounded-2xl border border-border p-4 shadow-card transition hover:shadow-pop", primary ? "bg-ink text-white dark:bg-brand/15 dark:text-fg" : "bg-surface")}>
      <div className={cn("text-xs font-medium", primary ? "text-white/70 dark:text-muted" : "text-muted")}>{label}</div>
      <div className="mt-1.5 truncate text-xl font-semibold tabular sm:text-2xl">{value}</div>
      <div className={cn("mt-1 flex items-center gap-1 text-xs", primary ? "text-white/70 dark:text-muted" : "text-muted")}>
        {delta != null && <span className={cn("inline-flex items-center font-medium", up ? "text-danger" : "text-success")}>{up ? <ArrowUpRight className="size-3.5" /> : <ArrowDownRight className="size-3.5" />}{Math.abs(delta)} %</span>}
        <span className="truncate">{sub}</span>
      </div>
    </Link>
  );
}

function Alert({ href, icon: Icon, text, tone, spin }: { href: string; icon: typeof Inbox; text: string; tone: "warning" | "brand" | "muted"; spin?: boolean }) {
  return <Link href={href} className={cn("inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm font-medium", tone === "warning" ? "border-warning/40 bg-warning-soft text-warning" : tone === "brand" ? "border-brand/30 bg-brand-soft text-brand" : "border-border bg-surface text-muted")}><Icon className={cn("size-4", spin && "animate-spin")} />{text}</Link>;
}
