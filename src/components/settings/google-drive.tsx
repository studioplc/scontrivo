"use client";
import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CalendarRange, Check, ExternalLink, FileSpreadsheet, Loader2, Lock, RefreshCw, Unplug } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { relativeTime } from "@/lib/utils";
import { BRAND } from "@/lib/brand";
import { disconnectDrive, setDriveScope, syncDriveNow } from "@/server/settings/drive-actions";
import { Section, Stat, useActionRunner } from "./kit";

type Stats = {
  copied: number; pending: number; dataFiles: number; accountEmail: string | null; status: string; lastError: string | null;
  lastSyncAt: string | null; folderUrl: string | null; scope: "mine" | "org";
};

const RESULTS: Record<string, { ok: boolean; text: string }> = {
  connected: { ok: true, text: "Google Drive est connecté. La première copie démarre." },
  denied: { ok: false, text: "Autorisation annulée : rien n’a été connecté." },
  scope: { ok: false, text: "Cochez la case d’accès à Google Drive sur l’écran de Google pour que la copie fonctionne." },
  expired: { ok: false, text: "La demande d’autorisation a expiré. Recommencez." },
  error: { ok: false, text: "Google n’a pas pu valider l’autorisation. Recommencez dans un instant." },
  unconfigured: { ok: false, text: "La connexion à Google n’est pas encore configurée sur ce serveur." },
};

/** Google Drive's logo, simplified (three-colour triangle). */
function DriveLogo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 87.3 78" className={className} aria-hidden>
      <path d="m6.6 66.85 3.85 6.65c.8 1.4 1.95 2.5 3.3 3.3L27.5 53H0c0 1.55.4 3.1 1.2 4.5z" fill="#0066da" />
      <path d="M43.65 25 29.9 1.2c-1.35.8-2.5 1.9-3.3 3.3L1.2 48.5A9 9 0 0 0 0 53h27.5z" fill="#00ac47" />
      <path d="M73.55 76.8c1.35-.8 2.5-1.9 3.3-3.3l1.6-2.75 7.65-13.25c.8-1.4 1.2-2.95 1.2-4.5H59.8l5.85 11.5z" fill="#ea4335" />
      <path d="M43.65 25 57.4 1.2C56.05.4 54.5 0 52.9 0H34.4c-1.6 0-3.15.45-4.5 1.2z" fill="#00832d" />
      <path d="M59.8 53H27.5L13.75 76.8c1.35.8 2.9 1.2 4.5 1.2h50.8c1.6 0 3.15-.45 4.5-1.2z" fill="#2684fc" />
      <path d="M73.4 26.5 60.7 4.5c-.8-1.4-1.95-2.5-3.3-3.3L43.65 25 59.8 53h27.45c0-1.55-.4-3.1-1.2-4.5z" fill="#ffba00" />
    </svg>
  );
}

export function GoogleDriveSettings({ configured, stats, result, canExportAll }: { configured: boolean; stats: Stats | null; result: string | null; canExportAll: boolean }) {
  const router = useRouter();
  const shown = useRef(false);
  useEffect(() => {
    if (!result || shown.current) return;
    shown.current = true;
    const r = RESULTS[result];
    if (r) (r.ok ? toast.success : toast.error)(r.text);
    router.replace("/settings/google-drive", { scroll: false });
  }, [result, router]);

  // While receipts are being copied, refresh the counters.
  const syncing = !!stats && stats.pending > 0 && stats.status !== "ERROR";
  useEffect(() => {
    if (!syncing) return;
    const t = setInterval(() => router.refresh(), 6000);
    return () => clearInterval(t);
  }, [syncing, router]);

  return stats ? <Connected stats={stats} syncing={syncing} canExportAll={canExportAll} /> : <Connect configured={configured} />;
}

function Connect({ configured }: { configured: boolean }) {
  const perks = [
    { icon: CalendarRange, title: "Vos justificatifs, bien rangés", text: `Chaque original est copié dans ${BRAND.name} › année › mois, avec un nom clair : date, fournisseur, montant.` },
    { icon: FileSpreadsheet, title: "Vos données, toujours à jour", text: "Un tableau de vos dépenses par année (CSV, s’ouvre dans Google Sheets), mis à jour automatiquement." },
    { icon: Lock, title: "Un accès limité au strict nécessaire", text: `${BRAND.name} ne voit que les fichiers qu’il crée. Le reste de votre Drive lui reste inaccessible.` },
  ];
  return (
    <Card className="overflow-hidden">
      <div className="flex flex-col items-center gap-4 border-b border-border bg-surface-2/40 px-6 py-8 text-center">
        <div className="flex size-14 items-center justify-center rounded-2xl bg-surface shadow-sm ring-1 ring-border"><DriveLogo className="size-8" /></div>
        <div>
          <h2 className="text-lg font-semibold tracking-tight">Gardez une copie de tout dans votre Google Drive</h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-muted">Une seule autorisation, et c’est tout : chaque nouveau reçu est copié automatiquement, sans rien avoir à faire.</p>
        </div>
        {configured ? (
          <Button asChild size="lg"><a href="/api/integrations/google-drive/connect"><DriveLogo className="size-4" />Connecter Google Drive</a></Button>
        ) : (
          <div className="flex flex-col items-center gap-2">
            <Button size="lg" disabled><DriveLogo className="size-4 opacity-50" />Connecter Google Drive</Button>
            <p className="text-xs text-muted">Pas encore disponible sur ce serveur : la connexion à Google doit d’abord être configurée par l’administrateur.</p>
          </div>
        )}
        <p className="text-xs text-muted">Révocable à tout moment, ici ou dans votre compte Google.</p>
      </div>
      <div className="grid gap-5 px-6 py-6 xl:grid-cols-3">
        {perks.map((p) => (
          <div key={p.title} className="space-y-1.5">
            <p.icon className="size-5 text-brand" />
            <div className="text-sm font-medium">{p.title}</div>
            <p className="text-sm text-muted">{p.text}</p>
          </div>
        ))}
      </div>
    </Card>
  );
}

