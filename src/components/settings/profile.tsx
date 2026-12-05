"use client";
import { TimezoneSelect } from "@/components/ui/geo-select";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { toast } from "sonner";
import QRCode from "qrcode";
import { Crop, Laptop, Loader2, ShieldCheck, Smartphone, Trash2, Upload } from "lucide-react";
import { AvatarCropper } from "./avatar-cropper";
import { Button } from "@/components/ui/button";
import { Field, Input, NativeSelect } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { authClient } from "@/lib/auth-client";
import { initials, relativeTime } from "@/lib/utils";
import { LOCALES } from "@/i18n";
import { removeAvatar, updateProfile, uploadAvatar } from "@/server/settings/actions";
import { Section, useActionRunner } from "./kit";


export function ProfileForm({ user, settings }: { user: { name: string; email: string; image: string | null }; settings: { locale: string; timezone: string; theme: string } }) {
  const { setTheme } = useTheme();
  const router = useRouter();
  const { pending, run } = useActionRunner();
  const fileRef = useRef<HTMLInputElement>(null);
  const [cropSrc, setCropSrc] = useState<string | null>(null);
  const closeCrop = () => { if (cropSrc?.startsWith("blob:")) URL.revokeObjectURL(cropSrc); setCropSrc(null); };
  return (
    <Section title="Informations personnelles" description="La façon dont vous apparaissez auprès de vos collègues.">
      <div className="mb-6 flex items-center gap-4">
        <div className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-full bg-gradient-to-br from-brand to-[#9b8cff] text-lg font-semibold text-white">
          {user.image ? <img src={user.image} alt="" className="size-full object-cover" /> : initials(user.name)}
        </div>
        <div className="flex min-w-0 flex-wrap gap-2">
          <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f) return;
            if (cropSrc?.startsWith("blob:")) URL.revokeObjectURL(cropSrc);
            setCropSrc(URL.createObjectURL(f));
          }} />
          <Button variant="secondary" size="sm" disabled={pending} onClick={() => fileRef.current?.click()}><Upload />Importer une photo</Button>
          {user.image && <Button variant="secondary" size="sm" disabled={pending} onClick={() => setCropSrc(user.image)}><Crop />Recadrer</Button>}
          {user.image && <Button variant="ghost" size="sm" disabled={pending} onClick={() => run(removeAvatar, { onSuccess: () => router.refresh() })}><Trash2 />Supprimer</Button>}
        </div>
      </div>
      <AvatarCropper
        src={cropSrc}
        open={!!cropSrc}
        pending={pending}
        onOpenChange={(v) => { if (!v) closeCrop(); }}
        onCropped={(file) => {
          const fd = new FormData();
          fd.set("file", file);
          run(() => uploadAvatar(fd), { onSuccess: () => { closeCrop(); router.refresh(); } });
        }}
      />
      <form
        className="grid gap-4 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const theme = String(f.get("theme"));
          run(() => updateProfile({ name: String(f.get("name")), locale: String(f.get("locale")), timezone: String(f.get("timezone")), theme }), {
            onSuccess: () => { setTheme(theme); router.refresh(); },
          });
        }}
      >
        <Field label="Nom complet"><Input name="name" defaultValue={user.name} required maxLength={80} /></Field>
        <Field label="E-mail" hint="Contactez un administrateur pour modifier votre e-mail de connexion."><Input value={user.email} readOnly disabled /></Field>
        <Field label="Langue"><NativeSelect name="locale" defaultValue={settings.locale}>{LOCALES.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}</NativeSelect></Field>
        <Field label="Fuseau horaire"><TimezoneSelect name="timezone" defaultValue={settings.timezone} /></Field>
        <Field label="Apparence"><NativeSelect name="theme" defaultValue={settings.theme}><option value="system">Automatique (système)</option><option value="light">Clair</option><option value="dark">Sombre</option></NativeSelect></Field>
        <div className="flex items-end justify-end sm:col-span-2"><Button disabled={pending}>{pending && <Loader2 className="animate-spin" />}Enregistrer</Button></div>
      </form>
    </Section>
  );
}

