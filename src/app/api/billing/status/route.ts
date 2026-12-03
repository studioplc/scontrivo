import { NextResponse } from "next/server";
import { requireContext } from "@/server/tenancy";
import { route } from "@/server/api";
import { db } from "@/server/db";
import { effectivePlan } from "@/server/billing/rules";

export const dynamic = "force-dynamic";

/**
 * GET /api/billing/status?session_id=cs_… — polled by the checkout success page. Reports whether the
 * webhook has activated the plan for this checkout session; the redirect itself is never trusted.
 */
export const GET = route(async (req: Request) => {
  const ctx = await requireContext();
  const sessionId = new URL(req.url).searchParams.get("session_id");
  const sub = await db.billingSubscription.findUnique({ where: { organizationId: ctx.orgId } });
  const { plan, paid } = effectivePlan(sub);
  const activated = !!sub && paid && (!sessionId || sub.lastCheckoutSessionId === sessionId);
  return NextResponse.json({ activated, planId: plan.id, status: sub?.status ?? null }, { headers: { "cache-control": "no-store" } });
});
