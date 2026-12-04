import { AlertTriangle, FileText, Info } from "lucide-react";
import { requirePageContext } from "@/server/tenancy";
import { db } from "@/server/db";
import { usageSummary } from "@/server/billing/entitlements";
import { billingConfigured } from "@/server/billing/stripe";
import { PLAN_IDS, getPlan, type BillingInterval, type PlanId } from "@/lib/plans";
import { PageHeader, EmptyState } from "@/components/ui/misc";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { UsageMeter } from "@/components/billing/UsageMeter";
import { BillingPortal, type CurrentBilling } from "@/components/billing/BillingPortal";
import { INTERVAL_LABEL, PLAN_NAME, STATUS_LABEL, priceLines } from "@/components/billing/labels";
import { formatBytes, formatDate } from "@/lib/utils";

export const metadata = { title: "Facturation" };

const fmt = (d: Date) => formatDate(d, "fr-FR", { day: "numeric", month: "long", year: "numeric" });
const money = (minor: number, cur: string) => new Intl.NumberFormat("fr-FR", { style: "currency", currency: cur.toUpperCase() }).format(minor / 100);
const INVOICE_STATUS: Record<string, string> = { paid: "Payée", open: "À payer", draft: "Brouillon", void: "Annulée", uncollectible: "Irrécouvrable" };

