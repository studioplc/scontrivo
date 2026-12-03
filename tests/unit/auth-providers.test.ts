import { afterEach, describe, expect, it } from "vitest";
import { createPublicKey, generateKeyPairSync, verify } from "node:crypto";
import { appleClientSecret, enabledSocialProviders } from "@/server/auth-providers";
import { isSuperAdminEmail } from "@/server/admin-emails";

const saved = { ...process.env };
afterEach(() => { process.env = { ...saved }; });

describe("social providers", () => {
  it("enables a provider only when all its credentials are set", () => {
    for (const k of ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "APPLE_CLIENT_ID", "APPLE_TEAM_ID", "APPLE_KEY_ID", "APPLE_PRIVATE_KEY"]) delete process.env[k];
    expect(enabledSocialProviders()).toEqual([]);
    process.env.GOOGLE_CLIENT_ID = "id";
    expect(enabledSocialProviders()).toEqual([]);
    process.env.GOOGLE_CLIENT_SECRET = "secret";
    expect(enabledSocialProviders()).toEqual(["google"]);
  });

  it("signs a valid ES256 Apple client secret from a .p8 key with escaped newlines", () => {
    const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
    Object.assign(process.env, { APPLE_CLIENT_ID: "fr.example.web", APPLE_TEAM_ID: "TEAM123456", APPLE_KEY_ID: "KEY1234567", APPLE_PRIVATE_KEY: privateKey.export({ type: "pkcs8", format: "pem" }).toString().replace(/\n/g, "\\n") });
    const jwt = appleClientSecret(1_800_000_000);
    const [h, p, s] = jwt.split(".");
    expect(JSON.parse(Buffer.from(h, "base64url").toString())).toEqual({ alg: "ES256", kid: "KEY1234567" });
    const payload = JSON.parse(Buffer.from(p, "base64url").toString());
    expect(payload).toMatchObject({ iss: "TEAM123456", sub: "fr.example.web", aud: "https://appleid.apple.com", iat: 1_800_000_000 });
    expect(payload.exp - payload.iat).toBeLessThanOrEqual(180 * 86400);
    expect(verify("sha256", Buffer.from(`${h}.${p}`), { key: createPublicKey(publicKey.export({ type: "spki", format: "pem" })), dsaEncoding: "ieee-p1363" }, Buffer.from(s, "base64url"))).toBe(true);
  });

  it("recognises super admins from SUPER_ADMIN_EMAILS, case-insensitively", () => {
    process.env.SUPER_ADMIN_EMAILS = " Boss@Example.fr , other@x.fr";
    expect(isSuperAdminEmail("boss@example.fr")).toBe(true);
    expect(isSuperAdminEmail("someone@example.fr")).toBe(false);
    delete process.env.SUPER_ADMIN_EMAILS;
    expect(isSuperAdminEmail("boss@example.fr")).toBe(false);
  });
});