export function PasswordForm() {
  const [pending, setPending] = useState(false);
  return (
    <Section title="Mot de passe" description="Utilisez au moins 10 caractères. Les autres sessions sont déconnectées après une modification.">
      <form
        className="grid gap-4 sm:grid-cols-3"
        onSubmit={async (e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const f = new FormData(form);
          if (f.get("new") !== f.get("confirm")) return toast.error("Les mots de passe ne correspondent pas");
          setPending(true);
          const { error } = await authClient.changePassword({ currentPassword: String(f.get("current")), newPassword: String(f.get("new")), revokeOtherSessions: true });
          setPending(false);
          if (error) return toast.error(error.message ?? "Impossible de modifier le mot de passe");
          toast.success("Mot de passe modifié");
          form.reset();
        }}
      >
        <Field label="Mot de passe actuel"><Input name="current" type="password" autoComplete="current-password" required /></Field>
        <Field label="Nouveau mot de passe"><Input name="new" type="password" autoComplete="new-password" minLength={10} required /></Field>
        <Field label="Confirmation"><Input name="confirm" type="password" autoComplete="new-password" minLength={10} required /></Field>
        <div className="flex justify-end sm:col-span-3"><Button disabled={pending}>{pending && <Loader2 className="animate-spin" />}Mettre à jour le mot de passe</Button></div>
      </form>
    </Section>
  );
}

export function TwoFactorCard({ enabled }: { enabled: boolean }) {
  const router = useRouter();
  const [step, setStep] = useState<"idle" | "verify" | "codes">("idle");
  const [qr, setQr] = useState("");
  const [secret, setSecret] = useState("");
  const [codes, setCodes] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const start = async (password: string) => {
    setBusy(true);
    const { data, error } = await authClient.twoFactor.enable({ password });
    setBusy(false);
    if (error || !data || !("totpURI" in data)) return toast.error(error?.message ?? "Impossible de lancer la configuration de l’A2F");
    setQr(await QRCode.toString(data.totpURI, { type: "svg", margin: 1, width: 200 }));
    setSecret(new URL(data.totpURI).searchParams.get("secret") ?? "");
    setCodes(data.backupCodes);
    setStep("verify");
  };
  const verify = async (code: string) => {
    setBusy(true);
    const { error } = await authClient.twoFactor.verifyTotp({ code });
    setBusy(false);
    if (error) return toast.error(error.message ?? "Code invalide");
    toast.success("Authentification à deux facteurs activée");
    setStep("codes");
    router.refresh();
  };
  const disable = async (password: string) => {
    setBusy(true);
    const { error } = await authClient.twoFactor.disable({ password });
    setBusy(false);
    if (error) return toast.error(error.message ?? "Impossible de désactiver l’A2F");
    toast.success("Authentification à deux facteurs désactivée");
    router.refresh();
  };

  return (
    <Section title="Authentification à deux facteurs" description="Protégez votre compte avec une application d’authentification (1Password, Google Authenticator, Authy…).">
      <div className="mb-4 flex items-center gap-2">
        {enabled ? <Badge tone="success" dot>Activée</Badge> : <Badge tone="warning" dot>Non activée</Badge>}
      </div>
      {step === "verify" && (
        <div className="grid gap-6 sm:grid-cols-[200px_1fr]">
          <div className="rounded-xl border border-border bg-white p-2" dangerouslySetInnerHTML={{ __html: qr }} />
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); verify(String(new FormData(e.currentTarget).get("code"))); }}>
            <p className="text-sm text-muted">Scannez le QR code, puis saisissez le code à 6 chiffres pour confirmer.</p>
            <p className="text-xs text-subtle">Impossible de scanner\u00a0? Clé secrète\u00a0: <code className="break-all font-mono">{secret}</code></p>
            <Field label="Code"><Input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" required className="tabular max-w-40 tracking-widest" /></Field>
            <Button disabled={busy}>{busy && <Loader2 className="animate-spin" />}Vérifier et activer</Button>
          </form>
        </div>
      )}
      {step === "codes" && (
        <div className="space-y-3">
          <p className="text-sm">Conservez ces codes de secours en lieu sûr. Chacun peut être utilisé une seule fois si vous perdez votre appareil.</p>
          <div className="grid grid-cols-2 gap-2 rounded-xl bg-surface-2 p-4 font-mono text-sm sm:grid-cols-4">{codes.map((c) => <span key={c}>{c}</span>)}</div>
          <Button variant="secondary" size="sm" onClick={() => { navigator.clipboard.writeText(codes.join("\n")); toast.success("Copié"); }}>Copier les codes</Button>
        </div>
      )}
      {step === "idle" && (
        <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); const p = String(new FormData(e.currentTarget).get("password")); enabled ? disable(p) : start(p); }}>
          <Field label="Confirmez avec votre mot de passe" className="min-w-60 flex-1"><Input name="password" type="password" autoComplete="current-password" required /></Field>
          <Button variant={enabled ? "danger" : "primary"} disabled={busy}>{busy ? <Loader2 className="animate-spin" /> : <ShieldCheck />}{enabled ? "Désactiver l’A2F" : "Configurer l’A2F"}</Button>
        </form>
      )}
    </Section>
  );
}

