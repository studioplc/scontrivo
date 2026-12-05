"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { authErrorMessage } from "../auth-errors";

export function LoginForm({ next }: { next: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        setPending(true);
        const { data, error } = await authClient.signIn.email({ email: String(f.get("email")), password: String(f.get("password")), rememberMe: true });
        setPending(false);
        if (error) return toast.error(authErrorMessage(error, "Échec de la connexion"));
        if (data && "twoFactorRedirect" in data && data.twoFactorRedirect) return router.push(`/login/2fa?next=${encodeURIComponent(next)}`);
        router.replace(next);
        router.refresh();
      }}
    >
      <Field label="E-mail"><Input name="email" type="email" autoComplete="email" required autoFocus /></Field>
      <Field label="Mot de passe"><Input name="password" type="password" autoComplete="current-password" required minLength={10} /></Field>
      <p className="-mt-2 text-right text-sm"><Link className="font-medium text-brand" href="/forgot-password">Mot de passe oublié ?</Link></p>
      <Button className="w-full" size="lg" disabled={pending}>{pending && <Loader2 className="animate-spin" />}Se connecter</Button>
    </form>
  );
}
