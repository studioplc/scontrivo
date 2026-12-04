import "server-only";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { storage } from "../storage";
import { expenseRef } from "../expenses/service";
import { currencyDecimals, dec, Decimal } from "@/lib/money";
import { formatDate } from "@/lib/utils";

/**
 * Standard PDF fonts only support WinAnsi. Characters outside it (CJK, etc.) are transliterated or
 * replaced so generation never fails. (To print CJK natively, embed a Unicode TTF with @pdf-lib/fontkit.)
 */
const WIN_ANSI_EXTRA = new Set("€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ".split(""));
function safe(s: string | null | undefined): string {
  if (!s) return "";
  return s
    .normalize("NFKC")
    .replace(/[\u2028\u2029\r\n\t]+/g, " ")
    // Narrow/thin/figure spaces (fr-FR Intl output) are not in WinAnsi.
    .replace(/[\u00a0\u2000-\u200a\u202f\u205f]/g, " ")
    .split("")
    .map((c) => (c.charCodeAt(0) < 256 || WIN_ANSI_EXTRA.has(c) ? c : "?"))
    .join("")
    .replace(/\?{2,}/g, "…");
}

export type PdfExpense = {
  number: number;
  transactionDate: Date;
  merchantName: string | null;
  description: string | null;
  currency: string;
  total: { toString(): string };
  baseAmount: { toString(): string };
  baseCurrency: string;
  isPersonal: boolean;
  isCompanyPaid: boolean;
  category: { name: string } | null;
  documents: { mimeType: string; storageKey: string; optimizedKey: string | null; originalFilename: string }[];
};

export type PdfInput = {
  orgName: string;
  title: string;
  reference?: string;
  meta: [string, string][]; // label/value pairs on the cover
  baseCurrency: string;
  expenses: PdfExpense[];
  totals?: { label: string; value: string; strong?: boolean }[];
  includeReceipts: boolean;
};

const INK = rgb(0.063, 0.094, 0.157);
const MUTED = rgb(0.39, 0.45, 0.55);
const BRAND = rgb(0.388, 0.357, 1);
const LINE = rgb(0.9, 0.91, 0.94);
const A4: [number, number] = [595.28, 841.89];
const M = 40;

/** French amount formatting without float conversion: "1 497,02" (regular spaces, WinAnsi-safe). */
export function frAmount(v: { toString(): string }, c: string) {
  const [int, frac] = dec(v.toString()).toFixed(currencyDecimals(c)).split(".");
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  return frac ? `${grouped},${frac}` : grouped;
}
const fmt = frAmount;

/** Short French date for PDF display, e.g. "03/12/2026". */
export const frDate = (d: Date) => formatDate(d, undefined, { day: "2-digit", month: "2-digit", year: "numeric" });

function truncate(text: string, font: PDFFont, size: number, max: number) {
  let t = safe(text);
  if (font.widthOfTextAtSize(t, size) <= max) return t;
  while (t.length > 1 && font.widthOfTextAtSize(t + "…", size) > max) t = t.slice(0, -1);
  return t + "…";
}

