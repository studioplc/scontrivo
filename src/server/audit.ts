import "server-only";
import { headers } from "next/headers";
import { db } from "./db";
import type { Prisma } from "@/generated/prisma/client";

const SENSITIVE = /(key|token|secret|password|authorization)/i;

function redact(v: unknown): unknown {
  if (!v || typeof v !== "object") return v;
  if (Array.isArray(v)) return v.map(redact);
  return Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([k, x]) => [k, SENSITIVE.test(k) ? "[REDACTED]" : redact(x)]));
}

export async function audit(input: {
  orgId?: string | null;
  userId?: string | null;
  action: string;
  entityType?: string;
  entityId?: string;
  metadata?: Record<string, unknown>;
}) {
  let ip: string | undefined, ua: string | undefined;
  try {
    const h = await headers();
    ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? undefined;
    ua = h.get("user-agent") ?? undefined;
  } catch {
    /* called outside a request (worker) */
  }
  await db.auditLog.create({
    data: {
      organizationId: input.orgId ?? null,
      userId: input.userId ?? null,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId,
      metadata: (redact(input.metadata) ?? undefined) as Prisma.InputJsonValue | undefined,
      ipAddress: ip,
      userAgent: ua,
    },
  });
}
