"use client";
import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, CreditCard, ExternalLink, Loader2, Minus } from "lucide-react";
import { cancelPendingChange, cancelSubscription, changePlan, openCustomerPortal, previewPlanChange, resumeSubscription, type ChangePreview } from "@/server/billing/actions";
import { changeKind } from "@/server/billing/rules";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { CREDIT_PACKS, PLAN_IDS, formatPrice, type BillingInterval, type PlanId, type PlanVersion } from "@/lib/plans";
import { PLAN_NAME, planFeatures, priceLines } from "./labels";
import { cn, formatDate } from "@/lib/utils";

export type CurrentBilling = {
  planId: PlanId;
  interval: BillingInterval;
  paid: boolean;
  provider: string | null;
  status: string | null;
  cancelAtPeriodEnd: boolean;
  periodEnd: string | null;
  pendingPlanId: PlanId | null;
  pendingInterval: BillingInterval | null;
  pendingChangeAt: string | null;
  hasCustomer: boolean;
};

const fmtDate = (iso: string) => formatDate(iso, "fr-FR", { day: "numeric", month: "long", year: "numeric" });
const fmtMoney = (minor: number, currency: string) => new Intl.NumberFormat("fr-FR", { style: "currency", currency: currency.toUpperCase() }).format(minor / 100);

