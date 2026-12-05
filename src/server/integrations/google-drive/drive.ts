/**
 * Minimal Google Drive v3 client (raw HTTPS). Only creates and updates files: it never deletes anything remote.
 */

const API = "https://www.googleapis.com/drive/v3";
const UPLOAD = "https://www.googleapis.com/upload/drive/v3";
export const FOLDER_MIME = "application/vnd.google-apps.folder";
const FIELDS = "id,name,webViewLink,md5Checksum,trashed";

export type DriveFile = { id: string; name: string; webViewLink?: string; md5Checksum?: string; trashed?: boolean };

export class DriveError extends Error {
  constructor(public status: number, public reason: string | null, message: string) {
    super(message);
  }
  get notFound() { return this.status === 404; }
  get quotaExceeded() { return this.reason === "storageQuotaExceeded"; }
  get unauthorized() { return this.status === 401; }
}

async function call<T>(token: string, url: string, init: RequestInit = {}): Promise<T> {
  const r = await fetch(url, { ...init, headers: { Authorization: `Bearer ${token}`, ...(init.headers ?? {}) } });
  if (!r.ok) {
    const j = (await r.json().catch(() => ({}))) as { error?: { message?: string; errors?: { reason?: string }[] } };
    const reason = j.error?.errors?.[0]?.reason ?? null;
    throw new DriveError(r.status, reason, `Google Drive ${r.status}${reason ? ` (${reason})` : ""}`);
  }
  return (await r.json()) as T;
}

/** Drive query literal: backslashes and quotes escaped. */
export const q = (s: string) => `'${s.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;

/** null when the file is gone (deleted, or no longer accessible to the app). */
export async function getFile(token: string, id: string): Promise<DriveFile | null> {
  try {
    return await call<DriveFile>(token, `${API}/files/${encodeURIComponent(id)}?fields=${FIELDS}`);
  } catch (e) {
    if (e instanceof DriveError && e.notFound) return null;
    throw e;
  }
}

export async function findFolder(token: string, name: string, parentId: string): Promise<DriveFile | null> {
  const query = `name = ${q(name)} and mimeType = '${FOLDER_MIME}' and ${q(parentId)} in parents and trashed = false`;
  const r = await call<{ files: DriveFile[] }>(token, `${API}/files?${new URLSearchParams({ q: query, fields: `files(${FIELDS})`, pageSize: "1", spaces: "drive" })}`);
  return r.files[0] ?? null;
}

export async function createFolder(token: string, name: string, parentId?: string): Promise<DriveFile> {
  return call<DriveFile>(token, `${API}/files?fields=${FIELDS}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, mimeType: FOLDER_MIME, ...(parentId ? { parents: [parentId] } : {}) }),
  });
}

/** Multipart upload (files up to a few tens of MB — receipts are far smaller). */
export async function uploadFile(token: string, f: { name: string; mimeType: string; parentId: string; data: Buffer; appProperties?: Record<string, string> }): Promise<DriveFile> {
  const boundary = `impekko${Math.random().toString(36).slice(2)}`;
  const meta = JSON.stringify({ name: f.name, parents: [f.parentId], ...(f.appProperties ? { appProperties: f.appProperties } : {}) });
  const body = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${boundary}\r\nContent-Type: ${f.mimeType}\r\n\r\n`),
    f.data,
    Buffer.from(`\r\n--${boundary}--`),
  ]);
  return call<DriveFile>(token, `${UPLOAD}/files?uploadType=multipart&fields=${FIELDS}`, {
    method: "POST",
    headers: { "Content-Type": `multipart/related; boundary=${boundary}` },
    body: new Uint8Array(body),
  });
}

/** Replaces the content of a file the app created (Drive keeps the previous revisions). */
export async function updateFileContent(token: string, id: string, data: Buffer, mimeType: string): Promise<DriveFile> {
  return call<DriveFile>(token, `${UPLOAD}/files/${encodeURIComponent(id)}?uploadType=media&fields=${FIELDS}`, {
    method: "PATCH",
    headers: { "Content-Type": mimeType },
    body: new Uint8Array(data),
  });
}

export const folderUrl = (id: string) => `https://drive.google.com/drive/folders/${id}`;
