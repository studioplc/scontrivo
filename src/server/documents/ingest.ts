import "server-only";
import { platformAi } from "../ai/usage";
import { randomUUID } from "node:crypto";
import { db } from "../db";
import { storage } from "../storage";
import { sha256 } from "../crypto";
import { sniff, virusScan } from "./validate";
import { analyze, decodable, optimize, thumbnail, BLUR_THRESHOLD } from "./image";
import { enqueueExtraction, enqueuePdfPreview } from "../jobs/queues";
import { assertStorageAvailable } from "../billing/entitlements";
import type { DocumentSource } from "@/generated/prisma/enums";

export class IngestError extends Error {}

const SOURCE_LABELS: Record<string, string> = { CAMERA: "l'appareil photo", GALLERY: "la galerie", UPLOAD: "un import", GMAIL: "Gmail", EMAIL_FORWARD: "un transfert d'e-mail", GOOGLE_DRIVE: "Google Drive", DEMO: "la démo" };

export type IngestInput = {
  orgId: string;
  userId: string | null;
  buffer: Buffer;
  processedBuffer?: Buffer | null; // user-cropped/enhanced copy from the capture screen (derived, optional)
  filename: string;
  source: DocumentSource;
  clientCaptureId?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  gmailMessageId?: string | null;
  expenseId?: string | null; // attach as supplementary document
  autoAnalyze?: boolean;
};

export function keyFor(orgId: string, kind: string, ext: string) {
  const d = new Date();
  return `${orgId}/${kind}/${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, "0")}/${randomUUID()}.${ext}`;
}

/** Working copy (JPEG) + thumbnail + image metrics, derived from an image buffer (HEIC converted first). */
export async function deriveImageCopies(orgId: string, buf: Buffer, mime: string) {
  const store = storage();
  const opt = await optimize(await decodable(buf, mime));
  const optimizedKey = keyFor(orgId, "derived", "jpg");
  await store.put(optimizedKey, opt, "image/jpeg");
  const thumbKey = keyFor(orgId, "thumbs", "webp");
  await store.put(thumbKey, await thumbnail(opt), "image/webp");
  const info = await analyze(opt);
  let warning: string | null = null;
  if (info.blurScore < BLUR_THRESHOLD) warning = "L'image semble floue — pensez à reprendre la photo";
  if (info.width < 400 || info.height < 400) warning = "La résolution de l'image est très faible";
  return { optimizedKey, thumbKey, info, warning };
}

/**
 * Stores the original (never modified), derives working copy + thumbnail, records metadata, and
 * queues AI analysis. Idempotent on clientCaptureId (offline queue retries) and reports exact duplicates.
 */
