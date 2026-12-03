import "server-only";
import { createCipheriv, createDecipheriv, randomBytes, createHash } from "node:crypto";

// AES-256-GCM envelope for secrets at rest (API keys, OAuth tokens).
// Format: v1:<iv b64>:<tag b64>:<ciphertext b64>
function key(): Buffer {
  const raw = Buffer.from(process.env.ENCRYPTION_KEY ?? "", "base64");
  if (raw.length !== 32) throw new Error("ENCRYPTION_KEY must decode to 32 bytes");
  return raw;
}

export function encryptSecret(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const ct = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64"), cipher.getAuthTag().toString("base64"), ct.toString("base64")].join(":");
}

export function decryptSecret(payload: string): string {
  const [v, iv, tag, ct] = payload.split(":");
  if (v !== "v1") throw new Error("Unknown secret format");
  const decipher = createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64"));
  decipher.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(ct, "base64")), decipher.final()]).toString("utf8");
}

export function sha256(data: Buffer | string): string {
  return createHash("sha256").update(data).digest("hex");
}

export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

/** Mask secrets for display / logs: "sk-ant-…a1b2" */
export function maskSecret(last4?: string | null): string {
  return last4 ? `••••••••${last4}` : "";
}
