import "server-only";
import { createPrivateKey, sign } from "node:crypto";

/**
 * "Continue with Google / Apple". Each provider is enabled only when its credentials are set in the server
 * environment; the buttons are hidden otherwise. Secrets never leave the server.
 *
 * Google: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET
 *   redirect URI to register: <APP_URL>/api/auth/callback/google
 * Apple:  APPLE_CLIENT_ID (Services ID), APPLE_TEAM_ID, APPLE_KEY_ID, APPLE_PRIVATE_KEY (.p8 content; "\n" allowed)
 *   return URL to register:  <APP_URL>/api/auth/callback/apple
 */

export type SocialProviderId = "google" | "apple";

export function googleConfigured() {
  return !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
}

export function appleConfigured() {
  return !!(process.env.APPLE_CLIENT_ID && process.env.APPLE_TEAM_ID && process.env.APPLE_KEY_ID && process.env.APPLE_PRIVATE_KEY);
}

export function enabledSocialProviders(): SocialProviderId[] {
  return [...(googleConfigured() ? ["google" as const] : []), ...(appleConfigured() ? ["apple" as const] : [])];
}

const b64url = (b: Buffer | string) => Buffer.from(b).toString("base64url");

/** Apple's client secret is an ES256 JWT signed with the .p8 key, valid at most 6 months. */
export function appleClientSecret(now = Math.floor(Date.now() / 1000)) {
  const key = createPrivateKey((process.env.APPLE_PRIVATE_KEY ?? "").replace(/\\n/g, "\n"));
  const header = b64url(JSON.stringify({ alg: "ES256", kid: process.env.APPLE_KEY_ID }));
  const payload = b64url(JSON.stringify({ iss: process.env.APPLE_TEAM_ID, iat: now, exp: now + 150 * 86400, aud: "https://appleid.apple.com", sub: process.env.APPLE_CLIENT_ID }));
  const sig = sign("sha256", Buffer.from(`${header}.${payload}`), { key, dsaEncoding: "ieee-p1363" });
  return `${header}.${payload}.${b64url(sig)}`;
}

let appleCache: { secret: string; until: number } | null = null;
function cachedAppleSecret() {
  const now = Date.now();
  if (!appleCache || now > appleCache.until) appleCache = { secret: appleClientSecret(), until: now + 30 * 86400_000 };
  return appleCache.secret;
}

export function socialProvidersConfig() {
  const cfg: Record<string, unknown> = {};
  if (googleConfigured()) {
    cfg.google = { clientId: process.env.GOOGLE_CLIENT_ID!, clientSecret: process.env.GOOGLE_CLIENT_SECRET!, prompt: "select_account" };
  }
  if (appleConfigured()) {
    cfg.apple = {
      clientId: process.env.APPLE_CLIENT_ID!,
      // Getter: regenerated monthly so a long-running server never presents an expired secret.
      get clientSecret() { return cachedAppleSecret(); },
    };
  }
  return cfg;
}
