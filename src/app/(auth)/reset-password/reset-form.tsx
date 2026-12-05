"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";

export function ResetPasswordForm({ token }: { token: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const newPassword = String(f.get("password"));
        if (newPassword !== String(f.get("confirm"))) return toast.error("Les deux mots de passe ne sont pas identiques");
        setPending(true);
        const { error } = await authClient.resetPassword({ newPassword, token });
        setPending(false);
        if (error) return toast.error(error.code === "INVALID_TOKEN" ? "Ce lien n’est plus valable. Demandez-en un nouveau." : "Impossible de changer le mot de passe");
        toast.success("Mot de passe changé. Vous pouvez vous connecter.");
        router.replace("/login");
      }}
    >
      <Field label="Nouveau mot de passe"><Input name="password" type="password" autoComplete="new-password" required minLength={10} autoFocus /></Field>
      <Field label="Confirmer"><Input name="confirm" type="password" autoComplete="new-password" required minLength={10} /></Field>
      <Button className="w-full" size="lg" disabled={pending}>{pending && <Loader2 className="animate-spin" />}Enregistrer</Button>
    </form>
  );
}
