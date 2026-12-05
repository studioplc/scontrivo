import "server-only";
import { mkdir, readFile, writeFile, unlink, stat, readdir } from "node:fs/promises";
import path from "node:path";
import { S3Driver } from "./s3";

/**
 * Storage abstraction. Keys are opaque, tenant-prefixed paths: "<orgId>/originals/<yyyy>/<mm>/<uuid>.<ext>".
 * Files are NEVER served from a public URL — only through authenticated route handlers or short-lived signed URLs.
 */
export interface StorageDriver {
  put(key: string, data: Buffer, contentType: string): Promise<void>;
  get(key: string): Promise<Buffer>;
  delete(key: string): Promise<void>;
  exists(key: string): Promise<boolean>;
  usage(prefix: string): Promise<{ bytes: number; files: number }>;
}

class LocalDriver implements StorageDriver {
  constructor(private root: string) {}
  private p(key: string) {
    const full = path.resolve(/*turbopackIgnore: true*/ this.root, key);
    if (!full.startsWith(path.resolve(/*turbopackIgnore: true*/ this.root) + path.sep)) throw new Error("Invalid storage key");
    return full;
  }
  async put(key: string, data: Buffer) {
    const f = this.p(key);
    await mkdir(path.dirname(f), { recursive: true });
    await writeFile(f, data, { flag: "wx" }).catch(async (e: NodeJS.ErrnoException) => {
      if (e.code === "EEXIST") throw new Error("Refusing to overwrite an existing object");
      throw e;
    });
  }
  async get(key: string) {
    return readFile(this.p(key));
  }
  async delete(key: string) {
    await unlink(this.p(key)).catch(() => undefined);
  }
  async exists(key: string) {
    return stat(this.p(key)).then(() => true, () => false);
  }
  async usage(prefix: string) {
    let bytes = 0, files = 0;
    const walk = async (dir: string) => {
      const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
      for (const e of entries) {
        const f = path.join(dir, e.name);
        if (e.isDirectory()) await walk(f);
        else {
          files++;
          bytes += (await stat(f)).size;
        }
      }
    };
    await walk(this.p(prefix));
    return { bytes, files };
  }
}

let driver: StorageDriver | null = null;
export function storage(): StorageDriver {
  if (driver) return driver;
  if (process.env.STORAGE_DRIVER === "s3") {
    if (!process.env.S3_BUCKET) throw new Error("STORAGE_DRIVER=s3 requires S3_BUCKET (see docs/STORAGE.md)");
    driver = new S3Driver(process.env.S3_BUCKET);
    return driver;
  }
  driver = new LocalDriver(path.resolve(/*turbopackIgnore: true*/ process.env.STORAGE_LOCAL_DIR ?? "./storage"));
  return driver;
}
