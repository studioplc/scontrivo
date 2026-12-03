/**
 * Document/expense deletion with its consequences — runs against the dev PostgreSQL (DATABASE_URL in .env).
 * Skipped when the database is unreachable. Uses a throw-away organisation and a temporary storage directory.
 */
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const hasDb = !!process.env.DATABASE_URL;
let ok = false;
let dir = "";
let orgId = "", userId = "";
let db: typeof import("@/server/db").db;
let del: typeof import("@/server/documents/delete");
let store: ReturnType<typeof import("@/server/storage").storage>;
type Ctx = import("@/server/tenancy").Ctx;
let ctx: Ctx;
let n = 0;

beforeAll(async () => {
  if (!hasDb) return;
  try {
    dir = await mkdtemp(path.join(os.tmpdir(), "del-test-"));
    process.env.STORAGE_DRIVER = "local";
    process.env.STORAGE_LOCAL_DIR = dir;
    db = (await import("@/server/db")).db;
    del = await import("@/server/documents/delete");
    store = (await import("@/server/storage")).storage();
    await db.$queryRaw`SELECT 1`;
    const tag = randomUUID().slice(0, 8);
    const org = await db.organization.create({ data: { name: "delete-test", slug: `delete-test-${tag}` } });
    const user = await db.user.create({ data: { name: "Test", email: `delete-test-${tag}@example.test` } });
    orgId = org.id; userId = user.id;
    ctx = { userId, user: { id: userId, name: "Test", email: user.email, image: null }, orgId, org: { id: orgId, name: org.name, baseCurrency: "EUR", timezone: "Europe/Paris", slug: org.slug, logoUrl: null }, role: "OWNER" as Ctx["role"], can: () => true };
    ok = true;
  } catch (e) {
    console.warn("[delete test] database unavailable, skipping:", (e as Error).message);
  }
}, 20_000);

afterAll(async () => {
  if (ok) {
    await db.expenseReport.deleteMany({ where: { organizationId: orgId } });
    await db.organization.delete({ where: { id: orgId } });
    await db.user.delete({ where: { id: userId } });
  }
  if (db) await db.$disconnect();
  if (dir) await rm(dir, { recursive: true, force: true });
});

const exists = (k: string) => stat(path.join(dir, k)).then(() => true, () => false);

async function expense(amount: string, status: "NEEDS_REVIEW" | "VALIDATED" = "NEEDS_REVIEW") {
  n++;
  const e = await db.expense.create({ data: { organizationId: orgId, ownerId: userId, number: n, status, transactionDate: new Date("2026-11-20"), currency: "EUR", total: amount, baseCurrency: "EUR", baseAmount: amount } });
  const sha = randomUUID().replace(/-/g, "").padEnd(64, "0");
  const keys = { storageKey: `${orgId}/originals/${randomUUID()}.jpg`, optimizedKey: `${orgId}/derived/${randomUUID()}.jpg`, thumbnailKey: `${orgId}/thumbs/${randomUUID()}.webp` };
  for (const k of Object.values(keys)) await store.put(k, Buffer.from("x"), "image/jpeg");
  const d = await db.document.create({ data: { organizationId: orgId, uploadedById: userId, expenseId: e.id, isPrimary: true, source: "UPLOAD", originalFilename: "r.jpg", mimeType: "image/jpeg", sizeBytes: 1000, sha256: sha, ...keys } });
  await db.extractionCache.create({ data: { sha256: sha, promptVersion: "t", model: "t", rawJson: {} } });
  return { e, d, keys, sha };
}

async function report(status: "DRAFT" | "SUBMITTED", expenseIds: string[]) {
  n++;
  const r = await db.expenseReport.create({ data: { organizationId: orgId, ownerId: userId, number: n, title: `Note ${status}`, currency: "EUR", status, items: { create: expenseIds.map((expenseId) => ({ expenseId })) } } });
  return r;
}

