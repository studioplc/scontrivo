"use client";
/**
 * Client-side document image tools (no dependencies):
 * auto corner detection, perspective correction (homography), rotation,
 * contrast enhancement, blur & framing heuristics, smart JPEG compression.
 */
export type Pt = { x: number; y: number };

export async function loadBitmap(file: Blob): Promise<ImageBitmap> {
  return createImageBitmap(file, { imageOrientation: "from-image" });
}

function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

export function downscale(src: CanvasImageSource & { width: number; height: number }, max: number) {
  const s = Math.min(1, max / Math.max(src.width, src.height));
  const c = canvas(Math.round(src.width * s), Math.round(src.height * s));
  c.getContext("2d")!.drawImage(src, 0, 0, c.width, c.height);
  return { canvas: c, scale: s };
}

function gray(img: ImageData) {
  const g = new Float32Array(img.width * img.height);
  for (let i = 0, j = 0; i < img.data.length; i += 4, j++) g[j] = 0.299 * img.data[i] + 0.587 * img.data[i + 1] + 0.114 * img.data[i + 2];
  return g;
}

/** Laplacian variance — higher is sharper. < ~60 is usually blurry. */
export function blurScore(src: CanvasImageSource & { width: number; height: number }) {
  const { canvas: c } = downscale(src, 512);
  const img = c.getContext("2d")!.getImageData(0, 0, c.width, c.height);
  const g = gray(img);
  const w = c.width, h = c.height;
  let s = 0, s2 = 0, n = 0;
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const l = 4 * g[i] - g[i - 1] - g[i + 1] - g[i - w] - g[i + w];
      s += l; s2 += l * l; n++;
    }
  const m = s / n;
  return s2 / n - m * m;
}

/**
 * Finds the receipt quadrilateral: Otsu threshold on a downscaled grayscale image, then the extreme
 * points of the bright (paper) region along the diagonals. Falls back to a centred inset rectangle.
 */
export function detectCorners(bmp: ImageBitmap): { corners: Pt[]; confident: boolean } {
  const { canvas: c, scale } = downscale(bmp, 360);
  const w = c.width, h = c.height;
  const g = gray(c.getContext("2d")!.getImageData(0, 0, w, h));
  const hist = new Array(256).fill(0);
  for (const v of g) hist[Math.min(255, v | 0)]++;
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sumB = 0, wB = 0, best = 0, thr = 128;
  for (let t = 0; t < 256; t++) {
    wB += hist[t]; if (!wB) continue;
    const wF = g.length - wB; if (!wF) break;
    sumB += t * hist[t];
    const mB = sumB / wB, mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) ** 2;
    if (between > best) { best = between; thr = t; }
  }
  let tl = { x: 0, y: 0, v: Infinity }, tr = { x: 0, y: 0, v: -Infinity }, bl = { x: 0, y: 0, v: -Infinity }, br = { x: 0, y: 0, v: -Infinity };
  let count = 0;
  const m = 4; // ignore image borders
  for (let y = m; y < h - m; y++)
    for (let x = m; x < w - m; x++) {
      if (g[y * w + x] <= thr) continue;
      count++;
      if (x + y < tl.v) tl = { x, y, v: x + y };
      if (x - y > tr.v) tr = { x, y, v: x - y };
      if (y - x > bl.v) bl = { x, y, v: y - x };
      if (x + y > br.v) br = { x, y, v: x + y };
    }
  const frac = count / (w * h);
  const inv = 1 / scale;
  const corners = [tl, tr, br, bl].map((p) => ({ x: p.x * inv, y: p.y * inv }));
  const area = Math.abs(polyArea(corners)) / (bmp.width * bmp.height);
  const confident = frac > 0.08 && frac < 0.95 && area > 0.12 && area < 0.97;
  if (!confident) {
    const ix = bmp.width * 0.06, iy = bmp.height * 0.06;
    return { corners: [{ x: ix, y: iy }, { x: bmp.width - ix, y: iy }, { x: bmp.width - ix, y: bmp.height - iy }, { x: ix, y: bmp.height - iy }], confident: false };
  }
  return { corners, confident };
}

function polyArea(p: Pt[]) {
  let a = 0;
  for (let i = 0; i < p.length; i++) { const j = (i + 1) % p.length; a += p[i].x * p[j].y - p[j].x * p[i].y; }
  return a / 2;
}
const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);

/** Solves the 8-parameter homography mapping dst rect → src quad (for inverse sampling). */
function homography(src: Pt[], dst: Pt[]) {
  const A: number[][] = [];
  const b: number[] = [];
  for (let i = 0; i < 4; i++) {
    const { x, y } = dst[i], { x: u, y: v } = src[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
  }
  // Gaussian elimination
  const n = 8;
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r;
    [A[i], A[p]] = [A[p], A[i]]; [b[i], b[p]] = [b[p], b[i]];
    for (let r = i + 1; r < n; r++) {
      const f = A[r][i] / A[i][i];
      for (let c = i; c < n; c++) A[r][c] -= f * A[i][c];
      b[r] -= f * b[i];
    }
  }
  const h = new Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let s = b[i];
    for (let c = i + 1; c < n; c++) s -= A[i][c] * h[c];
    h[i] = s / A[i][i];
  }
  return [...h, 1];
}

