import { NextResponse } from "next/server";
import { z } from "zod";
import { requireContext } from "@/server/tenancy";
import { route, rateLimit } from "@/server/api";
import { ingestDocument } from "@/server/documents/ingest";
import { audit } from "@/server/audit";

export const runtime = "nodejs";

const Meta = z.object({
  source: z.enum(["CAMERA", "GALLERY", "UPLOAD"]).default("UPLOAD"),
  clientCaptureId: z.string().max(64).optional().nullable(),
  latitude: z.coerce.number().min(-90).max(90).optional().nullable(),
  longitude: z.coerce.number().min(-180).max(180).optional().nullable(),
  expenseId: z.string().uuid().optional().nullable(),
});

/** Multipart upload: field "file" (original, required) + optional "processed" (user-cropped/enhanced copy). */
export const POST = route(async (req: Request) => {
  const ctx = await requireContext("expense:write:own");
  await rateLimit(`upload:${ctx.userId}`, 120, 60);
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "Aucun fichier" }, { status: 400 });
  const processed = form.get("processed");
  const meta = Meta.parse({
    source: form.get("source") ?? undefined,
    clientCaptureId: form.get("clientCaptureId") || null,
    latitude: form.get("latitude") || null,
    longitude: form.get("longitude") || null,
    expenseId: form.get("expenseId") || null,
  });
  const res = await ingestDocument({
    orgId: ctx.orgId,
    userId: ctx.userId,
    buffer: Buffer.from(await file.arrayBuffer()),
    processedBuffer: processed instanceof File ? Buffer.from(await processed.arrayBuffer()) : null,
    filename: file.name || "capture.jpg",
    source: meta.source,
    clientCaptureId: meta.clientCaptureId,
    latitude: meta.latitude,
    longitude: meta.longitude,
    expenseId: meta.expenseId,
  });
  if (!res.deduplicated) await audit({ orgId: ctx.orgId, userId: ctx.userId, action: "document.uploaded", entityType: "Document", entityId: res.document.id, metadata: { source: meta.source, size: res.document.sizeBytes } });
  return NextResponse.json({
    id: res.document.id,
    status: res.document.status,
    deduplicated: res.deduplicated,
    exactDuplicateOf: "exactDuplicateOf" in res ? res.exactDuplicateOf : null,
    warning: res.document.errorMessage,
  }, { status: res.deduplicated ? 200 : 201 });
});
