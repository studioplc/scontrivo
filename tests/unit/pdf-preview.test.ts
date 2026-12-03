import { describe, expect, it, vi } from "vitest";
import sharp from "sharp";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

// pdf-preview imports the DB/storage layers for generatePdfPreview; only the pure renderer is tested here.
vi.mock("@/server/db", () => ({ db: {} }));
vi.mock("@/server/storage", () => ({ storage: () => ({}) }));
vi.mock("@/server/documents/ingest", () => ({ keyFor: () => "k" }));
const { renderPdfFirstPage } = await import("@/server/documents/pdf-preview");

async function invoicePdf(pages = 1) {
  const doc = await PDFDocument.create();
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  for (let i = 0; i < pages; i++) {
    const page = doc.addPage([420, 595]);
    page.drawRectangle({ x: 0, y: 535, width: 420, height: 60, color: rgb(0.4, 0.35, 0.96) });
    page.drawText(`Atelier Nord — page ${i + 1}`, { x: 30, y: 558, size: 20, font: bold, color: rgb(1, 1, 1) });
    page.drawText("TOTAL TTC 240,00 EUR", { x: 200, y: 360, size: 13, font: bold });
  }
  return Buffer.from(await doc.save());
}

describe("PDF thumbnails", () => {
  it("renders page 1 to a non-blank PNG at the target width, on a white background", async () => {
    const png = await renderPdfFirstPage(await invoicePdf(3));
    const meta = await sharp(png).metadata();
    expect(meta.format).toBe("png");
    expect(meta.width).toBe(900);
    expect(meta.height).toBeGreaterThan(1200); // A5-like portrait ratio kept
    const { channels } = await sharp(png).stats();
    expect(channels[2].min).toBeLessThan(200); // the violet header band is there
    // bottom-right corner pixel: opaque white page, not transparent/black
    const { data, info } = await sharp(png).raw().toBuffer({ resolveWithObject: true });
    const at = ((info.height - 5) * info.width + (info.width - 5)) * info.channels;
    expect(Array.from(data.subarray(at, at + 4))).toEqual([255, 255, 255, 255]);
  });

  it("rejects a corrupted file", async () => {
    await expect(renderPdfFirstPage(Buffer.from("%PDF-1.7 not really a pdf"))).rejects.toThrow();
  });
});