describe.skipIf(!hasDb)("deleteWithConsequences", () => {
  it("deletes files, cache, soft-deletes the expense and recomputes a draft report", async (t) => {
    if (!ok) return t.skip();
    const a = await expense("40.00"), b = await expense("60.00");
    const r = await report("DRAFT", [a.e.id, b.e.id]);
    await db.expenseReport.update({ where: { id: r.id }, data: { total: "100.0000" } });

    const preview = await del.previewDeletion(ctx, { documentIds: [a.d.id] });
    expect(preview).toMatchObject({ documents: 1, files: 3, bytes: 1000, expenses: 1, validated: 0, blocked: [] });
    expect(preview.reports).toHaveLength(1);

    await del.deleteWithConsequences(ctx, { documentIds: [a.d.id] });
    expect(await db.document.count({ where: { id: a.d.id } })).toBe(0);
    for (const k of Object.values(a.keys)) expect(await exists(k)).toBe(false);
    for (const k of Object.values(b.keys)) expect(await exists(k)).toBe(true);
    expect(await db.extractionCache.count({ where: { sha256: a.sha } })).toBe(0);
    expect((await db.expense.findUniqueOrThrow({ where: { id: a.e.id } })).deletedAt).not.toBeNull();
    const after = await db.expenseReport.findUniqueOrThrow({ where: { id: r.id } });
    expect(after.total.toString()).toBe("60");
    expect(await db.expenseReportItem.count({ where: { reportId: r.id } })).toBe(1);
  });

  it("refuses when the expense is in a submitted report, and requires confirmation for validated ones", async (t) => {
    if (!ok) return t.skip();
    const c = await expense("10.00");
    await report("SUBMITTED", [c.e.id]);
    await expect(del.deleteWithConsequences(ctx, { expenseIds: [c.e.id] })).rejects.toThrow(/soumise/);
    expect(await exists(c.keys.storageKey)).toBe(true);

    const v = await expense("20.00", "VALIDATED");
    await expect(del.deleteWithConsequences(ctx, { expenseIds: [v.e.id] })).rejects.toThrow(/validées/);
    await del.deleteWithConsequences(ctx, { expenseIds: [v.e.id] }, { confirmValidated: true });
    expect(await db.document.count({ where: { expenseId: v.e.id } })).toBe(0);
    expect(await exists(v.keys.storageKey)).toBe(false);
  });

  it("keeps the expense when only a secondary page is deleted, and closes open duplicates", async (t) => {
    if (!ok) return t.skip();
    const p = await expense("30.00");
    const pageKey = `${orgId}/originals/${randomUUID()}.jpg`;
    await store.put(pageKey, Buffer.from("x"), "image/jpeg");
    const page = await db.document.create({ data: { organizationId: orgId, expenseId: p.e.id, isPrimary: false, source: "UPLOAD", originalFilename: "p2.jpg", mimeType: "image/jpeg", sizeBytes: 10, sha256: "f".repeat(64), storageKey: pageKey } });
    await del.deleteWithConsequences(ctx, { documentIds: [page.id] });
    expect((await db.expense.findUniqueOrThrow({ where: { id: p.e.id } })).deletedAt).toBeNull();
    expect(await db.document.count({ where: { id: p.d.id } })).toBe(1);
    expect(await exists(pageKey)).toBe(false);

    const x = await expense("5.00"), y = await expense("5.00");
    await db.expense.update({ where: { id: y.e.id }, data: { status: "DUPLICATE_SUSPECTED" } });
    const c = await db.duplicateCandidate.create({ data: { organizationId: orgId, expenseAId: x.e.id, expenseBId: y.e.id, kind: "EXACT", score: "1", reasons: [] } });
    await del.deleteWithConsequences(ctx, { expenseIds: [x.e.id] });
    expect((await db.duplicateCandidate.findUniqueOrThrow({ where: { id: c.id } })).resolution).toBe("CONFIRMED_DUPLICATE");
    expect((await db.expense.findUniqueOrThrow({ where: { id: y.e.id } })).status).toBe("NEEDS_REVIEW");
  });
});
