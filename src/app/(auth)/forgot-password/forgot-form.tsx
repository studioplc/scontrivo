"use client";
import { useState } from "react";
import { toast } from "sonner";
import { Loader2, MailCheck } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";

export function ForgotPasswordForm() {
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  if (sent)
    return (
      <div role="status" className="flex gap-3 rounded-xl bg-success-soft p-4 text-sm text-success">
        <MailCheck className="mt-0.5 size-5 shrink-0" aria-hidden />
        <p>Si un compte existe pour <strong>{sent}</strong>, un e-mail vient de partir avec un lien valable une heure. Pensez à regarder dans les indésirables.</p>
      </div>
    );
  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const email = String(new FormData(e.currentTarget).get("email")).trim();
        setPending(true);
        const { error } = await authClient.requestPasswordReset({ email, redirectTo: "/reset-password" });
        setPending(false);
        // Same answer whether or not the account exists (no account enumeration); only real failures are shown.
        if (error && error.status !== 404) return toast.error("Envoi impossible pour le moment. Réessayez dans quelques minutes.");
        setSent(email);
      }}
    >
      <Field label="E-mail"><Input name="email" type="email" autoComplete="email" required autoFocus /></Field>
      <Button className="w-full" size="lg" disabled={pending}>{pending && <Loader2 className="animate-spin" />}Envoyer le lien</Button>
    </form>
  );
}
