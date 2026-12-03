import { NextResponse } from "next/server";
import { z } from "zod";
import { requireContext } from "@/server/tenancy";
import { route } from "@/server/api";
import { db } from "@/server/db";

export const POST = route(async (req: Request) => {
  const ctx = await requireContext();
  const { orgId } = z.object({ orgId: z.string().uuid() }).parse(await req.json());
  const m = await db.organizationMember.findFirst({ where: { userId: ctx.userId, organizationId: orgId, isActive: true } });
  if (!m) return NextResponse.json({ error: "Vous n'êtes pas membre de cette organisation" }, { status: 403 });
  await db.userSettings.upsert({ where: { userId: ctx.userId }, create: { userId: ctx.userId, activeOrganizationId: orgId }, update: { activeOrganizationId: orgId } });
  return NextResponse.json({ ok: true });
});
