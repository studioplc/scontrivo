"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Clock, Loader2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { PLAN_NAME } from "./labels";
import type { PlanId } from "@/lib/plans";

type Status = { activated: boolean; planId: PlanId; status: string | null };

/** Polls /api/billing/status until the webhook has activated the plan (up to ~2 minutes, then keeps a manual refresh). */
export function CheckoutStatus({ sessionId }: { sessionId: string | null }) {
  const [s, setS] = useState<Status | null>(null);
  const [gaveUp, setGaveUp] = useState(false);
  useEffect(() => {
    let stop = false, n = 0;
    const tick = async () => {
      if (stop) return;
      try {
        const r = await fetch(`/api/billing/status${sessionId ? `?session_id=${encodeURIComponent(sessionId)}` : ""}`, { cache: "no-store" });
        if (r.ok) {
          const data = (await r.json()) as Status;
          setS(data);
          if (data.activated) return;
        }
      } catch {}
      if (++n >= 60) return setGaveUp(true);
      setTimeout(tick, n < 10 ? 1500 : 3000);
    };
    tick();
    return () => { stop = true; };
  }, [sessionId]);

  if (s?.activated)
    return (
      <Card className="space-y-3 p-6 text-center">
        <CheckCircle2 className="mx-auto size-10 text-success" />
        <h1 className="text-lg font-semibold">Paiement confirmé — forfait {PLAN_NAME[s.planId]} activé</h1>
        <p className="text-sm text-muted">Vos nouveaux quotas et fonctionnalités sont disponibles. La facture est disponible dans Paramètres → Facturation.</p>
        <div className="flex justify-center gap-2">
          <Button asChild><Link href="/dashboard">Accéder au tableau de bord</Link></Button>
          <Button asChild variant="secondary"><Link href="/settings/billing">Facturation</Link></Button>
        </div>
      </Card>
    );
  return (
    <Card className="space-y-3 p-6 text-center" aria-live="polite">
      {gaveUp ? <Clock className="mx-auto size-10 text-warning" /> : <Loader2 className="mx-auto size-10 animate-spin text-brand" />}
      <h1 className="text-lg font-semibold">Paiement en cours de confirmation</h1>
      <p className="text-sm text-muted">
        {gaveUp
          ? "La confirmation de Stripe prend plus de temps que prévu. Votre forfait sera activé automatiquement dès sa réception ; vous recevrez une notification. Aucun second paiement n’est nécessaire."
          : "Nous attendons la confirmation sécurisée de Stripe. Votre forfait sera activé dès sa réception — cela prend généralement quelques secondes."}
      </p>
      {s?.status === "incomplete" && <p className="text-sm text-warning">Le paiement nécessite une action supplémentaire (authentification de la carte). Suivez les instructions de votre banque.</p>}
      <div className="flex justify-center gap-2">
        <Button asChild variant="secondary"><Link href="/settings/billing">Voir la facturation</Link></Button>
      </div>
    </Card>
  );
}
