import { Download } from "lucide-react";
import { requirePageContext } from "@/server/tenancy";
import { db } from "@/server/db";
import { storage } from "@/server/storage";
import { PageHeader } from "@/components/ui/misc";
import { Button } from "@/components/ui/button";
import { Section, Stat } from "@/components/settings/kit";
import { formatBytes } from "@/lib/utils";

export const metadata = { title: "Stockage et export" };

const SOURCE_LABEL: Record<string, string> = { CAMERA: "appareil photo", GALLERY: "galerie", UPLOAD: "import", GMAIL: "Gmail", EMAIL_FORWARD: "e-mail transféré", GOOGLE_DRIVE: "Google Drive", DEMO: "démo" };

export default async function StoragePage() {
  const ctx = await requirePageContext();
  const [usage, docs, s, bySource] = await Promise.all([
    storage().usage(ctx.orgId).catch(() => ({ bytes: 0, files: 0 })),
    db.document.aggregate({ where: { organizationId: ctx.orgId }, _count: true, _sum: { sizeBytes: true }, _avg: { sizeBytes: true } }),
    db.organizationSettings.findUniqueOrThrow({ where: { organizationId: ctx.orgId } }),
    db.document.groupBy({ by: ["source"], where: { organizationId: ctx.orgId }, _count: true }),
  ]);
  return (
    <>
      <PageHeader title="Stockage et export" description="Les originaux sont conservés sans modification ; les miniatures et copies améliorées sont des fichiers dérivés distincts." />
      <div className="space-y-6">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label="Espace disque utilisé (tous fichiers)" value={formatBytes(usage.bytes)} hint={`${usage.files} fichier${usage.files > 1 ? "s" : ""}, dérivés compris`} />
          <Stat label="Documents" value={docs._count} hint={bySource.map((b) => `${b._count} ${SOURCE_LABEL[b.source] ?? b.source.toLowerCase()}`).join(" · ") || undefined} />
          <Stat label="Taille des originaux" value={formatBytes(docs._sum.sizeBytes ?? 0)} />
          <Stat label="Taille moyenne d’un document" value={formatBytes(Math.round(docs._avg.sizeBytes ?? 0))} />
        </div>
        <p className="text-sm text-muted">Conservation des justificatifs : <span className="font-medium text-fg">{s.retentionYears} ans</span> · taille maximale d’un import : <span className="font-medium text-fg">{s.maxUploadMb} Mo</span>. Rien n’est jamais supprimé automatiquement.</p>
        <Section title="Exporter toutes les données" description="Une archive ZIP contenant toutes les dépenses (CSV, XLSX, JSON) et tous les justificatifs originaux. Pour les grandes organisations, cela peut prendre une minute.">
          <div className="flex flex-wrap items-center gap-3">
            {ctx.can("export") ? <Button asChild><a href="/api/exports?format=zip&scope=all"><Download />Télécharger l’export complet</a></Button> : <p className="text-sm text-muted">Vous avez besoin de l’autorisation d’export.</p>}
            <span className="text-xs text-muted">Les empreintes (SHA-256) de chaque original sont incluses pour les contrôles d’intégrité.</span>
          </div>
        </Section>
        <p className="text-xs text-muted">Remarque : les empreintes SHA-256 et les sauvegardes aident à détecter les altérations et les pertes, mais ne constituent pas à elles seules un système d’archivage certifié à valeur probante.</p>
      </div>
    </>
  );
}
