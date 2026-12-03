import "server-only";
import path from "node:path";
import { createRequire } from "node:module";
import { db } from "../db";
import { storage } from "../storage";
import { keyFor } from "./ingest";
import { thumbnail } from "./image";

/**
 * PDF thumbnails: page 1 is rendered with pdf.js (+ @napi-rs/canvas, its Node renderer) in the worker,
 * then reduced like any image thumbnail. Runs in the background after import, so uploads stay fast.
 * The original PDF is never modified; the thumbnail is a separate derived file.
 */
const RENDER_WIDTH = 900; // px — enough for a sharp 480 px WebP thumbnail
const MAX_PIXELS = 4_000_000; // guard against absurd page sizes

function pdfjsAssetDir(sub: string) {
  const req = createRequire(import.meta.url);
  return path.join(path.dirname(req.resolve("pdfjs-dist/package.json")), sub) + path.sep;
}

/** Renders page 1 of a PDF to PNG. Throws on encrypted / corrupted files. */
export async function renderPdfFirstPage(pdf: Buffer): Promise<Buffer> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = pdfjs.getDocument({
    data: new Uint8Array(pdf),
    disableFontFace: true,
    useSystemFonts: false,
    standardFontDataUrl: pdfjsAssetDir("standard_fonts"),
    cMapUrl: pdfjsAssetDir("cmaps"),
    cMapPacked: true,
    verbosity: 0,
  });
  const doc = await task.promise;
  try {
    const page = await doc.getPage(1);
    const base = page.getViewport({ scale: 1 });
    let scale = RENDER_WIDTH / base.width;
    if (base.width * base.height * scale * scale > MAX_PIXELS) scale = Math.sqrt(MAX_PIXELS / (base.width * base.height));
    const viewport = page.getViewport({ scale });
    const factory = (doc as unknown as { canvasFactory: { create(w: number, h: number): { canvas: { toBuffer(type: "image/png"): Buffer }; context: unknown } } }).canvasFactory;
    const { canvas, context } = factory.create(Math.ceil(viewport.width), Math.ceil(viewport.height));
    // white background: transparent PDF pages would otherwise render on black
    const ctx = context as { fillStyle: string; fillRect(x: number, y: number, w: number, h: number): void };
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, Math.ceil(viewport.width), Math.ceil(viewport.height));
    await page.render({ canvas: canvas as unknown as HTMLCanvasElement, canvasContext: context as CanvasRenderingContext2D, viewport }).promise;
    return canvas.toBuffer("image/png");
  } finally {
    await task.destroy();
  }
}

/** Creates the thumbnail of a PDF document if it has none. Idempotent; returns false when skipped. */
export async function generatePdfPreview(documentId: string): Promise<boolean> {
  const doc = await db.document.findUnique({ where: { id: documentId }, select: { id: true, organizationId: true, mimeType: true, storageKey: true, thumbnailKey: true } });
  if (!doc || doc.mimeType !== "application/pdf" || doc.thumbnailKey) return false;
  const store = storage();
  const png = await renderPdfFirstPage(await store.get(doc.storageKey));
  const thumbKey = keyFor(doc.organizationId, "thumbs", "webp");
  await store.put(thumbKey, await thumbnail(png), "image/webp");
  // conditional update: never overwrite a thumbnail written concurrently
  const { count } = await db.document.updateMany({ where: { id: doc.id, thumbnailKey: null }, data: { thumbnailKey: thumbKey } });
  if (!count) await store.delete(thumbKey).catch(() => undefined);
  return count > 0;
}
