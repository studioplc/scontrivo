"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { authErrorMessage } from "../auth-errors";

export function SignupForm({ next }: { next?: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        setPending(true);
        const { error } = await authClient.signUp.email({ name: String(f.get("name")), email: String(f.get("email")), password: String(f.get("password")) });
        setPending(false);
        if (error) return toast.error(authErrorMessage(error, "Échec de la création du compte"));
        // Invited users go back to their invitation; everyone else creates an organisation.
        router.replace(next ?? "/onboarding");
      }}
    >
      <Field label="Nom complet"><Input name="name" autoComplete="name" required autoFocus /></Field>
      <Field label="E-mail professionnel"><Input name="email" type="email" autoComplete="email" required /></Field>
      <Field label="Mot de passe" hint="10 caractères minimum."><Input name="password" type="password" autoComplete="new-password" required minLength={10} /></Field>
      <Button className="w-full" size="lg" disabled={pending}>{pending && <Loader2 className="animate-spin" />}Créer un compte</Button>
    </form>
  );
}
