"use client";
import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { AuthShell } from "@/components/auth-shell";
import { authClient } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { authErrorMessage } from "../../auth-errors";

export default function TwoFactorPage() {
  // useSearchParams needs a Suspense boundary for the static build.
  return <Suspense><TwoFactorForm /></Suspense>;
}

function TwoFactorForm() {
  const router = useRouter();
  const raw = useSearchParams().get("next");
  // Only same-site paths: "//evil.example" or "https://…" would be an open redirect.
  const next = raw && raw.startsWith("/") && !raw.startsWith("//") ? raw : "/dashboard";
  const [backup, setBackup] = useState(false);
  return (
    <AuthShell title="Authentification à deux facteurs" subtitle={backup ? "Saisissez l’un de vos codes de secours." : "Saisissez le code à 6 chiffres de votre application d’authentification."}>
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          const code = String(new FormData(e.currentTarget).get("code")).trim();
          const res = backup ? await authClient.twoFactor.verifyBackupCode({ code, trustDevice: true }) : await authClient.twoFactor.verifyTotp({ code, trustDevice: true });
          if (res.error) return toast.error(authErrorMessage(res.error, "Code invalide"));
          router.replace(next.startsWith("/") ? next : "/dashboard");
        }}
      >
        <Field label={backup ? "Code de secours" : "Code"}><Input name="code" inputMode={backup ? "text" : "numeric"} autoComplete="one-time-code" required autoFocus className="tabular tracking-widest" /></Field>
        <Button className="w-full" size="lg">Vérifier</Button>
        <button type="button" className="text-sm text-brand" onClick={() => setBackup(!backup)}>{backup ? "Utiliser le code de l’application" : "Utiliser un code de secours"}</button>
      </form>
    </AuthShell>
  );
}
