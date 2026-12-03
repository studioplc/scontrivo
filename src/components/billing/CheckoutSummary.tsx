"use client";
import { useState, useTransition } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { AlertTriangle, Check, Loader2, Lock, Minus } from "lucide-react";
import { startCheckout } from "@/server/billing/actions";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { UPLOAD_LIMITS, PAGES_PER_SCAN, type PlanVersion } from "@/lib/plans";
import { PLAN_NAME, planFeatures, priceLines } from "./labels";
import { cn } from "@/lib/utils";

/**
 * Pre-payment summary: plan, interval, price (yearly total + monthly equivalent), quotas, limits, taxes notice,
 * explicit consent, then redirect to Stripe's hosted Checkout. When payment isn't configured on this server,
 * the summary stays visible but no payment is offered.
 */
export function CheckoutSummary({ plan, interval, configured, canManage, canceled }: { plan: PlanVersion; interval: "month" | "year"; configured: boolean; canManage: boolean; canceled?: boolean }) {
  const [accepted, setAccepted] = useState(false);
  const [pending, start] = useTransition();
  const price = priceLines(plan, interval);
  const amount = interval === "month" ? price.main.replace(" / mois", "") : price.main.replace(" / an", "");

  const pay = () =>
    start(async () => {
      const r = await startCheckout({ planId: plan.id, interval, accepted });
      if (!r.ok) return void toast.error(r.error);
      if (r.data?.url) window.location.assign(r.data.url);
    });

  return (
    <div className="space-y-5">
      {canceled && (
        <div className="flex gap-3 rounded-xl border border-warning/40 bg-warning-soft/50 p-4 text-sm">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" />
          <p>Le paiement a été interrompu. Aucun montant n’a été prélevé et votre forfait n’a pas changé.</p>
        </div>
      )}
      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border px-6 py-5">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-semibold tracking-tight">Forfait {PLAN_NAME[plan.id]}</h2>
              <Badge tone="brand">{interval === "year" ? "Annuel" : "Mensuel"}</Badge>
            </div>
            <div className="mt-2 inline-flex rounded-lg border border-border p-0.5 text-xs" role="group" aria-label="Périodicité">
              {(["month", "year"] as const).map((iv) => (
                <Link key={iv} href={`/checkout?plan=${plan.id}&interval=${iv}`} replace scroll={false} aria-current={iv === interval ? "true" : undefined} className={cn("rounded-md px-3 py-1 font-medium", iv === interval ? "bg-brand text-white" : "text-muted hover:text-fg")}>
                  {iv === "month" ? "Mensuel" : "Annuel"}
                </Link>
              ))}
            </div>
          </div>
          <div className="text-right">
            <div className="tabular text-2xl font-semibold tracking-tight">{price.main}</div>
            {price.sub && <div className="text-xs text-muted">{price.sub}</div>}
            <div className="mt-1 text-xs text-subtle">USD, hors taxes applicables</div>
          </div>
        </div>

        <div className="grid gap-6 px-6 py-5 md:grid-cols-2">
          <section>
            <h3 className="mb-2 text-[11px] font-medium uppercase tracking-wide text-subtle">Inclus</h3>
            <ul className="space-y-1.5 text-sm">
              {planFeatures(plan).map((f) => (
                <li key={f.label} className={cn("flex gap-2", !f.included && "text-subtle")}>
                  {f.included ? <Check className="mt-0.5 size-4 shrink-0 text-success" /> : <Minus className="mt-0.5 size-4 shrink-0" />}
                  <span>{f.label}{!f.included && <span className="sr-only"> (non inclus)</span>}</span>
                </li>
              ))}
            </ul>
          </section>
          <section>
            <h3 className="mb-2 text-[11px] font-medium uppercase tracking-wide text-subtle">Limites et conditions</h3>
            <ul className="list-disc space-y-1.5 pl-4 text-sm text-muted">
              <li>1 scan = analyse IA d’un justificatif jusqu’à {PAGES_PER_SCAN} pages ; au-delà, 1 scan par groupe de {PAGES_PER_SCAN} pages.</li>
              <li>Les doublons exacts et les erreurs techniques ne consomment pas de scan.</li>
              <li>Fichiers : {UPLOAD_LIMITS.maxFileMb} Mo maximum, {UPLOAD_LIMITS.maxPdfPages} pages par PDF.</li>
              <li>Alertes à 80 % et 100 % du quota. Aucun dépassement n’est facturé : au-delà, l’analyse IA se met en pause et la saisie manuelle reste disponible.</li>
              <li>Renouvellement automatique {interval === "year" ? "chaque année" : "chaque mois"}. Les quotas se renouvellent chaque mois, y compris en annuel.</li>
              <li>Résiliation en libre-service à tout moment : l’accès payant reste actif jusqu’à la fin de la période réglée, vos données restent consultables et exportables.</li>
              <li>Taxes applicables calculées au moment du paiement, selon votre pays.</li>
            </ul>
          </section>
        </div>

        <div className="space-y-4 border-t border-border bg-surface-2/40 px-6 py-5">
          <div className="flex items-baseline justify-between text-sm">
            <span className="text-muted">Total {interval === "year" ? "annuel" : "mensuel"} (hors taxes)</span>
            <span className="tabular text-lg font-semibold">{amount}</span>
          </div>
          {!configured ? (
            <div className="flex gap-3 rounded-xl border border-border bg-surface p-4 text-sm" role="status">
              <Lock className="mt-0.5 size-4 shrink-0 text-muted" />
              <div>
                <p className="font-medium">Le paiement en ligne n’est pas encore activé sur ce serveur</p>
                <p className="mt-0.5 text-muted">Aucun paiement ne peut être effectué pour l’instant et aucun forfait payant ne sera activé. Vous pouvez continuer avec le forfait Free.</p>
              </div>
            </div>
          ) : !canManage ? (
            <p className="text-sm text-muted">Seuls les propriétaires et administrateurs de l’organisation peuvent souscrire un abonnement.</p>
          ) : (
            <>
              <label className="flex cursor-pointer items-start gap-3 text-sm">
                <input type="checkbox" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} className="mt-0.5 size-4 shrink-0 accent-[var(--brand)]" />
                <span>
                  J’accepte les conditions de l’offre ci-dessus et j’autorise un paiement récurrent de <b className="tabular">{amount}</b> (hors taxes) {interval === "year" ? "par an" : "par mois"}, renouvelé automatiquement jusqu’à résiliation.
                </span>
              </label>
              <Button size="lg" className="w-full" disabled={!accepted || pending} onClick={pay}>
                {pending ? <Loader2 className="animate-spin" /> : <Lock />}Continuer vers le paiement sécurisé
              </Button>
              <p className="text-center text-xs text-subtle">Paiement hébergé par Stripe. Vos données de carte ne transitent jamais par nos serveurs. Le forfait est activé après confirmation du paiement.</p>
            </>
          )}
          <div className="flex justify-center gap-4 text-sm">
            <Link href="/dashboard" className="text-muted hover:text-fg">Continuer avec le forfait actuel</Link>
            {canManage && <Link href="/settings/billing" className="text-brand">Facturation</Link>}
          </div>
        </div>
      </Card>
    </div>
  );
}
