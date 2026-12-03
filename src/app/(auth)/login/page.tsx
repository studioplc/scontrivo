import Link from "next/link";
import { AuthShell } from "@/components/auth-shell";
import { LoginForm } from "./login-form";
import { SocialButtons } from "../social-buttons";
import { socialErrorMessage } from "../auth-errors";
import { enabledSocialProviders } from "@/server/auth-providers";

export const metadata = { title: "Connexion" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const { next: raw, error } = await searchParams;
  const next = raw && raw.startsWith("/") && !raw.startsWith("//") ? raw : "/dashboard";
  const err = socialErrorMessage(error);
  return (
    <AuthShell title="Bon retour parmi nous" subtitle="Connectez-vous à votre espace de dépenses." footer={<>Pas encore de compte ? <Link className="font-medium text-brand" href="/signup">Créer un compte</Link></>}>
      {err && <p role="alert" className="mb-4 rounded-xl bg-danger-soft p-3 text-sm text-danger">{err}</p>}
      <SocialButtons providers={enabledSocialProviders()} next={next} newUserNext={next.startsWith("/invite/") ? next : "/onboarding"} errorPath="/login" />
      <LoginForm next={next} />
    </AuthShell>
  );
}
