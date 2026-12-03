"use client";
import { useState } from "react";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";

type Provider = "google" | "apple";

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-[18px]" aria-hidden>
      <path fill="#4285F4" d="M23.5 12.27c0-.82-.07-1.6-.2-2.36H12v4.47h6.46a5.52 5.52 0 0 1-2.4 3.62v3h3.88c2.27-2.09 3.56-5.17 3.56-8.73Z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.96-1.07 7.94-2.9l-3.88-3c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.71-4.95H1.28v3.1A12 12 0 0 0 12 24Z" />
      <path fill="#FBBC05" d="M5.29 14.3a7.2 7.2 0 0 1 0-4.6V6.6H1.28a12 12 0 0 0 0 10.8l4.01-3.1Z" />
      <path fill="#EA4335" d="M12 4.75c1.76 0 3.34.6 4.59 1.8l3.44-3.44A11.5 11.5 0 0 0 12 0 12 12 0 0 0 1.28 6.6l4.01 3.1C6.23 6.86 8.88 4.75 12 4.75Z" />
    </svg>
  );
}

function AppleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-[18px] fill-current" aria-hidden>
      <path d="M16.37 12.73c-.03-2.6 2.13-3.86 2.22-3.92a4.78 4.78 0 0 0-3.76-2.03c-1.6-.16-3.12.94-3.93.94-.82 0-2.06-.92-3.39-.9a5.02 5.02 0 0 0-4.25 2.58c-1.82 3.15-.47 7.8 1.3 10.35.87 1.25 1.9 2.65 3.24 2.6 1.3-.05 1.8-.84 3.37-.84 1.57 0 2.02.84 3.4.81 1.4-.02 2.29-1.27 3.15-2.53a11.2 11.2 0 0 0 1.42-2.93 4.55 4.55 0 0 1-2.77-4.13ZM13.8 5.1A4.5 4.5 0 0 0 14.86 1.8a4.6 4.6 0 0 0-2.98 1.54 4.3 4.3 0 0 0-1.08 3.17 3.8 3.8 0 0 0 3-1.41Z" />
    </svg>
  );
}

const LABEL: Record<Provider, string> = { google: "Continuer avec Google", apple: "Continuer avec Apple" };

/** "Continue with Google / Apple". `next` is where existing users land; new accounts go to `newUserNext`. */
export function SocialButtons({ providers, next, newUserNext, errorPath }: { providers: Provider[]; next: string; newUserNext: string; errorPath: string }) {
  const [pending, setPending] = useState<Provider | null>(null);
  if (!providers.length) return null;
  const go = async (provider: Provider) => {
    setPending(provider);
    const { error } = await authClient.signIn.social({ provider, callbackURL: next, newUserCallbackURL: newUserNext, errorCallbackURL: errorPath });
    if (error) { setPending(null); toast.error(`Connexion ${provider === "google" ? "Google" : "Apple"} impossible pour le moment.`); }
  };
  return (
    <div className="space-y-2.5">
      {providers.map((p) => (
        <Button key={p} type="button" variant="secondary" size="lg" className="w-full" disabled={!!pending} onClick={() => go(p)}>
          {pending === p ? <Loader2 className="animate-spin" /> : p === "google" ? <GoogleIcon /> : <AppleIcon />}
          {LABEL[p]}
        </Button>
      ))}
      <div className="flex items-center gap-3 py-1 text-xs text-subtle"><span className="h-px flex-1 bg-border" />ou avec votre e-mail<span className="h-px flex-1 bg-border" /></div>
    </div>
  );
}
