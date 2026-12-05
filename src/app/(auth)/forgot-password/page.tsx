import Link from "next/link";
import { AuthShell } from "@/components/auth-shell";
import { ForgotPasswordForm } from "./forgot-form";

export const metadata = { title: "Mot de passe oublié" };

export default function ForgotPasswordPage() {
  return (
    <AuthShell title="Mot de passe oublié" subtitle="Indiquez l’e-mail de votre compte : nous vous envoyons un lien pour en choisir un nouveau." footer={<Link className="font-medium text-brand" href="/login">Retour à la connexion</Link>}>
      <ForgotPasswordForm />
    </AuthShell>
  );
}
