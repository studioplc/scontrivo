import { NextResponse } from "next/server";
import { z } from "zod";
import { requireContext } from "@/server/tenancy";
import { route, rateLimit } from "@/server/api";
import { runAssistant, AssistantError } from "@/server/assistant/agent";
import { reserveUsage, commitUsage, releaseUsage, quotaMessage } from "@/server/billing/entitlements";

export const maxDuration = 120;

const Body = z.object({ conversationId: z.string().uuid(), message: z.string().trim().min(1).max(2000) });

export const POST = route(async (req: Request) => {
  const ctx = await requireContext();
  await rateLimit(`assistant:${ctx.userId}`, 20, 60);
  const body = Body.parse(await req.json());
  // Assistant quota (separate from scans): reserved before the model call, released if it fails.
  const usageKey = `assistant:${crypto.randomUUID()}`;
  const r = await reserveUsage({ orgId: ctx.orgId, kind: "assistant", quantity: 1, idempotencyKey: usageKey });
  if (!r.ok) return NextResponse.json({ error: quotaMessage("assistant", r), code: r.reason === "not_included" ? "plan" : "quota" }, { status: 402 });
  try {
    const reply = await runAssistant(ctx, body.conversationId, body.message);
    await commitUsage(usageKey);
    return NextResponse.json(reply);
  } catch (e) {
    await releaseUsage(usageKey).catch(() => undefined);
    if (e instanceof AssistantError) {
      const status = e.code === "no_key" || e.code === "disabled" ? 412 : e.code === "budget" ? 402 : e.code === "refusal" ? 422 : 502;
      return NextResponse.json({ error: e.message, code: e.code }, { status });
    }
    throw e;
  }
});
