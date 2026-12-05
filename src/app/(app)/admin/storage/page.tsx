import { HardDrive, ShieldCheck } from "lucide-react";
import { adminStorage } from "@/server/admin";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/misc";
import { StoragePolicyTable } from "@/components/admin/storage";
import { formatBytes, formatDate, relativeTime } from "@/lib/utils";

export const metadata = { title: "Stockage · Administration" };

const KIND_LABEL: Record<string, string> = { database: "Base de données", documents: "Documents", full: "Complète" };
const STATUS_LABEL: Record<string, string> = { succeeded: "réussie", failed: "échouée", running: "en cours", started: "démarrée" };

export default async function AdminStoragePage() {
  const { orgs, backups } = await adminStorage();
  const last = backups.find((b) => b.status === "succeeded");
  return (
    <div className="space-y-6">
      <Card className="overflow-hidden">
        <div className="border-b border-border px-5 py-4">
          <h2 className="text-[15px] font-semibold">Politiques de stockage</h2>
          <p className="text-sm text-muted">Durée de conservation et taille maximale d’import, par organisation. À Hong Kong, les documents commerciaux doivent en général être conservés au moins 7 ans. Rien n’est jamais supprimé automatiquement.</p>
        </div>
        <StoragePolicyTable orgs={orgs} />
      </Card>
      <Card className="overflow-hidden">
        <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-4">
          <div><h2 className="text-[15px] font-semibold">Sauvegardes</h2><p className="text-sm text-muted">Dump PostgreSQL quotidien + documents, chiffrés et copiés hors site (voir docs/OPERATIONS.md).</p></div>
          {last ? <Badge tone="success" dot>Dernière réussite {relativeTime(last.finishedAt ?? last.startedAt)}</Badge> : <Badge tone="warning" dot>Aucune sauvegarde enregistrée</Badge>}
        </div>
        {backups.length === 0 ? (
          <EmptyState icon={HardDrive} title="Aucune sauvegarde enregistrée pour l’instant" description="Le conteneur de sauvegarde enregistre ici chaque exécution. Configurez-le dans docker-compose (service backup) et testez régulièrement une restauration." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-surface-2/50 text-left text-xs text-muted"><tr><th className="px-5 py-2 font-medium">Début</th><th className="font-medium">Type</th><th className="font-medium">Statut</th><th className="text-right font-medium">Taille</th><th className="px-5 font-medium">Somme de contrôle</th></tr></thead>
              <tbody className="divide-y divide-border">
                {backups.map((b) => (
                  <tr key={b.id}>
                    <td className="px-5 py-2">{formatDate(b.startedAt, "fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</td>
                    <td>{KIND_LABEL[b.kind] ?? b.kind}</td>
                    <td><Badge tone={b.status === "succeeded" ? "success" : b.status === "failed" ? "danger" : "brand"}>{STATUS_LABEL[b.status] ?? b.status}</Badge>{b.error && <div className="max-w-56 truncate text-xs text-danger">{b.error}</div>}</td>
                    <td className="tabular text-right">{b.sizeBytes ? formatBytes(b.sizeBytes) : "—"}</td>
                    <td className="px-5 font-mono text-xs text-muted">{b.sha256 ? <span className="inline-flex items-center gap-1"><ShieldCheck className="size-3.5 text-success" />{b.sha256.slice(0, 12)}…</span> : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <p className="text-xs text-muted">Les empreintes SHA-256 et les sauvegardes aident à détecter les altérations et les pertes, mais ne constituent pas à elles seules un système d’archivage certifié à valeur probante.</p>
    </div>
  );
}
