import { fileTypeFromBuffer } from "file-type";

export const ACCEPTED_MIME = new Set([
  "image/jpeg", "image/png", "image/webp", "image/heic", "image/heif", "image/tiff", "application/pdf",
]);

/** Verifies the real type from magic bytes — never trusts the browser-provided MIME or extension. */
export async function sniff(buf: Buffer): Promise<{ mime: string; ext: string } | null> {
  const t = await fileTypeFromBuffer(buf);
  if (!t) return null;
  const mime = t.mime === "image/heic-sequence" || t.mime === "image/heif-sequence" ? "image/heic" : t.mime;
  if (!ACCEPTED_MIME.has(mime)) return null;
  return { mime, ext: t.ext };
}

/** Optional ClamAV (clamd INSTREAM) scan. Returns null when no scanner is configured. */
export async function virusScan(buf: Buffer): Promise<{ clean: boolean; signature?: string } | null> {
  const host = process.env.CLAMAV_HOST;
  if (!host) return null;
  const net = await import("node:net");
  return new Promise((resolve, reject) => {
    const sock = net.createConnection({ host, port: Number(process.env.CLAMAV_PORT ?? 3310) });
    let out = "";
    sock.setTimeout(30_000, () => sock.destroy(new Error("ClamAV timeout")));
    sock.on("data", (d) => (out += d.toString()));
    sock.on("error", reject);
    sock.on("end", () => {
      const clean = /OK\0?$/.test(out.trim());
      resolve({ clean, signature: clean ? undefined : out.replace(/^stream: /, "").replace(/ FOUND\0?$/, "").trim() });
    });
    sock.write("zINSTREAM\0");
    const chunk = 64 * 1024;
    for (let i = 0; i < buf.length; i += chunk) {
      const part = buf.subarray(i, i + chunk);
      const len = Buffer.alloc(4);
      len.writeUInt32BE(part.length);
      sock.write(len);
      sock.write(part);
    }
    sock.end(Buffer.alloc(4));
  });
}