function Connected({ stats, syncing, canExportAll }: { stats: Stats; syncing: boolean; canExportAll: boolean }) {
  const { pending, run } = useActionRunner();
  const router = useRouter();
  const status = stats.status === "ERROR"
    ? <Badge tone="danger" dot>À vérifier</Badge>
    : syncing ? <Badge tone="brand"><Loader2 className="size-3 animate-spin" />Copie en cours</Badge>
    : <Badge tone="success" dot>À jour</Badge>;
  return (
    <div className="space-y-6">
      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center gap-4 px-5 py-5 sm:px-6">
          <div className="flex size-11 items-center justify-center rounded-xl bg-surface shadow-sm ring-1 ring-border"><DriveLogo className="size-6" /></div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2"><span className="font-semibold">Google Drive connecté</span>{status}</div>
            <div className="truncate text-sm text-muted">{stats.accountEmail ?? "Compte Google"}{stats.lastSyncAt && ` · dernière synchronisation ${relativeTime(stats.lastSyncAt)}`}</div>
          </div>
          <div className="flex flex-wrap gap-2">
            {stats.folderUrl && <Button asChild variant="secondary"><a href={stats.folderUrl} target="_blank" rel="noopener noreferrer"><ExternalLink />Ouvrir le dossier</a></Button>}
            <Button variant="secondary" disabled={pending} onClick={() => run(() => syncDriveNow(), { onSuccess: () => router.refresh() })}><RefreshCw className={pending ? "animate-spin" : undefined} />Synchroniser</Button>
          </div>
        </div>
        {stats.lastError && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-danger/20 bg-danger/5 px-5 py-3 text-sm text-danger sm:px-6">
            <span>{stats.lastError}</span>
            {stats.status === "ERROR" && /reconnectez/i.test(stats.lastError) && <Button asChild size="sm"><a href="/api/integrations/google-drive/connect">Reconnecter</a></Button>}
          </div>
        )}
      </Card>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Stat label="Justificatifs copiés" value={stats.copied.toLocaleString("fr-FR")} />
        <Stat label="En attente" value={stats.pending.toLocaleString("fr-FR")} hint={stats.pending ? "copiés dans quelques instants" : "rien en attente"} />
        <Stat label="Tableaux annuels" value={stats.dataFiles.toLocaleString("fr-FR")} hint="Dépenses AAAA.csv" />
      </div>

      <Section title="Ce qui est copié" description={`Dans votre Drive : ${BRAND.name} › année › mois. Les reçus encore en cours d’analyse sont copiés dès qu’ils sont prêts.`}>
        <ul className="space-y-2 text-sm">
          <li className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-success" />Les originaux de vos justificatifs, jamais modifiés.</li>
          <li className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-success" />Un tableau CSV des dépenses par année, mis à jour quand une dépense change.</li>
          <li className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-success" />Rien n’est jamais supprimé de votre Drive, même si vous supprimez une dépense ici.</li>
        </ul>
        {canExportAll && (
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
            <div>
              <div className="text-sm font-medium">Dépenses copiées</div>
              <p className="text-sm text-muted">Vous pouvez copier les dépenses de toute l’organisation, pas seulement les vôtres.</p>
            </div>
            <div className="inline-flex rounded-lg border border-border p-0.5">
              {(["mine", "org"] as const).map((s) => (
                <button key={s} type="button" disabled={pending || stats.scope === s} onClick={() => run(() => setDriveScope(s), { onSuccess: () => router.refresh() })}
                  className={`rounded-md px-3 py-1.5 text-sm transition ${stats.scope === s ? "bg-brand text-white" : "text-muted hover:text-foreground"}`}>
                  {s === "mine" ? "Les miennes" : "Toute l’organisation"}
                </button>
              ))}
            </div>
          </div>
        )}
      </Section>

      <Section title="Déconnecter" description={`Retire l’accès de ${BRAND.name} à votre Drive. Les fichiers déjà copiés restent dans votre Drive.`}>
        <Button variant="secondary" disabled={pending} onClick={() => { if (confirm("Déconnecter Google Drive ? Les fichiers déjà copiés resteront dans votre Drive.")) run(() => disconnectDrive(), { onSuccess: () => router.refresh() }); }}>
          <Unplug />Déconnecter Google Drive
        </Button>
      </Section>
    </div>
  );
}