export async function ingestDocument(input: IngestInput) {
  const settings = await db.organizationSettings.findUnique({ where: { organizationId: input.orgId } });
  const maxBytes = (settings?.maxUploadMb ?? 25) * 1024 * 1024;
  if (input.buffer.length === 0) throw new IngestError("Fichier vide");
  if (input.buffer.length > maxBytes) throw new IngestError(`Le fichier dépasse ${settings?.maxUploadMb ?? 25} Mo`);

  if (input.clientCaptureId) {
    const existing = await db.document.findUnique({
      where: { organizationId_clientCaptureId: { organizationId: input.orgId, clientCaptureId: input.clientCaptureId } },
    });
    if (existing) return { document: existing, deduplicated: true as const };
  }

  // Plan storage quota for originals (never deletes anything; only refuses new files).
  await assertStorageAvailable(input.orgId, input.buffer.length);

  const type = await sniff(input.buffer);
  if (!type) throw new IngestError("Type de fichier non pris en charge ou non reconnu. Formats acceptés : JPG, PNG, WEBP, HEIC, TIFF, PDF");

  const scan = await virusScan(input.buffer).catch((e) => {
    throw new IngestError(`Échec de l'analyse antivirus : ${(e as Error).message}`);
  });
  if (scan && !scan.clean) throw new IngestError(`Fichier rejeté par l'antivirus (${scan.signature})`);

  const hash = sha256(input.buffer);
  // Exact duplicate = same file already imported: no second expense is ever created; the original stays untouched.
  const exact = await db.document.findFirst({ where: { organizationId: input.orgId, sha256: hash }, select: { id: true, expenseId: true }, orderBy: { createdAt: "asc" } });

  const store = storage();
  const originalKey = keyFor(input.orgId, "originals", type.ext);
  await store.put(originalKey, input.buffer, type.mime);

  let optimizedKey: string | null = null, thumbKey: string | null = null;
  let info: Awaited<ReturnType<typeof analyze>> | null = null;
  let warning: string | null = null;
  let pageCount = 1;

  if (type.mime.startsWith("image/")) {
    try {
      const d = await deriveImageCopies(input.orgId, input.processedBuffer ?? input.buffer, input.processedBuffer ? "image/jpeg" : type.mime);
      ({ optimizedKey, thumbKey, info } = d);
      warning = d.warning;
    } catch (e) {
      // Not decodable even after HEIC conversion: keep the original, ask for a JPEG.
      console.error("[ingest] image decode", (e as Error).message);
      warning ="Impossible de décoder cette image pour l'analyse. L'original est conservé ; veuillez importer une copie JPEG/PNG.";
    }
  } else if (type.mime === "application/pdf") {
    try {
      const { PDFDocument } = await import("pdf-lib");
      pageCount = (await PDFDocument.load(input.buffer, { ignoreEncryption: true, updateMetadata: false })).getPageCount();
    } catch {
      warning = "Impossible de lire le PDF (chiffré ou endommagé)";
    }
  }

  const document = await db.document.create({
    data: {
      organizationId: input.orgId,
      uploadedById: input.userId,
      expenseId: input.expenseId ?? null,
      isPrimary: !input.expenseId,
      source: input.source,
      originalFilename: input.filename.slice(0, 255),
      mimeType: type.mime,
      sizeBytes: input.buffer.length,
      sha256: hash,
      perceptualHash: info?.dHash,
      storageKey: originalKey,
      optimizedKey,
      thumbnailKey: thumbKey,
      pageCount,
      width: info?.width,
      height: info?.height,
      blurScore: info?.blurScore,
      clientCaptureId: input.clientCaptureId ?? null,
      latitude: input.latitude ?? undefined,
      longitude: input.longitude ?? undefined,
      gmailMessageId: input.gmailMessageId ?? null,
      status: exact ? "DUPLICATE_SUSPECTED" : "RECEIVED",
      processingStage: exact ? "COMPLETED" : "RECEIVED",
      duplicateOfExpenseId: exact?.expenseId ?? null,
      errorMessage: warning,
      events: {
        create: [
          { type: "received", message: `Reçu via ${SOURCE_LABELS[input.source] ?? input.source.toLowerCase()}`, data: { sha256: hash, size: input.buffer.length, mime: type.mime } },
          ...(exact ? [{ type: "duplicate", message: "Fichier identique déjà importé", data: { documentId: exact.id } }] : []),
          ...(warning ? [{ type: "warning", message: warning }] : []),
        ],
      },
    },
  });

  // PDF thumbnail (page 1) rendered in the background by the worker; a failure never blocks the import.
  if (type.mime === "application/pdf") await enqueuePdfPreview(document.id).catch((e) => console.error("[pdf-preview] enqueue", (e as Error).message));

  const ai = await platformAi();
  // Platform switch (super admin) AND organisation switch (Settings › Traitement & automatisation).
  const auto = input.autoAnalyze ?? (ai.aiAutoAnalyze && (settings?.autoAnalyze ?? true));
  if (!input.expenseId && !exact && auto && ai.aiEnabled) {
    await enqueueExtraction(input.orgId, document.id);
  }
  return { document, deduplicated: false as const, exactDuplicateOf: exact?.id ?? null };
}
