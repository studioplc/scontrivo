import Link from "next/link";
import { AuthShell } from "@/components/auth-shell";
import { SignupForm } from "./signup-form";
import { SocialButtons } from "../social-buttons";
import { enabledSocialProviders } from "@/server/auth-providers";
import { parsePlanSelection } from "@/server/billing/rules";
import { PLAN_NAME } from "@/components/billing/labels";

export const metadata = { title: "Créer un compte" };

export default async function SignupPage({ searchParams }: { searchParams: Promise<{ next?: string; plan?: string; interval?: string }> }) {
  const { next: raw, plan, interval } = await searchParams;
  // /signup?plan=pro&interval=year: the paid plan choice is carried through onboarding to /checkout.
  const sel = parsePlanSelection(plan, interval);
  const paidSel = sel && sel.planId !== "free" ? sel : null;
  const next = raw && raw.startsWith("/") && !raw.startsWith("//") ? raw : paidSel ? `/onboarding?plan=${paidSel.planId}&interval=${paidSel.interval}` : undefined;
  const invited = next?.startsWith("/invite/") ?? false;
  const subtitle = paidSel
    ? `Forfait ${PLAN_NAME[paidSel.planId]} ${paidSel.interval === "year" ? "annuel" : "mensuel"} sélectionné — vous verrez le récapitulatif avant tout paiement.`
    : "Commencez gratuitement, sans carte bancaire.";
  return (
    <AuthShell title="Créez votre compte" subtitle={subtitle} footer={<>Vous avez déjà un compte ? <Link className="font-medium text-brand" href={next ? `/login?next=${encodeURIComponent(next)}` : "/login"}>Se connecter</Link></>}>
      {process.env.ALLOW_SIGNUP === "false" && !invited ? <p className="text-sm text-muted">Les inscriptions sont désactivées sur ce serveur. Demandez une invitation à un administrateur.</p> : <><SocialButtons providers={enabledSocialProviders()} next={next ?? "/onboarding"} newUserNext={next ?? "/onboarding"} errorPath="/login" /><SignupForm next={next} /></>}
    </AuthShell>
  );
}
