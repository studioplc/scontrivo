import "server-only";
import { db } from "../../db";
import { storage } from "../../storage";
import { decryptSecret, encryptSecret } from "../../crypto";
import { can } from "../../permissions";
import { loadExportExpenses, receiptFileName } from "../../exports/rows";
import { toCsv } from "../../exports/formats";
import { EXPORT_COLUMNS, type ExportColumnKey } from "../../exports/columns";
import { BRAND } from "@/lib/brand";
import type { Prisma } from "@/generated/prisma/client";
import { GoogleAuthError, refreshAccessToken } from "./oauth";
import { createFolder, DriveError, findFolder, getFile, updateFileContent, uploadFile } from "./drive";
import { dataFileName, dataVariant, extraSuffix, readConfig, receiptFolderPath, yearsOf, type DriveConfig } from "./layout";

/**
 * Copies a member's receipts (originals) and a yearly CSV of their expenses to their Google Drive:
 *   Impekko/2026/12 - décembre/2026-12-03_UBER_HKD-185.00_EXP-001245.jpg
 *   Impekko/2026/Dépenses 2026.csv
 * Never deletes or moves anything remote: a receipt deleted in the app stays in Drive; the CSV is updated in place.
 */

const BATCH = 40;
const MAX_PER_RUN = 400;
const CSV_MIME = "text/csv";
const ALL_COLUMNS = EXPORT_COLUMNS.map((c) => c.key) as ExportColumnKey[];

export const REAUTH_MESSAGE = "L’autorisation Google a expiré ou a été retirée : reconnectez Google Drive.";

type Integ = Prisma.IntegrationGetPayload<{ include: { credential: true; organization: { select: { baseCurrency: true } } } }>;

async function accessToken(integ: Integ): Promise<string> {
  const c = integ.credential!;
  if (c.expiresAt && c.expiresAt.getTime() > Date.now() + 60_000) return decryptSecret(c.accessTokenEncrypted);
  if (!c.refreshTokenEncrypted) throw new GoogleAuthError("no refresh token", true);
  const t = await refreshAccessToken(decryptSecret(c.refreshTokenEncrypted));
  await db.integrationCredential.update({
    where: { integrationId: integ.id },
    data: {
      accessTokenEncrypted: encryptSecret(t.access_token),
      expiresAt: new Date(Date.now() + t.expires_in * 1000),
      ...(t.refresh_token ? { refreshTokenEncrypted: encryptSecret(t.refresh_token) } : {}),
    },
  });
  return t.access_token;
}

/** Expenses whose receipts and data go to this member's Drive. "org" only for members allowed to export everything. */
async function expenseScope(integ: Integ, cfg: DriveConfig): Promise<Prisma.ExpenseWhereInput> {
  const base: Prisma.ExpenseWhereInput = { organizationId: integ.organizationId, isDemo: false };
  if (cfg.scope === "org") {
    const m = await db.organizationMember.findUnique({ where: { organizationId_userId: { organizationId: integ.organizationId, userId: integ.userId } }, select: { role: true, isActive: true } });
    if (m?.isActive && can(m.role, "export")) return base;
  }
  return { ...base, ownerId: integ.userId };
}

export function pendingDocumentsWhere(integrationId: string, scope: Prisma.ExpenseWhereInput): Prisma.DocumentWhereInput {
  return {
    expense: { ...scope, deletedAt: null, status: { notIn: ["RECEIVED", "PROCESSING", "ERROR"] } },
    driveFiles: { none: { integrationId, variant: "original" } },
  };
}

export async function driveScopeFor(integrationId: string) {
  const integ = await db.integration.findUniqueOrThrow({ where: { id: integrationId }, include: { credential: true, organization: { select: { baseCurrency: true } } } });
  return expenseScope(integ, readConfig(integ.config));
}

