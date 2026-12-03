import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { db } from "@/server/db";
import { stripe } from "@/server/billing/stripe";
import { handleStripeEvent } from "@/server/billing/sync";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/billing/webhook — Stripe events. Public route (see src/proxy.ts) authenticated by the
 * Stripe-Signature header over the RAW body. Plan rights are only ever activated here (or by the
 * operator grant script), never by the checkout success page.
 */
export async function POST(req: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  const signature = req.headers.get("stripe-signature");
  const raw = await req.text();
  if (!secret || !process.env.STRIPE_SECRET_KEY) return NextResponse.json({ error: "Webhook de paiement non configuré" }, { status: 400 });
  if (!signature) return NextResponse.json({ error: "Signature manquante" }, { status: 400 });

  let event: Stripe.Event;
  try {
    event = stripe().webhooks.constructEvent(raw, signature, secret);
  } catch {
    return NextResponse.json({ error: "Signature invalide" }, { status: 400 });
  }

  // Dedupe: store the event id first. Already processed → acknowledge without reprocessing.
  const stored = await db.billingWebhookEvent.upsert({
    where: { id: event.id },
    create: { id: event.id, type: event.type, createdAt: new Date(event.created * 1000), attempts: 1 },
    update: { attempts: { increment: 1 } },
  });
  if (stored.processedAt) return NextResponse.json({ received: true, duplicate: true });

  try {
    await handleStripeEvent(event);
    await db.billingWebhookEvent.update({ where: { id: event.id }, data: { processedAt: new Date(), error: null } });
    return NextResponse.json({ received: true });
  } catch (e) {
    const msg = (e as Error).message.slice(0, 500);
    console.error(`[billing] webhook ${event.type} ${event.id} failed: ${msg}`);
    await db.billingWebhookEvent.update({ where: { id: event.id }, data: { error: msg } }).catch(() => undefined);
    // 500 → Stripe retries with backoff; processing is idempotent (state is re-fetched from Stripe).
    return NextResponse.json({ error: "Traitement de l’événement impossible" }, { status: 500 });
  }
}