/** Perspective-corrects the quad into a flat rectangle (max 2000px long side). */
export function warp(bmp: ImageBitmap, corners: Pt[], maxSide = 2000): HTMLCanvasElement {
  const [tl, tr, br, bl] = corners;
  let W = Math.max(dist(tl, tr), dist(bl, br));
  let H = Math.max(dist(tl, bl), dist(tr, br));
  const s = Math.min(1, maxSide / Math.max(W, H));
  W = Math.round(W * s); H = Math.round(H * s);
  const srcC = canvas(bmp.width, bmp.height);
  const sctx = srcC.getContext("2d")!;
  sctx.drawImage(bmp, 0, 0);
  const src = sctx.getImageData(0, 0, bmp.width, bmp.height);
  const out = canvas(W, H);
  const octx = out.getContext("2d")!;
  const dst = octx.createImageData(W, H);
  const hm = homography(corners, [{ x: 0, y: 0 }, { x: W, y: 0 }, { x: W, y: H }, { x: 0, y: H }]);
  const sw = bmp.width, sh = bmp.height, sd = src.data, dd = dst.data;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const den = hm[6] * x + hm[7] * y + hm[8];
      const u = (hm[0] * x + hm[1] * y + hm[2]) / den;
      const v = (hm[3] * x + hm[4] * y + hm[5]) / den;
      const x0 = Math.floor(u), y0 = Math.floor(v);
      if (x0 < 0 || y0 < 0 || x0 >= sw - 1 || y0 >= sh - 1) continue;
      const fx = u - x0, fy = v - y0;
      const i00 = (y0 * sw + x0) * 4, i10 = i00 + 4, i01 = i00 + sw * 4, i11 = i01 + 4;
      const o = (y * W + x) * 4;
      for (let k = 0; k < 3; k++)
        dd[o + k] = (sd[i00 + k] * (1 - fx) + sd[i10 + k] * fx) * (1 - fy) + (sd[i01 + k] * (1 - fx) + sd[i11 + k] * fx) * fy;
      dd[o + 3] = 255;
    }
  octx.putImageData(dst, 0, 0);
  return out;
}

export function rotate(c: HTMLCanvasElement, deg: 90 | -90 | 180) {
  const r = canvas(deg === 180 ? c.width : c.height, deg === 180 ? c.height : c.width);
  const ctx = r.getContext("2d")!;
  ctx.translate(r.width / 2, r.height / 2);
  ctx.rotate((deg * Math.PI) / 180);
  ctx.drawImage(c, -c.width / 2, -c.height / 2);
  return r;
}

/** Auto-levels (1–99 percentile stretch) + optional grayscale "scan" look. */
export function enhance(c: HTMLCanvasElement, mode: "auto" | "scan" | "none") {
  if (mode === "none") return c;
  const out = canvas(c.width, c.height);
  const ctx = out.getContext("2d")!;
  ctx.drawImage(c, 0, 0);
  const img = ctx.getImageData(0, 0, c.width, c.height);
  const d = img.data;
  const hist = new Uint32Array(256);
  for (let i = 0; i < d.length; i += 4) hist[(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) | 0]++;
  const total = d.length / 4;
  let lo = 0, hi = 255, acc = 0;
  for (let i = 0; i < 256; i++) { acc += hist[i]; if (acc > total * 0.01) { lo = i; break; } }
  acc = 0;
  for (let i = 255; i >= 0; i--) { acc += hist[i]; if (acc > total * 0.01) { hi = i; break; } }
  const range = Math.max(1, hi - lo);
  for (let i = 0; i < d.length; i += 4) {
    if (mode === "scan") {
      const l = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      let v = ((l - lo) / range) * 255;
      v = v > 200 ? 255 : v < 40 ? 0 : v * 1.1;
      d[i] = d[i + 1] = d[i + 2] = Math.max(0, Math.min(255, v));
    } else for (let k = 0; k < 3; k++) d[i + k] = Math.max(0, Math.min(255, ((d[i + k] - lo) / range) * 255));
  }
  ctx.putImageData(img, 0, 0);
  return out;
}

/** JPEG ~85% with a 2.5 MB soft cap (reduces quality, then size). */
export async function toJpeg(c: HTMLCanvasElement, maxBytes = 2.5 * 1024 * 1024): Promise<Blob> {
  let q = 0.86, cur = c;
  for (let i = 0; i < 6; i++) {
    const b = await new Promise<Blob>((r) => cur.toBlob((x) => r(x!), "image/jpeg", q));
    if (b.size <= maxBytes || q < 0.55) return b;
    q -= 0.08;
    if (i >= 3) cur = downscale(cur, Math.max(cur.width, cur.height) * 0.8).canvas;
  }
  return new Promise<Blob>((r) => cur.toBlob((x) => r(x!), "image/jpeg", 0.6));
}

/** Assembles cropped JPEG pages into one PDF (a multi-page receipt or invoice photographed page by page). */
export async function imagesToPdf(jpegs: Blob[]): Promise<Blob> {
  const { PDFDocument } = await import("pdf-lib");
  const doc = await PDFDocument.create();
  for (const b of jpegs) {
    const img = await doc.embedJpg(new Uint8Array(await b.arrayBuffer()));
    const w = 595; // A4 width in points; the height follows the page's own proportions
    const h = Math.round((img.height / img.width) * w);
    doc.addPage([w, h]).drawImage(img, { x: 0, y: 0, width: w, height: h });
  }
  return new Blob([(await doc.save()) as BlobPart], { type: "application/pdf" });
}
