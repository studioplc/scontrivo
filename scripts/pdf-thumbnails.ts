/**
 * Generates the missing thumbnails of already-imported PDFs (page 1). Idempotent: PDFs that already
 * have a thumbnail are skipped; originals are never modified.
 * Usage: pnpm tsx --conditions=react-server --env-file=.env scripts/pdf-thumbnails.ts
 */
import { db } from "../src/server/db";
import { generatePdfPreview } from "../src/server/documents/pdf-preview";

async function main() {
  const docs = await db.document.findMany({ where: { mimeType: "application/pdf", thumbnailKey: null }, select: { id: true, originalFilename: true } });
  let ok = 0, failed = 0;
  for (const d of docs) {
    try { if (await generatePdfPreview(d.id)) ok++; }
    catch (e) { failed++; console.warn(`  ✗ ${d.originalFilename}: ${(e as Error).message}`); }
  }
  console.log(`${docs.length} PDF sans vignette · ${ok} générée(s) · ${failed} échec(s)`);
}
main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
