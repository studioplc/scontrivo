import Link from "next/link";
import { AuthShell } from "@/components/auth-shell";
import { ResetPasswordForm } from "./reset-form";

export const metadata = { title: "Nouveau mot de passe" };

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string; error?: string }> }) {
  const { token, error } = await searchParams;
  const invalid = !token || !!error;
  return (
    <AuthShell title="Nouveau mot de passe" subtitle="Choisissez un mot de passe d’au moins 10 caractères." footer={<Link className="font-medium text-brand" href="/login">Retour à la connexion</Link>}>
      {invalid ? (
        <p role="alert" className="rounded-xl bg-danger-soft p-3 text-sm text-danger">
          Ce lien n’est plus valable (il a expiré ou a déjà servi). <Link className="font-medium underline" href="/forgot-password">Demander un nouveau lien</Link>
        </p>
      ) : (
        <ResetPasswordForm token={token} />
      )}
    </AuthShell>
  );
}
