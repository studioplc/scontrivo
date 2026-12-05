import { requirePageContext } from "@/server/tenancy";
import { db } from "@/server/db";
import { PageHeader } from "@/components/ui/misc";
import { GoogleDriveSettings } from "@/components/settings/google-drive";
import { driveConfigured } from "@/server/integrations/google-drive/oauth";
import { readConfig } from "@/server/integrations/google-drive/layout";
import { folderUrl } from "@/server/integrations/google-drive/drive";
import { driveScopeFor, pendingDocumentsWhere } from "@/server/integrations/google-drive/sync";

export const metadata = { title: "Google Drive" };

export default async function GoogleDrivePage({ searchParams }: { searchParams: Promise<{ drive?: string }> }) {
  const ctx = await requirePageContext();
  const { drive } = await searchParams;
  const integ = await db.integration.findUnique({
    where: { organizationId_userId_type: { organizationId: ctx.orgId, userId: ctx.userId, type: "GOOGLE_DRIVE" } },
    include: { credential: { select: { integrationId: true } } },
  });
  const connected = !!integ?.credential && integ.status !== "DISCONNECTED";
  let stats = null;
  if (integ && connected) {
    const scope = await driveScopeFor(integ.id);
    const [copied, pending, dataFiles] = await Promise.all([
      db.googleDriveFile.count({ where: { integrationId: integ.id, variant: "original" } }),
      db.document.count({ where: { organizationId: ctx.orgId, ...pendingDocumentsWhere(integ.id, scope) } }),
      db.googleDriveFile.count({ where: { integrationId: integ.id, variant: { startsWith: "data:" } } }),
    ]);
    const cfg = readConfig(integ.config);
    stats = {
      copied, pending, dataFiles,
      accountEmail: integ.accountEmail,
      status: integ.status,
      lastError: integ.lastError,
      lastSyncAt: integ.lastSyncAt?.toISOString() ?? null,
      folderUrl: cfg.rootFolderId ? folderUrl(cfg.rootFolderId) : null,
      scope: cfg.scope ?? "mine",
    };
  }
  return (
    <>
      <PageHeader title="Google Drive" description="Une copie de vos justificatifs et de vos données, rangée automatiquement dans votre propre Google Drive." />
      <GoogleDriveSettings configured={driveConfigured()} stats={stats} result={drive ?? null} canExportAll={ctx.can("export")} />
    </>
  );
}
