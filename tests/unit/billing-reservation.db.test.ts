import { PLANS } from "@/lib/plans";
/**
 * Concurrency proof for the atomic quota reservation — runs against the dev PostgreSQL (DATABASE_URL in .env).
 * Skipped automatically when the database is unreachable. Creates and deletes a throw-away organisation.
 */
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const hasDb = !!process.env.DATABASE_URL;
let ok = false;
let orgId = "";
let granted: string[] = []; // idempotency keys that obtained a reservation in the concurrency test
type Mod = typeof import("@/server/billing/entitlements");
let ent: Mod;
let db: typeof import("@/server/db").db;

beforeAll(async () => {
  if (!hasDb) return;
  try {
    db = (await import("@/server/db")).db;
    ent = await import("@/server/billing/entitlements");
    await db.$queryRaw`SELECT 1`;
    const org = await db.organization.create({ data: { name: "billing-test", slug: `billing-test-${randomUUID().slice(0, 8)}` } });
    orgId = org.id;
    ok = true;
  } catch (e) {
    console.warn("[billing test] database unavailable, skipping:", (e as Error).message);
  }
}, 20_000);

afterAll(async () => {
  if (ok) await db.organization.delete({ where: { id: orgId } });
  if (db) await db.$disconnect();
});

const Q = PLANS.free.scansPerMonth;

describe.skipIf(!hasDb)("atomic scan reservation (Free plan quota)", () => {
  it("never grants more than the quota under concurrency", async (t) => {
    if (!ok) return t.skip();
    process.env.BILLING_ENFORCED = "true";
    const results = await Promise.all(Array.from({ length: Q + 20 }, (_, i) => ent.reserveUsage({ orgId, kind: "scan", quantity: 1, idempotencyKey: `test:${orgId}:${i}` })));
    expect(results.filter((r) => r.ok)).toHaveLength(Q);
    granted = results.map((r, i) => (r.ok ? `test:${orgId}:${i}` : null)).filter((k): k is string => !!k);
    expect(results.filter((r) => !r.ok && r.reason === "quota")).toHaveLength(20);
    const counter = await db.usageCounter.findFirstOrThrow({ where: { organizationId: orgId, kind: "scan" } });
    expect(counter.used).toBe(Q);
    expect(await db.usageEvent.count({ where: { organizationId: orgId, status: "reserved" } })).toBe(Q);
    expect(counter.alert80At).not.toBeNull();
    expect(counter.alert100At).not.toBeNull();
  }, 60_000);

  it("release gives credits back; a retry of the same job re-reserves once; commit is final", async (t) => {
    if (!ok) return t.skip();
    await ent.releaseUsage(granted[0]);
    await ent.releaseUsage(granted[0]); // idempotent
    let c = await db.usageCounter.findFirstOrThrow({ where: { organizationId: orgId, kind: "scan" } });
    expect(c.used).toBe(Q - 1);
    // Same idempotency key reserved concurrently (e.g. BullMQ retry racing a stalled attempt): charged once.
    const again = await Promise.all(Array.from({ length: 5 }, () => ent.reserveUsage({ orgId, kind: "scan", quantity: 1, idempotencyKey: granted[0] })));
    expect(again.every((r) => r.ok)).toBe(true);
    c = await db.usageCounter.findFirstOrThrow({ where: { organizationId: orgId, kind: "scan" } });
    expect(c.used).toBe(Q);
    await ent.commitUsage(granted[0]);
    await ent.releaseUsage(granted[0]); // committed → release is a no-op
    c = await db.usageCounter.findFirstOrThrow({ where: { organizationId: orgId, kind: "scan" } });
    expect(c.used).toBe(Q);
  }, 60_000);

  it("multi-page documents need all their credits; own API key bypasses but is logged", async (t) => {
    if (!ok) return t.skip();
    await ent.releaseUsage(granted[1]);
    await ent.releaseUsage(granted[2]);
    const big = await ent.reserveUsage({ orgId, kind: "scan", quantity: 3, idempotencyKey: `test:${orgId}:big` });
    expect(big.ok).toBe(false);
    const two = await ent.reserveUsage({ orgId, kind: "scan", quantity: 2, idempotencyKey: `test:${orgId}:two` });
    expect(two.ok).toBe(true);
    const own = await ent.reserveUsage({ orgId, kind: "scan", quantity: 4, idempotencyKey: `test:${orgId}:own`, bypass: true });
    expect(own.ok && !own.enforced).toBe(true);
    expect(await db.usageEvent.count({ where: { idempotencyKey: `test:${orgId}:own`, enforced: false } })).toBe(1);
  }, 60_000);

  it("assistant is not included in Free", async (t) => {
    if (!ok) return t.skip();
    const r = await ent.reserveUsage({ orgId, kind: "assistant", quantity: 1, idempotencyKey: `test:${orgId}:a` });
    expect(r).toMatchObject({ ok: false, reason: "not_included" });
  });
});
