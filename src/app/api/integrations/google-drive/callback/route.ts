import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { getContext } from "@/server/tenancy";
import { db } from "@/server/db";
import { audit } from "@/server/audit";
import { encryptSecret } from "@/server/crypto";
import { enqueueDriveSync } from "@/server/jobs/queues";
import { DRIVE_FILE_SCOPE, emailFromIdToken, exchangeCode, grantedScopes, revokeToken } from "@/server/integrations/google-drive/oauth";
import { readConfig } from "@/server/integrations/google-drive/layout";
import type { Prisma } from "@/generated/prisma/client";
import { SETTINGS_PATH, STATE_COOKIE, STATE_PATH } from "../state";

export const runtime = "nodejs";

const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

export async function GET(req: NextRequest) {
  const back = (result: string) => {
    const res = NextResponse.redirect(new URL(`${SETTINGS_PATH}?drive=${result}`, req.url));
    res.cookies.set(STATE_COOKIE, "", { maxAge: 0, path: STATE_PATH });
    return res;
  };
  const ctx = await getContext();
  if (!ctx) return NextResponse.redirect(new URL("/login", req.url));
  const sp = req.nextUrl.searchParams;
  const [state, orgId] = (req.cookies.get(STATE_COOKIE)?.value ?? "").split(".");
  if (!state || !sp.get("state") || !same(state, sp.get("state")!) || orgId !== ctx.orgId) return back("expired");
  if (sp.get("error")) return back("denied"); // the user clicked "Cancel" on Google's screen
  const code = sp.get("code");
  if (!code) return back("error");

  let t;
  try {
    t = await exchangeCode(code);
  } catch (e) {
    console.error("[drive] code exchange:", (e as Error).message);
    return back("error");
  }
  // Granular consent: the user may have unticked the Drive box.
  if (!grantedScopes(t).includes(DRIVE_FILE_SCOPE)) {
    await revokeToken(t.refresh_token ?? t.access_token);
    return back("scope");
  }

  const key = { organizationId_userId_type: { organizationId: ctx.orgId, userId: ctx.userId, type: "GOOGLE_DRIVE" as const } };
  const prev = await db.integration.findUnique({ where: key, include: { credential: true } });
  const config = readConfig(prev?.config);
  const accountEmail = emailFromIdToken(t.id_token);
  // Another Google account than before: start a fresh folder there.
  if (prev && prev.accountEmail && accountEmail && prev.accountEmail !== accountEmail) {
    config.rootFolderId = undefined;
    config.folders = {};
    await db.googleDriveFile.deleteMany({ where: { integrationId: prev.id } }); // local records only; nothing is deleted in Drive
  }
  const integ = await db.integration.upsert({
    where: key,
    create: { organizationId: ctx.orgId, userId: ctx.userId, type: "GOOGLE_DRIVE", status: "CONNECTED", accountEmail, config: config as Prisma.InputJsonValue },
    update: { status: "CONNECTED", accountEmail, lastError: null, config: config as Prisma.InputJsonValue, ...(prev?.accountEmail !== accountEmail ? { lastSyncAt: null } : {}) },
  });
  const cred = {
    accessTokenEncrypted: encryptSecret(t.access_token),
    expiresAt: new Date(Date.now() + t.expires_in * 1000),
    scopes: grantedScopes(t),
    ...(t.refresh_token ? { refreshTokenEncrypted: encryptSecret(t.refresh_token) } : {}),
  };
  await db.integrationCredential.upsert({ where: { integrationId: integ.id }, create: { integrationId: integ.id, ...cred }, update: cred });
  await audit({ orgId: ctx.orgId, userId: ctx.userId, action: "integration.google_drive.connected", entityType: "Integration", entityId: integ.id });
  await enqueueDriveSync(integ.id);
  return back("connected");
}