type S = { id: string; token: string; userAgent?: string | null; ipAddress?: string | null; createdAt: Date | string; updatedAt: Date | string };

export function SessionsCard() {
  const [sessions, setSessions] = useState<S[] | null>(null);
  const [current, setCurrent] = useState<string | null>(null);
  const load = async () => {
    const [{ data }, cur] = await Promise.all([authClient.listSessions(), authClient.getSession()]);
    setSessions((data as S[] | null) ?? []);
    setCurrent(cur.data?.session.token ?? null);
  };
  useEffect(() => { load(); }, []);
  return (
    <Section title="Sessions actives" description="Appareils actuellement connectés à votre compte." footer={<Button variant="secondary" size="sm" onClick={async () => { await authClient.revokeOtherSessions(); toast.success("Autres sessions déconnectées"); load(); }}>Déconnecter toutes les autres sessions</Button>}>
      {!sessions ? <div className="skeleton h-16" /> : (
        <ul className="divide-y divide-border">
          {sessions.map((s) => {
            const mobile = /iphone|android|mobile/i.test(s.userAgent ?? "");
            const Icon = mobile ? Smartphone : Laptop;
            return (
              <li key={s.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
                <Icon className="size-5 text-muted" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm">{describeUA(s.userAgent)} {s.token === current && <Badge tone="brand" className="ml-1">Cet appareil</Badge>}</div>
                  <div className="text-xs text-muted">{s.ipAddress ?? "IP inconnue"} · active {relativeTime(s.updatedAt)}</div>
                </div>
                {s.token !== current && <Button variant="ghost" size="sm" onClick={async () => { await authClient.revokeSession({ token: s.token }); load(); }}>Révoquer</Button>}
              </li>
            );
          })}
        </ul>
      )}
    </Section>
  );
}

function describeUA(ua?: string | null) {
  if (!ua) return "Appareil inconnu";
  const browser = /edg\//i.test(ua) ? "Edge" : /chrome\//i.test(ua) ? "Chrome" : /firefox\//i.test(ua) ? "Firefox" : /safari\//i.test(ua) ? "Safari" : "Navigateur";
  const os = /iphone|ipad/i.test(ua) ? "iOS" : /android/i.test(ua) ? "Android" : /mac os/i.test(ua) ? "macOS" : /windows/i.test(ua) ? "Windows" : /linux/i.test(ua) ? "Linux" : "";
  return `${browser}${os ? ` sous ${os}` : ""}`;
}
