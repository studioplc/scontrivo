/** Webhook route: signature verification + dedupe by event id (dev PostgreSQL; skipped when unreachable). */
import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import Stripe from "stripe";

process.env.STRIPE_SECRET_KEY = "sk_test_dummy_for_unit_tests";
process.env.STRIPE_WEBHOOK_SECRET = "whsec_unit_test_secret";
const eventId = `evt_test_${Date.now()}`;
let ok = false;
let POST: (req: Request) => Promise<Response>;
let db: typeof import("@/server/db").db;

beforeAll(async () => {
  if (!process.env.DATABASE_URL) return;
  try {
    db = (await import("@/server/db")).db;
    await db.$queryRaw`SELECT 1`;
    POST = (await import("@/app/api/billing/webhook/route")).POST;
    ok = true;
  } catch (e) {
    console.warn("[webhook test] skipped:", (e as Error).message);
  }
}, 20_000);
afterAll(async () => {
  if (ok) await db.billingWebhookEvent.deleteMany({ where: { id: eventId } });
  if (db) await db.$disconnect();
});

const payload = JSON.stringify({ id: eventId, object: "event", type: "customer.created", created: Math.floor(Date.now() / 1000), data: { object: { id: "cus_test", object: "customer" } } });
const req = (sig: string | null, body = payload) => new Request("http://localhost/api/billing/webhook", { method: "POST", body, headers: sig ? { "stripe-signature": sig } : {} });

describe("POST /api/billing/webhook", () => {
  it("rejects missing or invalid signatures with 400", async (t) => {
    if (!ok) return t.skip();
    expect((await POST(req(null))).status).toBe(400);
    expect((await POST(req("t=1,v1=deadbeef"))).status).toBe(400);
    const sig = Stripe.webhooks.generateTestHeaderString({ payload, secret: "whsec_wrong" });
    expect((await POST(req(sig))).status).toBe(400);
  });
  it("accepts a signed event once and acknowledges duplicates without reprocessing", async (t) => {
    if (!ok) return t.skip();
    const sig = Stripe.webhooks.generateTestHeaderString({ payload, secret: process.env.STRIPE_WEBHOOK_SECRET! });
    const first = await POST(req(sig));
    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({ received: true });
    const again = await POST(req(sig));
    expect(await again.json()).toEqual({ received: true, duplicate: true });
    const row = await db.billingWebhookEvent.findUniqueOrThrow({ where: { id: eventId } });
    expect(row.processedAt).not.toBeNull();
    expect(row.attempts).toBe(2);
  });
});
