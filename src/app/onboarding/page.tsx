import { TimezoneSelect } from "@/components/ui/geo-select";
import { TIMEZONE_SET } from "@/lib/geo";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { auth } from "@/server/auth";
import { db } from "@/server/db";
import { createOrganization } from "@/server/org";
import { audit } from "@/server/audit";
import { AuthShell } from "@/components/auth-shell";
import { Button } from "@/components/ui/button";
import { Field, Input, NativeSelect } from "@/components/ui/input";
import { CURRENCIES } from "@/lib/money";
import { parsePlanSelection } from "@/server/billing/rules";
import { PLAN_NAME } from "@/components/billing/labels";

/** Paid plan chosen before signup → continue to the checkout summary once the organisation exists. */
function checkoutPath(plan: unknown, interval: unknown) {
  const sel = parsePlanSelection(typeof plan === "string" ? plan : null, typeof interval === "string" ? interval : null);
  return sel && sel.planId !== "free" ? `/checkout?plan=${sel.planId}&interval=${sel.interval}` : null;
}

export const metadata = { title: "Configurer votre espace" };

async function create(formData: FormData) {
  "use server";
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/login");
  const name = String(formData.get("name") ?? "").trim().slice(0, 80);
  const currency = String(formData.get("currency") ?? "EUR");
  if (!name || !CURRENCIES.some((c) => c.code === currency)) return;
  const org = await createOrganization(session.user.id, { name, baseCurrency: currency, timezone: (TIMEZONE_SET.has(String(formData.get("timezone"))) ? String(formData.get("timezone")) : "Europe/Paris") });
  await audit({ orgId: org.id, userId: session.user.id, action: "organization.created", entityType: "Organization", entityId: org.id });
  redirect(checkoutPath(formData.get("plan"), formData.get("interval")) ?? "/dashboard?welcome=1");
}

export default async function Onboarding({ searchParams }: { searchParams: Promise<{ plan?: string; interval?: string }> }) {
  const { plan, interval } = await searchParams;
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/login");
  const member = await db.organizationMember.findFirst({ where: { userId: session.user.id, isActive: true } });
  if (member) redirect(checkoutPath(plan, interval) ?? "/dashboard");
  const sel = parsePlanSelection(plan, interval);
  return (
    <AuthShell title={`Bienvenue, ${session.user.name.split(" ")[0]}`} subtitle="Créez votre espace de travail. Vous pourrez inviter vos collègues plus tard.">
      <form action={create} className="space-y-4">
        {sel && sel.planId !== "free" && (
          <>
            <input type="hidden" name="plan" value={sel.planId} />
            <input type="hidden" name="interval" value={sel.interval} />
            <p className="rounded-lg bg-brand-soft px-3 py-2 text-sm">Forfait {PLAN_NAME[sel.planId]} {sel.interval === "year" ? "annuel" : "mensuel"} sélectionné : le récapitulatif s’affichera juste après, avant tout paiement.</p>
          </>
        )}
        <Field label="Nom de l’entreprise ou de l’espace"><Input name="name" required placeholder="Acme Trading SARL" autoFocus /></Field>
        <Field label="Devise de référence" hint="Toutes les dépenses sont converties dans cette devise. Dollar de Hong Kong par défaut.">
          <NativeSelect name="currency" defaultValue="EUR">{CURRENCIES.map((c) => <option key={c.code} value={c.code}>{c.code} — {c.name}</option>)}</NativeSelect>
        </Field>
        <Field label="Fuseau horaire"><TimezoneSelect name="timezone" defaultValue="Europe/Paris" /></Field>
        <Button className="w-full" size="lg">Créer l’espace de travail</Button>
      </form>
    </AuthShell>
  );
}