export async function syncDrive(integrationId: string): Promise<{ uploaded: number; remaining: boolean; failed: number } | null> {
  const integ = await db.integration.findUnique({ where: { id: integrationId }, include: { credential: true, organization: { select: { baseCurrency: true } } } });
  if (!integ || integ.type !== "GOOGLE_DRIVE" || integ.status === "DISCONNECTED" || !integ.credential) return null;
  const startedAt = new Date();
  const cfg = readConfig(integ.config);
  const saveConfig = () => db.integration.update({ where: { id: integ.id }, data: { config: cfg as Prisma.InputJsonValue } });

  let token: string;
  try {
    token = await accessToken(integ);
  } catch (e) {
    if (e instanceof GoogleAuthError && e.revoked) {
      await db.integration.update({ where: { id: integ.id }, data: { status: "ERROR", lastError: REAUTH_MESSAGE } });
      return null;
    }
    throw e;
  }

  // Root folder: recreated if the user deleted or trashed it — then everything is sent again into the new one.
  const root = cfg.rootFolderId ? await getFile(token, cfg.rootFolderId) : null;
  if (!root || root.trashed) {
    const existing = await findFolder(token, BRAND.name, "root");
    cfg.rootFolderId = (existing ?? (await createFolder(token, BRAND.name))).id;
    cfg.folders = {};
    if (integ.lastSyncAt) await db.googleDriveFile.deleteMany({ where: { integrationId: integ.id } }); // local records only
    await saveConfig();
  }

  const folder = async (path: { key: string; name: string }[]) => {
    let parent = cfg.rootFolderId!;
    for (const seg of path) {
      let id = cfg.folders![seg.key];
      if (!id) {
        id = ((await findFolder(token, seg.name, parent)) ?? (await createFolder(token, seg.name, parent))).id;
        cfg.folders![seg.key] = id;
        await saveConfig();
      }
      parent = id;
    }
    return parent;
  };
  /** A cached sub-folder the user deleted: forget the cache and retry once. */
  const withFolder = async <T>(path: { key: string; name: string }[], fn: (parentId: string) => Promise<T>) => {
    try {
      return await fn(await folder(path));
    } catch (e) {
      if (!(e instanceof DriveError && e.notFound)) throw e;
      for (const seg of path) delete cfg.folders![seg.key];
      await saveConfig();
      return fn(await folder(path));
    }
  };

  const scope = await expenseScope(integ, cfg);
  const where = { organizationId: integ.organizationId, ...pendingDocumentsWhere(integ.id, scope) };
  let uploaded = 0, failed = 0, lastError: string | null = null;
  const touched: Date[] = [];
  const skip = new Set<string>();

  try {
    while (uploaded + failed < MAX_PER_RUN) {
      const docs = await db.document.findMany({
        where: { ...where, id: { notIn: [...skip] } },
        select: { id: true, isPrimary: true, storageKey: true, mimeType: true, originalFilename: true, expense: { select: { transactionDate: true, merchantName: true, currency: true, total: true, number: true } } },
        orderBy: { createdAt: "asc" },
        take: BATCH,
      });
      if (!docs.length) break;
      for (const d of docs) {
        const e = d.expense!;
        try {
          const data = await storage().get(d.storageKey);
          const name = receiptFileName(e, d, extraSuffix(d.isPrimary, d.id));
          const f = await withFolder(receiptFolderPath(e.transactionDate), (parentId) =>
            uploadFile(token, { name, mimeType: d.mimeType, parentId, data, appProperties: { impekkoDocumentId: d.id } }),
          );
          await db.googleDriveFile.create({ data: { organizationId: integ.organizationId, integrationId: integ.id, documentId: d.id, driveFileId: f.id, driveFolderId: cfg.folders![receiptFolderPath(e.transactionDate)[1].key] ?? null, name, webViewLink: f.webViewLink ?? null, md5Checksum: f.md5Checksum ?? null, variant: "original" } });
          await db.document.update({ where: { id: d.id }, data: { driveStatus: "SYNCED" } });
          touched.push(e.transactionDate);
          uploaded++;
        } catch (err) {
          if (err instanceof DriveError && (err.unauthorized || err.quotaExceeded)) throw err;
          failed++;
          skip.add(d.id);
          lastError = `Un justificatif n’a pas pu être copié (${(err as Error).message}). Nouvel essai à la prochaine synchronisation.`;
          console.error(`[drive] document ${d.id}: ${(err as Error).message}`);
        }
      }
    }

    // Yearly CSV: years that received receipts, plus years whose expenses changed since the last run (or all, the first time).
    const changed = await db.expense.findMany({
      where: { ...scope, ...(integ.lastSyncAt ? { updatedAt: { gte: integ.lastSyncAt } } : {}) },
      select: { transactionDate: true },
      distinct: ["transactionDate"],
    });
    for (const year of yearsOf([...touched, ...changed.map((c) => c.transactionDate)])) {
      const rows = await loadExportExpenses({ ...scope, deletedAt: null, transactionDate: { gte: new Date(Date.UTC(year, 0, 1)), lt: new Date(Date.UTC(year + 1, 0, 1)) } });
      const csv = toCsv(rows, ALL_COLUMNS, integ.organization.baseCurrency);
      const known = await db.googleDriveFile.findFirst({ where: { integrationId: integ.id, variant: dataVariant(year) } });
      let f = known ? await updateFileContent(token, known.driveFileId, csv, CSV_MIME).catch((e) => (e instanceof DriveError && e.notFound ? null : Promise.reject(e))) : null;
      if (!f) {
        if (!rows.length) continue;
        f = await withFolder(receiptFolderPath(new Date(Date.UTC(year, 0, 1))).slice(0, 1), (parentId) => uploadFile(token, { name: dataFileName(year), mimeType: CSV_MIME, parentId, data: csv }));
        if (known) await db.googleDriveFile.delete({ where: { id: known.id } });
        await db.googleDriveFile.create({ data: { organizationId: integ.organizationId, integrationId: integ.id, driveFileId: f.id, driveFolderId: cfg.folders![String(year)] ?? null, name: dataFileName(year), webViewLink: f.webViewLink ?? null, variant: dataVariant(year) } });
      } else if (known) {
        await db.googleDriveFile.update({ where: { id: known.id }, data: { md5Checksum: f.md5Checksum ?? null, lastCheckedAt: new Date() } });
      }
    }
  } catch (err) {
    const message =
      err instanceof DriveError && err.quotaExceeded ? "Votre Google Drive est plein : libérez de l’espace, la copie reprendra automatiquement."
      : err instanceof DriveError && err.unauthorized ? REAUTH_MESSAGE
      : err instanceof GoogleAuthError ? REAUTH_MESSAGE
      : "La synchronisation a échoué. Nouvel essai automatique dans quelques minutes.";
    await db.integration.update({ where: { id: integ.id }, data: { status: "ERROR", lastError: message } });
    if (err instanceof DriveError && (err.quotaExceeded || err.unauthorized)) return { uploaded, remaining: false, failed }; // waits for the user (space, new authorisation)
    throw err;
  }

  const remaining = (await db.document.count({ where: { ...where, id: { notIn: [...skip] } } })) > 0;
  await db.integration.update({ where: { id: integ.id }, data: { status: "CONNECTED", lastSyncAt: startedAt, lastError } });
  return { uploaded, remaining, failed };
}
