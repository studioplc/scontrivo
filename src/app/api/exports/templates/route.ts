import { NextResponse } from "next/server";
import { z } from "zod";
import { requireContext } from "@/server/tenancy";
import { route } from "@/server/api";
import { db } from "@/server/db";
import { EXPORT_COLUMNS } from "@/server/exports/columns";

const keys = EXPORT_COLUMNS.map((c) => c.key) as [string, ...string[]];
const Body = z.object({ name: z.string().trim().min(1).max(60), format: z.enum(["csv", "xlsx", "json"]), columns: z.array(z.enum(keys)).min(1).max(40) });

export const GET = route(async () => {
  const ctx = await requireContext();
  const items = await db.exportTemplate.findMany({ where: { organizationId: ctx.orgId }, orderBy: { createdAt: "asc" } });
  return NextResponse.json({ items });
});

export const POST = route(async (req: Request) => {
  const ctx = await requireContext("export");
  const body = Body.parse(await req.json());
  const t = await db.exportTemplate.create({ data: { organizationId: ctx.orgId, ...body } });
  return NextResponse.json(t, { status: 201 });
});

export const DELETE = route(async (req: Request) => {
  const ctx = await requireContext("export");
  const id = new URL(req.url).searchParams.get("id") ?? "";
  await db.exportTemplate.deleteMany({ where: { id, organizationId: ctx.orgId } });
  return NextResponse.json({ ok: true });
});
