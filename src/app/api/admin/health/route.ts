import { NextResponse } from "next/server";
import { requireContext } from "@/server/tenancy";
import { route } from "@/server/api";
import { systemHealth } from "@/server/settings/health";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Detailed health — administrators only. The public /api/health exposes nothing sensitive. */
export const GET = route(async () => {
  const ctx = await requireContext("system:health");
  return NextResponse.json(await systemHealth(ctx.orgId), { headers: { "Cache-Control": "no-store" } });
});