/** Plan switching, cancellation / resume and Customer Portal access. All decisions are re-checked server-side. */
export function BillingPortal({ current, plans, configured }: { current: CurrentBilling; plans: PlanVersion[]; configured: boolean }) {
  const router = useRouter();
  const [interval, setInterval] = useState<BillingInterval>(current.paid ? current.interval : "month");
  const [target, setTarget] = useState<{ planId: PlanId; interval: BillingInterval } | null>(null);
  const [preview, setPreview] = useState<ChangePreview | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [pending, start] = useTransition();
  const stripeManaged = current.paid && current.provider === "stripe";

  const run = (fn: () => Promise<{ ok: boolean; error?: string; message?: string; data?: unknown }>, after?: () => void) =>
    start(async () => {
      const r = await fn();
      if (!r.ok) return void toast.error(r.error);
      toast.success(typeof r.data === "string" ? r.data : r.message ?? "Enregistré");
      after?.();
      router.refresh();
    });

  const choose = (planId: PlanId) => {
    const t = { planId, interval };
    setTarget(t);
    setPreview(null);
    start(async () => {
      const r = await previewPlanChange(t);
      if (!r.ok) {
        setTarget(null);
        return void toast.error(r.error);
      }
      setPreview(r.data ?? null);
    });
  };

  const portal = () =>
    start(async () => {
      const r = await openCustomerPortal();
      if (!r.ok) return void toast.error(r.error);
      if (r.data?.url) window.location.assign(r.data.url);
    });

  return (
    <div className="space-y-6">
      {/* Subscription actions */}
      {current.paid && (
        <div className="flex flex-wrap items-center gap-2">
          {stripeManaged && configured && current.hasCustomer && (
            <Button variant="secondary" onClick={portal} disabled={pending}><CreditCard />Moyen de paiement et factures<ExternalLink className="opacity-60" /></Button>
          )}
          {stripeManaged && configured && current.pendingPlanId && (
            <Button variant="ghost" disabled={pending} onClick={() => run(() => cancelPendingChange())}>Annuler le changement programmé</Button>
          )}
          {stripeManaged && configured && (current.cancelAtPeriodEnd ? (
            <Button disabled={pending} onClick={() => run(() => resumeSubscription())}>Reprendre l’abonnement</Button>
          ) : (
            <Button variant="ghost" className="text-danger hover:text-danger" disabled={pending} onClick={() => setConfirmCancel(true)}>Résilier l’abonnement</Button>
          ))}
          {current.provider === "manual" && <p className="text-sm text-muted">Abonnement attribué manuellement par l’opérateur du service.</p>}
        </div>
      )}

      {/* Plans */}
      <div>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-[15px] font-semibold tracking-tight">Forfaits</h2>
          <div className="inline-flex rounded-lg border border-border p-0.5 text-xs" role="group" aria-label="Périodicité">
            {(["month", "year"] as const).map((iv) => (
              <button key={iv} type="button" onClick={() => setInterval(iv)} aria-pressed={iv === interval} className={cn("rounded-md px-3 py-1 font-medium", iv === interval ? "bg-brand text-white" : "text-muted hover:text-fg")}>
                {iv === "month" ? "Mensuel" : "Annuel (≈ 16,5 % d’économie)"}
              </button>
            ))}
          </div>
        </div>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          {PLAN_IDS.map((id) => {
            const p = plans.find((x) => x.id === id)!;
            const isCurrent = current.planId === id && (id === "free" || current.interval === interval);
            const price = id === "free" ? { main: "$0", sub: "Sans carte bancaire" } : priceLines(p, interval);
            const kind = changeKind({ planId: current.planId, interval: current.interval }, { planId: id, interval });
            return (
              <Card key={id} className={cn("flex flex-col p-4", isCurrent && "border-brand ring-2 ring-[var(--ring)]")}>
                <div className="flex items-center justify-between">
                  <h3 className="font-semibold">{PLAN_NAME[id]}</h3>
                  {isCurrent ? <Badge tone="brand">Forfait actuel</Badge> : current.pendingPlanId === id && current.pendingInterval === interval ? <Badge tone="warning">Programmé</Badge> : null}
                </div>
                <div className="tabular mt-2 text-xl font-semibold tracking-tight">{price.main}</div>
                <div className="min-h-4 text-xs text-muted">{price.sub}</div>
                <ul className="mt-3 flex-1 space-y-1 text-xs">
                  {planFeatures(p).map((f) => (
                    <li key={f.label} className={cn("flex gap-1.5", !f.included && "text-subtle")}>
                      {f.included ? <Check className="mt-px size-3.5 shrink-0 text-success" /> : <Minus className="mt-px size-3.5 shrink-0" />}
                      {f.label}
                    </li>
                  ))}
                </ul>
                <div className="mt-4">
                  {isCurrent ? null : !current.paid ? (
                    id === "free" ? null : (
                      <Button asChild className="w-full" size="sm"><Link href={`/checkout?plan=${id}&interval=${interval}`}>Choisir {PLAN_NAME[id]}</Link></Button>
                    )
                  ) : !stripeManaged ? null : id === "free" ? (
                    !current.cancelAtPeriodEnd && <Button variant="secondary" className="w-full" size="sm" disabled={pending || !configured} onClick={() => setConfirmCancel(true)}>Revenir au Free</Button>
                  ) : kind === "none" ? null : (
                    <Button variant={kind === "upgrade" ? "primary" : "secondary"} className="w-full" size="sm" disabled={pending || !configured} onClick={() => choose(id)}>
                      {kind === "upgrade" ? `Passer à ${PLAN_NAME[id]}` : `Rétrograder vers ${PLAN_NAME[id]}`}
                    </Button>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
        {!configured && current.paid && <p className="mt-2 text-xs text-muted">Les changements de forfait en ligne nécessitent la configuration du paiement sur ce serveur.</p>}
      </div>

      {/* Credit packs — not active */}
      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold">Packs de scans supplémentaires</h3>
            <p className="text-xs text-muted">{CREDIT_PACKS.map((c) => `${c.scans} scans pour ${formatPrice(c.priceCents)}`).join(" · ")} — à l’étude, non disponibles à l’achat.</p>
          </div>
          <Button size="sm" variant="secondary" disabled aria-disabled>Bientôt disponible</Button>
        </div>
      </Card>

      {/* Change confirmation */}
      <Dialog open={!!target} onOpenChange={(o) => !o && setTarget(null)}>
        <DialogContent title={target ? `Passer au forfait ${PLAN_NAME[target.planId]} (${target.interval === "year" ? "annuel" : "mensuel"})` : ""}>
          {!preview ? (
            <div className="flex items-center gap-2 py-6 text-sm text-muted"><Loader2 className="size-4 animate-spin" />Calcul du montant auprès de Stripe…</div>
          ) : preview.kind === "upgrade" ? (
            <div className="space-y-3 text-sm">
              <p>La mise à niveau est <b>immédiate</b>. Montant facturé maintenant, au prorata de la période en cours :</p>
              <p className="tabular text-2xl font-semibold">{fmtMoney(preview.amountDue, preview.currency)}</p>
              <p className="text-xs text-muted">Montant calculé par Stripe, taxes éventuelles comprises. Le nouveau forfait est appliqué une fois ce paiement confirmé.</p>
            </div>
          ) : preview.kind === "downgrade" ? (
            <p className="text-sm">Le changement s’appliquera au prochain renouvellement, le <b>{fmtDate(preview.effectiveAt)}</b>. Vous conservez votre forfait actuel d’ici là. Aucun remboursement au prorata n’est effectué.</p>
          ) : (
            <p className="text-sm">Vous êtes déjà sur ce forfait.</p>
          )}
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setTarget(null)}>Annuler</Button>
            {preview && preview.kind !== "none" && target && (
              <Button disabled={pending} onClick={() => run(() => changePlan({ ...target, prorationDate: preview.kind === "upgrade" ? preview.prorationDate : undefined }), () => setTarget(null))}>
                {pending && <Loader2 className="animate-spin" />}{preview.kind === "upgrade" ? "Confirmer et payer" : "Programmer le changement"}
              </Button>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Cancellation — plain, no retention flow */}
      <Dialog open={confirmCancel} onOpenChange={setConfirmCancel}>
        <DialogContent title="Résilier l’abonnement" description={current.periodEnd ? `Votre forfait reste actif jusqu’au ${fmtDate(current.periodEnd)}, puis votre organisation passera au forfait Free.` : undefined}>
          <ul className="list-disc space-y-1 pl-5 text-sm text-muted">
            <li>Aucun nouveau prélèvement ne sera effectué.</li>
            <li>Vos dépenses et justificatifs restent consultables et exportables.</li>
            <li>Vous pouvez reprendre l’abonnement à tout moment avant cette date.</li>
          </ul>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setConfirmCancel(false)}>Fermer</Button>
            <Button variant="danger" disabled={pending} onClick={() => run(() => cancelSubscription(), () => setConfirmCancel(false))}>{pending && <Loader2 className="animate-spin" />}Confirmer la résiliation</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
