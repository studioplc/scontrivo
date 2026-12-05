import "server-only";

/**
 * Google Drive authorisation (OAuth 2.0, raw HTTPS — no SDK).
 * Scope "drive.file": Impekko only sees the files and folders it creates itself, nothing else of the user's Drive.
 * It is a non-sensitive scope: no Google security review is needed.
 * Reuses the "Continue with Google" OAuth client (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET).
 * Redirect URI to register in Google Cloud: <APP_URL>/api/integrations/google-drive/callback
 */

export const DRIVE_FILE_SCOPE = "https://www.googleapis.com/auth/drive.file";
export const DRIVE_SCOPES = ["openid", "email", DRIVE_FILE_SCOPE];

const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const REVOKE_URL = "https://oauth2.googleapis.com/revoke";

export function driveConfigured() {
  return !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
}

export function driveRedirectUri() {
  return `${(process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "")}/api/integrations/google-drive/callback`;
}

export function driveAuthUrl(state: string, loginHint?: string) {
  const p = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID ?? "",
    redirect_uri: driveRedirectUri(),
    response_type: "code",
    scope: DRIVE_SCOPES.join(" "),
    access_type: "offline", // refresh token: sync keeps working in the background
    prompt: "consent", // always returns a refresh token, even on reconnection
    include_granted_scopes: "true",
    state,
  });
  if (loginHint) p.set("login_hint", loginHint);
  return `${AUTH_URL}?${p}`;
}

/** Google refused the grant: revoked by the user, password changed, or expired. A new authorisation is needed. */
export class GoogleAuthError extends Error {
  constructor(message: string, public revoked: boolean) {
    super(message);
  }
}

export type TokenResponse = { access_token: string; expires_in: number; refresh_token?: string; scope?: string; id_token?: string };

async function tokenRequest(body: Record<string, string>): Promise<TokenResponse> {
  const r = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID ?? "", client_secret: process.env.GOOGLE_CLIENT_SECRET ?? "", ...body }),
  });
  const json = (await r.json().catch(() => ({}))) as Partial<TokenResponse> & { error?: string; error_description?: string };
  if (!r.ok || !json.access_token) {
    const revoked = json.error === "invalid_grant" || json.error === "unauthorized_client";
    throw new GoogleAuthError(`Google OAuth: ${json.error ?? r.status}`, revoked);
  }
  return json as TokenResponse;
}

export function exchangeCode(code: string) {
  return tokenRequest({ code, redirect_uri: driveRedirectUri(), grant_type: "authorization_code" });
}

export function refreshAccessToken(refreshToken: string) {
  return tokenRequest({ refresh_token: refreshToken, grant_type: "refresh_token" });
}

/** Best effort: the user can also revoke access at myaccount.google.com/permissions. */
export async function revokeToken(token: string) {
  await fetch(REVOKE_URL, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ token }) }).catch(() => undefined);
}

export function grantedScopes(t: Pick<TokenResponse, "scope">) {
  return (t.scope ?? "").split(/\s+/).filter(Boolean);
}

/** Email of the Google account, from the id_token received directly from Google's token endpoint over TLS. */
export function emailFromIdToken(idToken?: string): string | null {
  if (!idToken) return null;
  try {
    const payload = JSON.parse(Buffer.from(idToken.split(".")[1] ?? "", "base64url").toString("utf8")) as { email?: string };
    return typeof payload.email === "string" ? payload.email : null;
  } catch {
    return null;
  }
}
