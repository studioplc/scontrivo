import { NextResponse } from "next/server";
import { requireContext } from "@/server/tenancy";
import { route } from "@/server/api";
import { db } from "@/server/db";

export const GET = route(async () => {
  const ctx = await requireContext();
  const where = { userId: ctx.userId, organizationId: ctx.orgId };
  const [items, unread] = await Promise.all([
    db.notification.findMany({ where, orderBy: { createdAt: "desc" }, take: 30 }),
    db.notification.count({ where: { ...where, readAt: null } }),
  ]);
  return NextResponse.json({ items, unread });
});

export const POST = route(async () => {
  const ctx = await requireContext();
  await db.notification.updateMany({ where: { userId: ctx.userId, organizationId: ctx.orgId, readAt: null }, data: { readAt: new Date() } });
  return NextResponse.json({ ok: true });
});
