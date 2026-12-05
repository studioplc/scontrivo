import "server-only";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

const WIN_ANSI_EXTRA = new Set("€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ".split(""));
/** Standard fonts only cover WinAnsi: other characters become "?" so rendering never fails. */
function winAnsi(s: string) {
  return s
    .normalize("NFKC")
    .replace(/[  -   ]/g, " ")
    .replace(/\t/g, "    ")
    .split("")
    .map((c) => (c.charCodeAt(0) < 256 || WIN_ANSI_EXTRA.has(c) ? c : "?"))
    .join("")
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g, "");
}

/** Readable text from an HTML e-mail body (receipts sent as HTML, e.g. ride or online-shop confirmations). */
export function htmlToText(html: string) {
  return html
    .replace(/<(style|script|head)[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|tr|li|h[1-6]|table|section)>/gi, "\n")
    .replace(/<\/t[dh]>/gi, "  ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&euro;/gi, "€")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * A PDF copy of an e-mail without attachment (the receipt is the message itself), so it is kept as a
 * proof and read by the AI like any other document.
 */
export async function emailToPdf(m: { subject: string; from: string; date: string | null; text: string }) {
  const pdf = await PDFDocument.create();
  pdf.setTitle(winAnsi(m.subject || "E-mail"));
  pdf.setProducer("Impekko");
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const W = 595.28, H = 841.89, M = 48, size = 10, lead = 14;
  let page = pdf.addPage([W, H]);
  let y = H - M;
  const newPageIfNeeded = () => {
    if (y < M) { page = pdf.addPage([W, H]); y = H - M; }
  };
  const wrap = (line: string, f: typeof font, s: number) => {
    const out: string[] = [];
    let cur = "";
    for (const word of line.split(/(\s+)/)) {
      const next = cur + word;
      if (f.widthOfTextAtSize(next, s) <= W - 2 * M) { cur = next; continue; }
      if (cur.trim()) out.push(cur.trimEnd());
      cur = word.trimStart();
      while (f.widthOfTextAtSize(cur, s) > W - 2 * M) { // one very long token (URL…)
        let i = cur.length;
        while (i > 1 && f.widthOfTextAtSize(cur.slice(0, i), s) > W - 2 * M) i--;
        out.push(cur.slice(0, i));
        cur = cur.slice(i);
      }
    }
    out.push(cur.trimEnd());
    return out;
  };
  const write = (text: string, f = font, s = size, color = rgb(0.1, 0.12, 0.18)) => {
    for (const raw of winAnsi(text).split(/\r?\n/)) {
      for (const line of wrap(raw, f, s)) {
        newPageIfNeeded();
        page.drawText(line, { x: M, y, size: s, font: f, color });
        y -= s === size ? lead : s * 1.35;
      }
    }
  };
  write(m.subject || "(sans objet)", bold, 13);
  write(`De : ${m.from}${m.date ? `   ·   ${m.date}` : ""}`, font, 9, rgb(0.39, 0.45, 0.55));
  y -= 8;
  write(m.text.slice(0, 20_000));
  return Buffer.from(await pdf.save());
}
