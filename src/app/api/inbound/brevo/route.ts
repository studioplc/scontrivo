import { NextResponse, type NextRequest } from "next/server";
import { createHash, timingSafeEqual } from "node:crypto";
import { toInboundJob, type BrevoItem } from "@/server/inbound/brevo";
import { inboundEnabled } from "@/server/inbound/address";
import { enqueueInboundEmail } from "@/server/jobs/queues";

export const dynamic = "force-dynamic";

const digest = (s: string) => createHash("sha256").update(s).digest();

/** The secret travels in the webhook URL (?key=) or as "Authorization: Bearer …"; compared in constant time. */
function authorized(req: NextRequest) {
  const secret = process.env.INBOUND_WEBHOOK_SECRET;
  if (!secret) return false;
  const given = req.nextUrl.searchParams.get("key") ?? req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  return timingSafeEqual(digest(given), digest(secret));
}

/** Brevo inbound parsing webhook: queue each forwarded e-mail for the worker and answer at once. */
export async function POST(req: NextRequest) {
  if (!inboundEnabled()) return NextResponse.json({ error: "Inbound e-mail is not configured" }, { status: 404 });
  if (!authorized(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const raw = await req.text();
  if (raw.length > 5 * 1024 * 1024) return NextResponse.json({ error: "Payload too large" }, { status: 413 });
  let body: { items?: BrevoItem[] };
  try {
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  let queued = 0;
  for (const item of (body.items ?? []).slice(0, 50)) {
    const job = toInboundJob(item);
    if (!job) continue; // not for one of our addresses: accepted and dropped
    await enqueueInboundEmail(job);
    queued++;
  }
  return NextResponse.json({ ok: true, queued });
}
