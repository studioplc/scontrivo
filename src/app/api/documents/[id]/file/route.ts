import { NextResponse } from "next/server";
import { requireContext } from "@/server/tenancy";
import { route } from "@/server/api";
import { db } from "@/server/db";
import { storage } from "@/server/storage";

export const runtime = "nodejs";

/**
 * Authenticated file access — documents never have public URLs.
 * ?variant=original|optimized|thumb   &download=1
 */
export const GET = route(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const ctx = await requireContext();
  const { id } = await params;
  const url = new URL(req.url);
  const variant = url.searchParams.get("variant") ?? "optimized";
  const doc = await db.document.findFirst({ where: { id, organizationId: ctx.orgId }, include: { expense: { select: { ownerId: true } } } });
  if (!doc) return NextResponse.json({ error: "Introuvable" }, { status: 404 });
  const ownerId = doc.expense?.ownerId ?? doc.uploadedById;
  if (!ctx.can("expense:read:all") && ownerId !== ctx.userId) return NextResponse.json({ error: "Introuvable" }, { status: 404 });

  let key = doc.storageKey, type = doc.mimeType;
  if (variant === "thumb" && doc.thumbnailKey) { key = doc.thumbnailKey; type = "image/webp"; }
  else if (variant === "optimized" && doc.optimizedKey) { key = doc.optimizedKey; type = "image/jpeg"; }
  const buf = await storage().get(key);
  const download = url.searchParams.get("download") === "1";
  const safeName = doc.originalFilename.replace(/[^\w.\- ]+/g, "_");
  return new NextResponse(new Uint8Array(buf), {
    headers: {
      "Content-Type": type,
      "Content-Length": String(buf.length),
      "Cache-Control": "private, max-age=3600",
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${safeName}"`,
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'self'",
      "X-Frame-Options": "SAMEORIGIN", // the expense page shows PDFs in an <object>; other sites still cannot frame them
    },
  });
});
