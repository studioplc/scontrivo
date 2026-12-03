"use client";
import { openDB, type IDBPDatabase } from "idb";

/**
 * Durable on-device queue for captured receipts.
 * - Every capture is written to IndexedDB BEFORE any upload is attempted → never lost on network failure.
 * - Blobs are encrypted at rest with a non-extractable AES-GCM key kept in IndexedDB (WebCrypto),
 *   so the raw image is not readable from the storage files alone.
 * - Upload is idempotent server-side (clientCaptureId = item.id).
 */
export type QueueItem = {
  id: string;
  name: string;
  type: string;
  source: "CAMERA" | "GALLERY" | "UPLOAD";
  createdAt: number;
  attempts: number;
  status: "pending" | "uploading" | "failed";
  error?: string;
  latitude?: number | null;
  longitude?: number | null;
  // encrypted payloads
  iv?: Uint8Array;
  data?: ArrayBuffer;
  pIv?: Uint8Array;
  pData?: ArrayBuffer;
  // legacy / share-target items (unencrypted)
  blob?: Blob;
};

const DB = "smart-expenses";
let dbp: Promise<IDBPDatabase> | null = null;
function db() {
  if (!dbp)
    dbp = openDB(DB, 2, {
      upgrade(d) {
        if (!d.objectStoreNames.contains("queue")) d.createObjectStore("queue", { keyPath: "id" });
        if (!d.objectStoreNames.contains("keys")) d.createObjectStore("keys");
      },
    });
  return dbp;
}

async function key(): Promise<CryptoKey> {
  const d = await db();
  let k = (await d.get("keys", "queue")) as CryptoKey | undefined;
  if (!k) {
    k = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
    await d.put("keys", k, "queue");
  }
  return k;
}

async function enc(blob: Blob) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await key(), await blob.arrayBuffer());
  return { iv, data };
}
async function dec(iv: Uint8Array, data: ArrayBuffer, type: string) {
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: iv as BufferSource }, await key(), data);
  return new Blob([plain], { type });
}

const listeners = new Set<() => void>();
export function onQueueChange(fn: () => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}
const emit = () => listeners.forEach((f) => f());

export async function enqueue(input: { original: Blob; processed?: Blob | null; name: string; source: QueueItem["source"]; latitude?: number | null; longitude?: number | null }) {
  const id = crypto.randomUUID();
  const o = await enc(input.original);
  const p = input.processed ? await enc(input.processed) : null;
  const item: QueueItem = {
    id, name: input.name, type: input.original.type || "image/jpeg", source: input.source, createdAt: Date.now(), attempts: 0, status: "pending",
    latitude: input.latitude ?? null, longitude: input.longitude ?? null, iv: o.iv, data: o.data, pIv: p?.iv, pData: p?.data,
  };
  await (await db()).put("queue", item);
  emit();
  return id;
}

export async function list(): Promise<QueueItem[]> {
  return ((await (await db()).getAll("queue")) as QueueItem[]).sort((a, b) => a.createdAt - b.createdAt);
}
export async function remove(id: string) {
  await (await db()).delete("queue", id);
  emit();
}
async function patch(id: string, p: Partial<QueueItem>) {
  const d = await db();
  const cur = (await d.get("queue", id)) as QueueItem | undefined;
  if (cur) await d.put("queue", { ...cur, ...p });
  emit();
}

let flushing = false;
/** Uploads pending items sequentially. Returns number uploaded. */
type Uploaded = { documentId: string; exactDuplicateOf: string | null };
const uploadedListeners = new Set<(clientId: string, r: Uploaded) => void>();
/** Called once per item successfully sent to the server (clientId = queue item id). */
export function onUploaded(cb: (clientId: string, r: Uploaded) => void) {
  uploadedListeners.add(cb);
  return () => { uploadedListeners.delete(cb); };
}

export async function flush(opts?: { includeFailed?: boolean }): Promise<number> {
  if (flushing || (typeof navigator !== "undefined" && !navigator.onLine)) return 0;
  flushing = true;
  let done = 0;
  try {
    for (const item of await list()) {
      if (item.status === "failed" && !opts?.includeFailed) continue;
      await patch(item.id, { status: "uploading" });
      try {
        const original = item.blob ?? (item.iv && item.data ? await dec(item.iv, item.data, item.type) : null);
        if (!original) throw Object.assign(new Error("Élément de la file corrompu"), { permanent: true });
        const fd = new FormData();
        fd.set("file", new File([original], item.name, { type: item.type }));
        if (item.pIv && item.pData) fd.set("processed", new File([await dec(item.pIv, item.pData, "image/jpeg")], "processed.jpg", { type: "image/jpeg" }));
        fd.set("source", item.source);
        fd.set("clientCaptureId", item.id);
        if (item.latitude != null) fd.set("latitude", String(item.latitude));
        if (item.longitude != null) fd.set("longitude", String(item.longitude));
        const res = await fetch("/api/documents", { method: "POST", body: fd });
        if (res.ok) {
          const body = (await res.json().catch(() => null)) as { id?: string; exactDuplicateOf?: string | null } | null;
          await remove(item.id);
          if (body?.id) for (const cb of uploadedListeners) cb(item.id, { documentId: body.id, exactDuplicateOf: body.exactDuplicateOf ?? null });
          done++;
          continue;
        }
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        if (res.status === 401) throw new Error("Session expirée — reconnectez-vous pour importer");
        if (res.status >= 400 && res.status < 500 && res.status !== 408 && res.status !== 429) {
          await patch(item.id, { status: "failed", error: body.error ?? `Refusé (${res.status})`, attempts: item.attempts + 1 });
          continue;
        }
        throw new Error(body.error ?? `Erreur serveur ${res.status}`);
      } catch (e) {
        await patch(item.id, { status: "pending", error: (e as Error).message, attempts: item.attempts + 1 });
        break; // network trouble — stop and retry later
      }
    }
  } finally {
    flushing = false;
  }
  return done;
}

export async function preview(item: QueueItem): Promise<string | null> {
  try {
    const b = item.blob ?? (item.pIv && item.pData ? await dec(item.pIv, item.pData, "image/jpeg") : item.iv && item.data ? await dec(item.iv, item.data, item.type) : null);
    return b && b.type.startsWith("image/") ? URL.createObjectURL(b) : null;
  } catch {
    return null;
  }
}