export async function buildExpensesPdf(input: PdfInput): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(safe(input.title));
  pdf.setProducer("DolceBazar");
  pdf.setCreator("DolceBazar");
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const base = input.baseCurrency;

  let page: PDFPage = pdf.addPage(A4);
  let y = A4[1] - M;
  const text = (p: PDFPage, s: string, x: number, yy: number, size = 9, f = font, color = INK) => p.drawText(safe(s), { x, y: yy, size, font: f, color });
  const textRight = (p: PDFPage, s: string, xRight: number, yy: number, size = 9, f = font, color = INK) => {
    const t = safe(s);
    p.drawText(t, { x: xRight - f.widthOfTextAtSize(t, size), y: yy, size, font: f, color });
  };

  // ── Cover / header
  page.drawRectangle({ x: 0, y: A4[1] - 6, width: A4[0], height: 6, color: BRAND });
  text(page, input.orgName, M, y - 6, 11, bold, MUTED);
  if (input.reference) textRight(page, input.reference, A4[0] - M, y - 6, 11, bold, MUTED);
  y -= 40;
  text(page, truncate(input.title, bold, 22, A4[0] - 2 * M), M, y, 22, bold);
  y -= 26;
  for (const [k, v] of input.meta) {
    text(page, k, M, y, 9, font, MUTED);
    text(page, truncate(v, font, 9, 380), M + 110, y, 9);
    y -= 14;
  }
  y -= 10;

  // ── Summary by category
  const byCat = new Map<string, Decimal>();
  for (const e of input.expenses) byCat.set(e.category?.name ?? "Sans catégorie", (byCat.get(e.category?.name ?? "Sans catégorie") ?? new Decimal(0)).plus(dec(e.baseAmount.toString())));
  text(page, "Synthèse par catégorie", M, y, 11, bold);
  y -= 16;
  for (const [k, v] of [...byCat.entries()].sort((a, b) => b[1].comparedTo(a[1]))) {
    text(page, k, M, y, 9);
    textRight(page, `${fmt(v, base)} ${base}`, A4[0] - M, y, 9);
    y -= 13;
  }
  y -= 4;
  page.drawLine({ start: { x: M, y }, end: { x: A4[0] - M, y }, thickness: 0.6, color: LINE });
  y -= 14;
  for (const t of input.totals ?? []) {
    text(page, t.label, M, y, t.strong ? 11 : 9.5, t.strong ? bold : font, t.strong ? INK : MUTED);
    textRight(page, t.value, A4[0] - M, y, t.strong ? 11 : 9.5, t.strong ? bold : font);
    y -= t.strong ? 18 : 14;
  }
  y -= 14;

  // ── Line table
  const cols = [
    { h: "Réf.", x: M, w: 62 },
    { h: "Date", x: M + 62, w: 58 },
    { h: "Fournisseur / description", x: M + 120, w: 165 },
    { h: "Catégorie", x: M + 290, w: 85 },
    { h: "Montant orig.", x: M + 380, w: 70, right: true },
    { h: base, x: M + 455, w: 60, right: true },
  ];
  const header = () => {
    page.drawRectangle({ x: M - 4, y: y - 4, width: A4[0] - 2 * M + 8, height: 16, color: rgb(0.953, 0.961, 0.976) });
    for (const c of cols) (c.right ? textRight(page, c.h, c.x + c.w, y, 8, bold, MUTED) : text(page, c.h, c.x, y, 8, bold, MUTED));
    y -= 18;
  };
  text(page, "Dépenses", M, y, 11, bold);
  y -= 18;
  header();
  for (const e of input.expenses) {
    if (y < M + 30) {
      page = pdf.addPage(A4);
      y = A4[1] - M;
      header();
    }
    const reimb = !e.isPersonal && !e.isCompanyPaid;
    text(page, expenseRef(e.number), cols[0].x, y, 8);
    text(page, frDate(e.transactionDate), cols[1].x, y, 8);
    text(page, truncate(e.merchantName ?? "—", bold, 8, cols[2].w), cols[2].x, y, 8, bold);
    text(page, truncate(e.category?.name ?? "—", font, 8, cols[3].w), cols[3].x, y, 8);
    textRight(page, `${fmt(e.total, e.currency)} ${e.currency}`, cols[4].x + cols[4].w, y, 8);
    textRight(page, fmt(e.baseAmount, base), cols[5].x + cols[5].w, y, 8, bold);
    if (e.description || !reimb) {
      text(page, truncate([e.description, !reimb ? (e.isPersonal ? "(personnelle — non remboursable)" : "(payée par l’entreprise)") : null].filter(Boolean).join(" "), font, 7, cols[2].w + cols[3].w), cols[2].x, y - 9, 7, font, MUTED);
      y -= 9;
    }
    y -= 6;
    page.drawLine({ start: { x: M, y }, end: { x: A4[0] - M, y }, thickness: 0.4, color: LINE });
    y -= 10;
  }

  // ── Annex: receipts
  if (input.includeReceipts) {
    const store = storage();
    for (const e of input.expenses) {
      for (const d of e.documents) {
        const label = `Annexe — ${expenseRef(e.number)} · ${frDate(e.transactionDate)} · ${e.merchantName ?? ""} · ${fmt(e.total, e.currency)} ${e.currency}`;
        try {
          if (d.mimeType === "application/pdf") {
            const src = await PDFDocument.load(await store.get(d.storageKey), { ignoreEncryption: true });
            const pages = await pdf.copyPages(src, src.getPageIndices().slice(0, 30));
            pages.forEach((p, i) => {
              pdf.addPage(p);
              if (i === 0) {
                const { height } = p.getSize();
                p.drawRectangle({ x: 0, y: height - 16, width: p.getWidth(), height: 16, color: rgb(1, 1, 1), opacity: 0.85 });
                p.drawText(safe(label).slice(0, 120), { x: 8, y: height - 11, size: 7, font, color: MUTED });
              }
            });
          } else {
            const key = d.optimizedKey ?? (["image/jpeg", "image/png"].includes(d.mimeType) ? d.storageKey : null);
            if (!key) throw new Error("no embeddable image");
            const bytes = await store.get(key);
            const img = d.optimizedKey || d.mimeType === "image/jpeg" ? await pdf.embedJpg(bytes) : await pdf.embedPng(bytes);
            const p = pdf.addPage(A4);
            p.drawText(safe(label).slice(0, 110), { x: M, y: A4[1] - M, size: 9, font: bold, color: INK });
            const maxW = A4[0] - 2 * M, maxH = A4[1] - 2 * M - 24;
            const s = Math.min(maxW / img.width, maxH / img.height, 1);
            p.drawImage(img, { x: M + (maxW - img.width * s) / 2, y: M + (maxH - img.height * s), width: img.width * s, height: img.height * s });
          }
        } catch {
          const p = pdf.addPage(A4);
          p.drawText(safe(label).slice(0, 110), { x: M, y: A4[1] - M, size: 9, font: bold, color: INK });
          p.drawText(safe(`Le justificatif « ${d.originalFilename} » n’a pas pu être intégré. L’original est conservé dans l’archive.`), { x: M, y: A4[1] - M - 20, size: 9, font, color: MUTED });
        }
      }
    }
  }

  // Footer with page numbers
  const pages = pdf.getPages();
  pages.forEach((p, i) => {
    p.drawText(safe(`${input.orgName} · ${input.reference ?? input.title} · Page ${i + 1} sur ${pages.length}`), { x: M, y: 18, size: 7, font, color: MUTED });
  });
  return Buffer.from(await pdf.save());
}
