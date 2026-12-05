import { NextResponse } from "next/server";
import { getContext } from "@/server/tenancy";
import { rateLimit } from "@/server/api";
import { randomToken } from "@/server/crypto";
import { driveAuthUrl, driveConfigured } from "@/server/integrations/google-drive/oauth";
import { SETTINGS_PATH, STATE_COOKIE, STATE_PATH } from "../state";

export const runtime = "nodejs";

/** GET → Google's consent screen (one screen: "Impekko wants to see and manage the files it creates"). */
export async function GET(req: Request) {
  const ctx = await getContext();
  if (!ctx) return NextResponse.redirect(new URL("/login", req.url));
  if (!driveConfigured()) return NextResponse.redirect(new URL(`${SETTINGS_PATH}?drive=unconfigured`, req.url));
  await rateLimit(`drive-connect:${ctx.userId}`, 10, 600);
  const state = randomToken(24);
  const res = NextResponse.redirect(driveAuthUrl(state, ctx.user.email));
  res.cookies.set(STATE_COOKIE, `${state}.${ctx.orgId}`, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", maxAge: 600, path: STATE_PATH });
  return res;
}
