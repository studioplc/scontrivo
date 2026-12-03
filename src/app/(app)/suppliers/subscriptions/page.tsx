import Link from "next/link";
import { Repeat, TrendingUp } from "lucide-react";
import { requirePageContext } from "@/server/tenancy";
import { db } from "@/server/db";
import { PageHeader, EmptyState } from "@/components/ui/misc";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { formatMoney, dec } from "@/lib/money";
import { formatDate } from "@/lib/utils";
import { SuppliersTabs } from "../tabs-nav";
import { SupplierAvatar } from "../avatar";
import { SubscriptionActions } from "./subscription-actions";
import { DetectButton } from "./detect-button";
import { freqLabel, FREQUENCY_UNIT, SUBSCRIPTION_STATUS_LABEL } from "../labels";

export const metadata = { title: "Abonnements" };

export default async function SubscriptionsPage({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const ctx = await requirePageContext();
  const { show } = await searchParams;
  const subs = await db.subscription.findMany({
    where: { organizationId: ctx.orgId, ...(show === "all" ? {} : { status: { in: ["DETECTED", "CONFIRMED"] } }) },
    include: { merchant: true },
    orderBy: [{ status: "asc" }, { monthlyBase: "desc" }],
  });
  const cur = ctx.org.baseCurrency;
  const active = subs.filter((s) => s.status === "CONFIRMED" || s.status === "DETECTED");
  const monthly = active.reduce((a, s) => a.plus(dec(s.monthlyBase.toString())), dec(0));
  const confirmed = subs.filter((s) => s.status === "CONFIRMED").reduce((a, s) => a.plus(dec(s.monthlyBase.toString())), dec(0));

  return (
    <>
      <PageHeader title="Fournisseurs" description="Les prélèvements récurrents sont détectés automatiquement — confirmez ceux qui sont de vrais abonnements." actions={ctx.can("expense:read:all") ? <DetectButton /> : null} />
      <SuppliersTabs active="subscriptions" />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card className="p-4"><div className="text-xs text-muted">Mensuel (confirmés + à confirmer)</div><div className="tabular mt-1 text-lg font-semibold">{formatMoney(monthly.toFixed(2), cur)}</div></Card>
        <Card className="p-4"><div className="text-xs text-muted">Estimation annuelle</div><div className="tabular mt-1 text-lg font-semibold">{formatMoney(monthly.mul(12).toFixed(2), cur)}</div></Card>
        <Card className="p-4"><div className="text-xs text-muted">Mensuel confirmé</div><div className="tabular mt-1 text-lg font-semibold">{formatMoney(confirmed.toFixed(2), cur)}</div></Card>
        <Card className="p-4"><div className="text-xs text-muted">À confirmer</div><div className="tabular mt-1 text-lg font-semibold">{subs.filter((s) => s.status === "DETECTED").length}</div></Card>
      </div>
      {subs.length === 0 ? (
        <Card><EmptyState icon={Repeat} title="Aucun prélèvement récurrent détecté" description="Nous recherchons au moins trois prélèvements du même fournisseur à intervalle régulier. Lancez la détection après avoir importé quelques mois de justificatifs." /></Card>
      ) : (
        <Card className="overflow-hidden">
          <ul className="divide-y divide-border">
            {subs.map((s) => {
              const h = (s.priceHistory as { date: string; amount: string }[] | null) ?? [];
              const up = h.length >= 2 && dec(h[h.length - 1].amount).gt(dec(h[h.length - 2].amount));
              const overdue = s.nextExpectedAt && s.nextExpectedAt.getTime() < Date.now() - 20 * 86400_000;
              return (
                <li key={s.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center">
                  <Link href={`/suppliers/${s.merchantId}`} className="flex min-w-0 flex-1 items-center gap-3">
                    <SupplierAvatar name={s.merchant.name} logoUrl={s.merchant.logoUrl} />
                    <span className="min-w-0">
                      <span className="flex items-center gap-2"><span className="truncate font-medium">{s.merchant.name}</span>
                        <Badge tone={s.status === "CONFIRMED" ? "success" : s.status === "DETECTED" ? "warning" : "neutral"}>{SUBSCRIPTION_STATUS_LABEL[s.status] ?? s.status.toLowerCase()}</Badge>
                      </span>
                      <span className="block text-xs text-muted">
                        {freqLabel(s.frequency)} · prochain ≈ {s.nextExpectedAt ? formatDate(s.nextExpectedAt) : "—"}
                        {overdue && <span className="text-warning"> · aucun prélèvement récent</span>}
                      </span>
                    </span>
                  </Link>
                  <div className="tabular text-sm sm:w-56 sm:text-right">
                    <div className="font-medium">{formatMoney(s.lastAmount.toString(), s.currency)} <span className="text-xs font-normal text-muted">/ {FREQUENCY_UNIT[s.frequency] ?? s.frequency}</span></div>
                    <div className="text-xs text-muted">≈ {formatMoney(s.monthlyBase.toString(), cur)}/mois · {formatMoney(dec(s.monthlyBase.toString()).mul(12).toFixed(2), cur)}/an</div>
                    {up && <div className="inline-flex items-center gap-1 text-xs text-danger"><TrendingUp className="size-3" />hausse de prix {h[h.length - 2].amount.replace(".", ",")} → {h[h.length - 1].amount.replace(".", ",")}</div>}
                  </div>
                  {ctx.can("categories:manage") && <SubscriptionActions id={s.id} status={s.status} className="sm:w-60 sm:justify-end" />}
                </li>
              );
            })}
          </ul>
        </Card>
      )}
      <p className="mt-3 text-xs text-muted">{show === "all" ? <Link className="text-brand" href="/suppliers/subscriptions">Masquer les abonnements ignorés et résiliés</Link> : <Link className="text-brand" href="/suppliers/subscriptions?show=all">Afficher les abonnements ignorés et résiliés</Link>} · La détection est heuristique — vérifiez chaque suggestion.</p>
    </>
  );
}
