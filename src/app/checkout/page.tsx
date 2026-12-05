import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/server/auth";
import { getContext } from "@/server/tenancy";
import { db } from "@/server/db";
import { billingConfigured } from "@/server/billing/stripe";
import { effectivePlan, parsePlanSelection } from "@/server/billing/rules";
import { getPlan } from "@/lib/plans";
import { CheckoutSummary } from "@/components/billing/CheckoutSummary";
import { PLAN_NAME } from "@/components/billing/labels";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

export const metadata = { title: "Récapitulatif de l’abonnement" };

type SP = { plan?: string; interval?: string; canceled?: string };

export default async function CheckoutPage({ searchParams }: { searchParams: Promise<SP> }) {
  const { plan, interval, canceled } = await searchParams;
  const qs = new URLSearchParams({ ...(plan ? { plan } : {}), ...(interval ? { interval } : {}) }).toString();
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect(`/login?next=${encodeURIComponent(`/checkout${qs ? `?${qs}` : ""}`)}`);
  const ctx = await getContext();
  // Signed up but no organisation yet: create it first, the plan choice is carried along.
  if (!ctx) redirect(`/onboarding${qs ? `?${qs}` : ""}`);

  const sel = parsePlanSelection(plan, interval);
  if (!sel)
    return (
      <Notice title="Forfait inconnu" body="Le lien utilisé ne correspond à aucun forfait. Choisissez un forfait depuis la page Facturation.">
        <Button asChild><Link href="/settings/billing">Voir les forfaits</Link></Button>
      </Notice>
    );
  if (sel.planId === "free")
    return (
      <Notice title="Forfait Gratuit" body="Le forfait Gratuit ne nécessite aucun moyen de paiement. Vous pouvez commencer dès maintenant.">
        <Button asChild><Link href="/dashboard">Accéder à Impekko</Link></Button>
      </Notice>
    );

  const sub = await db.billingSubscription.findUnique({ where: { organizationId: ctx.orgId } });
  const current = effectivePlan(sub);
  if (current.paid && sub && sub.status !== "incomplete")
    return (
      <Notice title={`Votre organisation est déjà abonnée (forfait ${PLAN_NAME[current.plan.id]})`} body="Pour passer à un autre forfait ou changer de périodicité, utilisez la page Facturation : la mise à niveau est immédiate avec prorata, la rétrogradation s’applique au prochain renouvellement.">
        <Button asChild><Link href="/settings/billing">Gérer l’abonnement</Link></Button>
      </Notice>
    );

  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">Récapitulatif de votre abonnement</h1>
      <p className="mb-6 mt-1 text-sm text-muted">Organisation : {ctx.org.name}. Vérifiez le forfait, la périodicité et les limites avant de continuer.</p>
      <CheckoutSummary plan={getPlan(sel.planId)} interval={sel.interval} configured={billingConfigured()} canManage={ctx.can("billing:manage")} canceled={canceled === "1"} />
    </>
  );
}

function Notice({ title, body, children }: { title: string; body: string; children?: React.ReactNode }) {
  return (
    <Card className="space-y-3 p-6">
      <h1 className="text-lg font-semibold tracking-tight">{title}</h1>
      <p className="text-sm text-muted">{body}</p>
      {children}
    </Card>
  );
}
