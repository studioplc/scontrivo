import { NextResponse } from "next/server";
import { requireContext } from "@/server/tenancy";
import { route } from "@/server/api";
import { db } from "@/server/db";
import { storage } from "@/server/storage";

export const runtime = "nodejs";

/** Serves avatars/org logos to authenticated members of the owning organization only. */
export const GET = route(async (req: Request) => {
  const ctx = await requireContext();
  const key = new URL(req.url).searchParams.get("k") ?? "";
  const m = /^([0-9a-f-]{36})\/avatars\/[\w.-]+\.(webp|png)$/.exec(key);
  if (!m) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const member = await db.organizationMember.findFirst({ where: { organizationId: m[1], userId: ctx.userId, isActive: true } });
  if (!member) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const buf = await storage().get(key).catch(() => null);
  if (!buf) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return new NextResponse(new Uint8Array(buf), {
    headers: { "Content-Type": m[2] === "png" ? "image/png" : "image/webp", "Cache-Control": "private, max-age=86400, immutable", "X-Content-Type-Options": "nosniff" },
  });
});