export default async function BillingPage() {
  const ctx = await requirePageContext("billing:manage");
  const [u, invoices, customer] = await Promise.all([
    usageSummary(ctx.orgId),
    db.billingInvoice.findMany({ where: { organizationId: ctx.orgId }, orderBy: { issuedAt: "desc" }, take: 24 }),
    db.billingCustomer.findUnique({ where: { organizationId: ctx.orgId }, select: { organizationId: true } }),
  ]);
  const configured = billingConfigured();
  const sub = u.paid ? u.sub : null;
  const interval = (sub?.interval ?? "month") as BillingInterval;
  const status = sub ? STATUS_LABEL[sub.status] ?? { label: sub.status, tone: "neutral" as const } : null;
  const current: CurrentBilling = {
    planId: u.plan.id,
    interval,
    paid: u.paid,
    provider: sub?.provider ?? null,
    status: sub?.status ?? null,
    cancelAtPeriodEnd: !!sub?.cancelAtPeriodEnd,
    periodEnd: sub?.currentPeriodEnd.toISOString() ?? null,
    pendingPlanId: (sub?.pendingPlanId as PlanId | null) ?? null,
    pendingInterval: (sub?.pendingInterval as BillingInterval | null) ?? null,
    pendingChangeAt: sub?.pendingChangeAt?.toISOString() ?? null,
    hasCustomer: !!customer,
  };
  const scansLeft = Math.max(0, u.scans.limit - u.scans.used);

  return (
    <>
      <PageHeader title="Facturation" description="Forfait, consommation, factures et moyen de paiement de l’organisation. Prix en USD, hors taxes applicables." />
      <div className="space-y-6">
        {!u.enforced && (
          <Notice icon={Info} tone="brand" title="Limites de forfait désactivées sur ce serveur" body="BILLING_ENFORCED=false : aucune limite de quota, d’utilisateurs ou de fonctionnalité n’est appliquée (installation auto-hébergée). La consommation reste comptée à titre indicatif." />
        )}
        {!configured && (
          <Notice icon={Info} tone="neutral" title="Le paiement en ligne n’est pas encore activé sur ce serveur" body="Vous pouvez consulter les forfaits, mais aucune souscription ni aucun paiement n’est possible pour l’instant." />
        )}
        {sub?.status === "past_due" && (
          <Notice icon={AlertTriangle} tone="warning" title="Le dernier paiement a échoué" body="Stripe va retenter le prélèvement. Mettez à jour votre moyen de paiement pour éviter l’interruption du forfait. Vos données restent accessibles dans tous les cas." />
        )}

        {/* Current plan */}
        <Card className="p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-semibold tracking-tight">Forfait {PLAN_NAME[u.plan.id]}</h2>
                {status && <Badge tone={status.tone} dot>{status.label}</Badge>}
                {sub && <Badge>{INTERVAL_LABEL[interval]}</Badge>}
              </div>
              <p className="mt-1 text-sm text-muted">
                {sub
                  ? sub.cancelAtPeriodEnd
                    ? `Résilié — reste actif jusqu’au ${fmt(sub.currentPeriodEnd)}, puis passage au forfait Free.`
                    : `${sub.provider === "manual" ? "Valable" : "Renouvellement automatique"} jusqu’au ${fmt(sub.currentPeriodEnd)}.`
                  : "Gratuit, sans carte bancaire."}
                {sub?.pendingPlanId && sub.pendingChangeAt && ` Passage au forfait ${PLAN_NAME[sub.pendingPlanId as PlanId] ?? sub.pendingPlanId} (${INTERVAL_LABEL[(sub.pendingInterval ?? "month") as BillingInterval]}) le ${fmt(sub.pendingChangeAt)}.`}
              </p>
              <p className="mt-0.5 text-xs text-subtle">Version des conditions tarifaires : {u.plan.version}</p>
            </div>
            <div className="text-right">
              <div className="tabular text-xl font-semibold">{u.paid ? priceLines(u.plan, interval).main : "$0"}</div>
              {u.paid && interval === "year" && <div className="text-xs text-muted">{priceLines(u.plan, "year").sub}</div>}
            </div>
          </div>
        </Card>

        {/* Usage */}
        <section>
          <h2 className="mb-1 text-[15px] font-semibold tracking-tight">Consommation du cycle en cours</h2>
          <p className="mb-3 text-sm text-muted">Du {fmt(u.window.start)} au {fmt(new Date(u.window.end.getTime() - 1))}. Les quotas sont mutualisés pour l’organisation et renouvelés chaque mois, sans report.</p>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <UsageMeter
              label="Scans IA"
              used={u.scans.used}
              limit={u.scans.limit}
              hint={u.scans.used >= u.scans.limit ? "Quota atteint : nouvelles analyses en pause, saisie manuelle disponible." : `${scansLeft.toLocaleString("fr-FR")} restant${scansLeft > 1 ? "s" : ""} · 1 scan = 1 à 3 pages`}
            />
            <UsageMeter label="Assistant IA (requêtes)" used={u.assistant.used} limit={u.assistant.limit} hint={u.assistant.limit === 0 ? "Disponible à partir du forfait Pro." : undefined} />
            <UsageMeter label="Utilisateurs" used={u.seats.members} limit={u.seats.limit} hint={u.seats.invites ? `+ ${u.seats.invites} invitation${u.seats.invites > 1 ? "s" : ""} en attente` : undefined} />
            <UsageMeter label="Stockage des originaux" used={u.storage.usedBytes} limit={u.storage.limitBytes} format={(n) => formatBytes(n)} hint="Rien n’est jamais supprimé automatiquement." />
          </div>
        </section>

        <BillingPortal current={current} plans={PLAN_IDS.map((id) => getPlan(id))} configured={configured} />

        {/* Invoices */}
        <Card className="overflow-hidden">
          <div className="border-b border-border px-6 py-4">
            <h2 className="text-[15px] font-semibold">Factures</h2>
            <p className="text-sm text-muted">Émises par Stripe. Les données de carte ne sont jamais stockées par DolceBazar.</p>
          </div>
          {invoices.length === 0 ? (
            <EmptyState icon={FileText} title="Aucune facture pour l’instant" description="Les factures apparaîtront ici après le premier paiement." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-surface-2/50 text-left text-xs text-muted"><tr><th className="px-6 py-2 font-medium">Date</th><th className="font-medium">Numéro</th><th className="font-medium">Période</th><th className="font-medium">Statut</th><th className="text-right font-medium">Montant</th><th className="px-6 text-right font-medium"><span className="sr-only">Liens</span></th></tr></thead>
                <tbody className="divide-y divide-border">
                  {invoices.map((i) => (
                    <tr key={i.id}>
                      <td className="px-6 py-2">{fmt(i.issuedAt)}</td>
                      <td className="font-mono text-xs">{i.number ?? "—"}</td>
                      <td className="text-xs text-muted">{i.periodStart && i.periodEnd ? `${formatDate(i.periodStart, "fr-FR", { day: "numeric", month: "short" })} → ${formatDate(i.periodEnd, "fr-FR", { day: "numeric", month: "short", year: "numeric" })}` : "—"}</td>
                      <td><Badge tone={i.status === "paid" ? "success" : i.status === "open" ? "warning" : "neutral"}>{INVOICE_STATUS[i.status ?? ""] ?? i.status ?? "—"}</Badge></td>
                      <td className="tabular text-right">{money(i.status === "paid" ? i.amountPaid : i.total, i.currency)}</td>
                      <td className="space-x-3 px-6 text-right text-xs">
                        {i.hostedInvoiceUrl && <a className="text-brand hover:underline" href={i.hostedInvoiceUrl} target="_blank" rel="noopener noreferrer">Voir</a>}
                        {i.invoicePdf && <a className="text-brand hover:underline" href={i.invoicePdf} target="_blank" rel="noopener noreferrer">PDF</a>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
        <p className="text-xs text-muted">En cas de résiliation, vos dépenses et justificatifs restent consultables et exportables (Paramètres → Stockage → export complet). Les nouveaux traitements payants (analyse IA au-delà du forfait Free) sont suspendus.</p>
      </div>
    </>
  );
}

function Notice({ icon: Icon, title, body, tone }: { icon: typeof Info; title: string; body: string; tone: "brand" | "neutral" | "warning" }) {
  return (
    <div className={`flex gap-3 rounded-xl border p-4 text-sm ${tone === "warning" ? "border-warning/40 bg-warning-soft/50" : tone === "brand" ? "border-brand/30 bg-brand-soft/40" : "border-border bg-surface"}`} role="status">
      <Icon className={`mt-0.5 size-4 shrink-0 ${tone === "warning" ? "text-warning" : tone === "brand" ? "text-brand" : "text-muted"}`} />
      <div><p className="font-medium">{title}</p><p className="mt-0.5 text-muted">{body}</p></div>
    </div>
  );
}
