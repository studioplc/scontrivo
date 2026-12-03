import Link from "next/link";
import { Activity, AlertCircle, CheckCircle2, CircleDashed, XCircle } from "lucide-react";
import { requirePageContext } from "@/server/tenancy";
import { systemHealth } from "@/server/settings/health";
import { PageHeader } from "@/components/ui/misc";
import { Card } from "@/components/ui/card";
import { Stat } from "@/components/settings/kit";
import { RefreshButton } from "@/components/settings/refresh";
import { relativeTime } from "@/lib/utils";

export const metadata = { title: "État du système" };
export const dynamic = "force-dynamic";

const LABELS: Record<string, string> = { database: "Base de données", redis: "Redis", worker: "Tâches en arrière-plan", ai: "API d’IA (Mistral)", fx: "Fournisseur de taux de change" };
const QUEUE_COLS: [string, string][] = [["waiting", "En attente"], ["active", "Actives"], ["delayed", "Différées"], ["failed", "Échouées"], ["completed", "Terminées"]];
const BACKUP_STATUS: Record<string, string> = { succeeded: "réussie", failed: "échouée", running: "en cours", started: "démarrée" };

function StatusIcon({ s }: { s: string }) {
  if (s === "ok") return <CheckCircle2 className="size-5 text-success" />;
  if (s === "degraded") return <AlertCircle className="size-5 text-warning" />;
  if (s === "down") return <XCircle className="size-5 text-danger" />;
  return <CircleDashed className="size-5 text-subtle" />;
}

export default async function SystemPage() {
  const ctx = await requirePageContext("system:health");
  const h = await systemHealth(ctx.orgId);
  const up = h.uptimeSec > 86400 ? `${Math.floor(h.uptimeSec / 86400)}\u00a0j ${Math.floor((h.uptimeSec % 86400) / 3600)}\u00a0h` : `${Math.floor(h.uptimeSec / 3600)}\u00a0h ${Math.floor((h.uptimeSec % 3600) / 60)}\u00a0min`;
  return (
    <>
      <PageHeader title="État du système" description="État en temps réel du serveur et de ses dépendances." actions={<RefreshButton />} />
      <div className="space-y-6">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label="Version" value={h.version} hint={`Node ${h.node}`} />
          <Stat label="Disponibilité" value={up} />
          <Stat label="Mémoire" value={`${h.memory.rssMb}\u00a0Mo`} hint={`tas ${h.memory.heapMb}\u00a0Mo`} />
          <Stat label="Dernière sauvegarde" value={h.lastBackup ? relativeTime(h.lastBackup.at) : "Jamais"} hint={h.lastBackup ? `${({ database: "base de données", documents: "documents", full: "complète" } as Record<string, string>)[h.lastBackup.kind] ?? h.lastBackup.kind} · ${BACKUP_STATUS[h.lastBackup.status] ?? h.lastBackup.status}` : "Configurez le service de sauvegarde"} />
        </div>
        <Card className="divide-y divide-border">
          {Object.entries(h.checks).map(([k, c]) => (
            <div key={k} className="flex items-center gap-3 px-5 py-3.5">
              <StatusIcon s={c.status} />
              <div className="min-w-0 flex-1"><div className="text-sm font-medium">{LABELS[k] ?? k}</div><div className="truncate text-xs text-muted" title={c.detail}>{c.detail}</div></div>
              {c.latencyMs != null && <span className="tabular text-xs text-subtle">{c.latencyMs} ms</span>}
            </div>
          ))}
        </Card>
        <Card className="overflow-hidden">
          <div className="border-b border-border px-5 py-4"><h2 className="flex items-center gap-2 text-[15px] font-semibold"><Activity className="size-4 text-brand" />Files d’attente</h2></div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-surface-2/50 text-left text-xs text-muted"><tr><th className="px-5 py-2 font-medium">File</th>{QUEUE_COLS.map(([s, l]) => <th key={s} className="text-right font-medium last:pr-5">{l}</th>)}</tr></thead>
              <tbody className="divide-y divide-border">
                {h.queues.map((q) => (
                  <tr key={q.name}>
                    <td className="px-5 py-2 font-mono text-xs">{q.name}{q.error && <span className="ml-2 text-danger">{q.error}</span>}</td>
                    {["waiting", "active", "delayed", "failed", "completed"].map((s) => <td key={s} className={`tabular text-right last:pr-5 ${s === "failed" && (q.counts?.[s] ?? 0) > 0 ? "text-danger" : ""}`}>{q.counts?.[s] ?? "—"}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
        <Card className="overflow-hidden">
          <div className="border-b border-border px-5 py-4"><h2 className="text-[15px] font-semibold">Dernières erreurs</h2></div>
          {h.errors.length === 0 ? <p className="px-5 py-8 text-center text-sm text-muted">Aucune erreur récente.</p> : (
            <ul className="divide-y divide-border">
              {h.errors.map((e) => (
                <li key={e.id} className="flex gap-3 px-5 py-2.5 text-sm">
                  <XCircle className="mt-0.5 size-4 shrink-0 text-danger" />
                  <div className="min-w-0 flex-1"><div className="text-xs text-muted">{e.source} · {relativeTime(e.at)}</div><div className="truncate">{e.href ? <Link href={e.href} className="hover:text-brand">{e.message}</Link> : e.message}</div></div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
