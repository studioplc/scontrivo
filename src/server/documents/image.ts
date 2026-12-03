import sharp from "sharp";

export type ImageInfo = { width: number; height: number; blurScore: number; dHash: string };

/** Working copy for analysis + display: auto-rotated, max 2400px, contrast-normalized, JPEG. Original is untouched. */
export async function optimize(buf: Buffer): Promise<Buffer> {
  return sharp(buf, { failOn: "none" })
    .rotate()
    .resize({ width: 2400, height: 2400, fit: "inside", withoutEnlargement: true })
    .normalise({ lower: 1, upper: 99 })
    .jpeg({ quality: 85, mozjpeg: true })
    .toBuffer();
}

export async function thumbnail(buf: Buffer): Promise<Buffer> {
  return sharp(buf, { failOn: "none" }).rotate().resize({ width: 480, height: 480, fit: "inside" }).webp({ quality: 72 }).toBuffer();
}

/**
 * Blur: variance of a Laplacian-filtered grayscale downscale (higher = sharper).
 * dHash: 64-bit difference hash for perceptual duplicate detection.
 */
export async function analyze(buf: Buffer): Promise<ImageInfo> {
  const img = sharp(buf, { failOn: "none" }).rotate();
  const meta = await img.metadata();
  const g = await img.clone().grayscale().resize({ width: 512, height: 512, fit: "inside" }).raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = g.info;
  const px = g.data;
  let sum = 0, sumSq = 0, n = 0;
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const lap = 4 * px[i] - px[i - 1] - px[i + 1] - px[i - w] - px[i + w];
      sum += lap;
      sumSq += lap * lap;
      n++;
    }
  const mean = sum / Math.max(n, 1);
  const blurScore = sumSq / Math.max(n, 1) - mean * mean;

  const d = await img.clone().grayscale().resize(9, 8, { fit: "fill" }).raw().toBuffer();
  let bits = "";
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) bits += d[y * 9 + x] > d[y * 9 + x + 1] ? "1" : "0";
  const dHash = BigInt("0b" + bits).toString(16).padStart(16, "0");
  const rotated = (meta.orientation ?? 1) >= 5;
  return { width: (rotated ? meta.height : meta.width) ?? 0, height: (rotated ? meta.width : meta.height) ?? 0, blurScore, dHash };
}

export function hammingHex(a: string, b: string): number {
  let x = BigInt("0x" + a) ^ BigInt("0x" + b);
  let c = 0;
  while (x) {
    c += Number(x & BigInt(1));
    x >>= BigInt(1);
  }
  return c;
}

export const BLUR_THRESHOLD = 60; // below → likely blurry
