import "server-only";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { auth } from "./auth";
import { db } from "./db";
import { HttpError } from "./tenancy";
import { dec } from "@/lib/money";
import { isSuperAdminEmail } from "./admin-emails";

export { isSuperAdminEmail };

/** Server actions: super administrators only. */
export async function requireSuperAdminAction() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session || !isSuperAdminEmail(session.user.email)) throw new HttpError(403, "Réservé au super administrateur");
  return session.user;
}

/** Pages: unknown to anyone else (404). */
export async function requireSuperAdmin() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/login?next=/admin");
  if (!isSuperAdminEmail(session.user.email)) notFound();
  return session.user;
}

const monthStart = () => { const d = new Date(); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)); };
const num = (v: unknown) => Number(v ?? 0);

export async function adminOverview() {
  const since30 = new Date(Date.now() - 30 * 86400_000);
  const ms = monthStart();
  const [users, users30, orgs, docs, docsMonth, storage, expenses, ai, aiMonth, byMonth, byModel, byPurpose, plans] = await Promise.all([
    db.user.count(),
    db.user.count({ where: { createdAt: { gte: since30 } } }),
    db.organization.count(),
    db.document.count(),
    db.document.count({ where: { createdAt: { gte: ms } } }),
    db.document.aggregate({ _sum: { sizeBytes: true } }),
    db.expense.count({ where: { deletedAt: null } }),
    db.aIUsageLog.aggregate({ _sum: { costUsd: true, inputTokens: true, outputTokens: true }, _count: true }),
    db.aIUsageLog.aggregate({ where: { createdAt: { gte: ms } }, _sum: { costUsd: true }, _count: true }),
    db.$queryRaw<{ m: Date; cost: string; calls: bigint }[]>`
      SELECT date_trunc('month', "createdAt") AS m, COALESCE(SUM("costUsd"),0)::text AS cost, COUNT(*) AS calls
      FROM "AIUsageLog" WHERE "createdAt" >= ${new Date(Date.UTC(ms.getUTCFullYear(), ms.getUTCMonth() - 11, 1))}
      GROUP BY 1 ORDER BY 1`,
    db.aIUsageLog.groupBy({ by: ["model"], _sum: { costUsd: true }, _count: true }),
    db.aIUsageLog.groupBy({ by: ["purpose"], _sum: { costUsd: true }, _count: true }),
    db.billingSubscription.groupBy({ by: ["planId"], _count: true }),
  ]);
  const months = Array.from({ length: 12 }, (_, i) => {
    const d = new Date(Date.UTC(ms.getUTCFullYear(), ms.getUTCMonth() - 11 + i, 1));
    const row = byMonth.find((r) => new Date(r.m).getTime() === d.getTime());
    return { month: d.toISOString().slice(0, 7), cost: row ? Number(row.cost) : 0, calls: row ? Number(row.calls) : 0 };
  });
  return {
    users, users30, orgs, docs, docsMonth,
    storageBytes: num(storage._sum.sizeBytes),
    expenses,
    aiCost: num(ai._sum.costUsd), aiCalls: ai._count, aiTokens: num(ai._sum.inputTokens) + num(ai._sum.outputTokens),
    aiCostMonth: num(aiMonth._sum.costUsd), aiCallsMonth: aiMonth._count,
    months,
    byModel: byModel.map((r) => ({ model: r.model, cost: num(r._sum.costUsd), calls: r._count })).sort((a, b) => b.cost - a.cost),
    byPurpose: byPurpose.map((r) => ({ purpose: r.purpose, cost: num(r._sum.costUsd), calls: r._count })).sort((a, b) => b.cost - a.cost),
    plans: plans.map((p) => ({ planId: p.planId, count: p._count })),
  };
}

export async function adminUsers() {
  const users = await db.user.findMany({
    orderBy: { createdAt: "desc" },
    take: 500,
    select: {
      id: true, name: true, email: true, createdAt: true, twoFactorEnabled: true,
      memberships: { select: { role: true, isActive: true, organization: { select: { id: true, name: true } } } },
      sessions: { select: { updatedAt: true }, orderBy: { updatedAt: "desc" }, take: 1 },
    },
  });
  const ids = users.map((u) => u.id);
  const [docs, expenses] = await Promise.all([
    db.document.groupBy({ by: ["uploadedById"], where: { uploadedById: { in: ids } }, _count: true, _sum: { sizeBytes: true } }),
    db.expense.groupBy({ by: ["ownerId"], where: { ownerId: { in: ids }, deletedAt: null }, _count: true }),
  ]);
  // AI cost of extractions, attributed to whoever uploaded the document.
  const aiRows = await db.$queryRaw<{ uid: string; cost: string; calls: bigint }[]>`
    SELECT d."uploadedById" AS uid, COALESCE(SUM(l."costUsd"),0)::text AS cost, COUNT(*) AS calls
    FROM "AIUsageLog" l JOIN "Document" d ON d.id = l."documentId"
    WHERE d."uploadedById" IS NOT NULL GROUP BY 1`;
  return users.map((u) => {
    const d = docs.find((x) => x.uploadedById === u.id);
    const ai = aiRows.find((x) => x.uid === u.id);
    return {
      id: u.id, name: u.name, email: u.email, createdAt: u.createdAt, twoFactor: !!u.twoFactorEnabled,
      superAdmin: isSuperAdminEmail(u.email),
      lastSeen: u.sessions[0]?.updatedAt ?? null,
      orgs: u.memberships.map((m) => ({ id: m.organization.id, name: m.organization.name, role: m.role, active: m.isActive })),
      documents: d?._count ?? 0,
      storageBytes: num(d?._sum.sizeBytes),
      expenses: expenses.find((x) => x.ownerId === u.id)?._count ?? 0,
      aiCost: ai ? Number(ai.cost) : 0,
    };
  });
}

export async function adminOrganizations() {
  const ms = monthStart();
  const orgs = await db.organization.findMany({
    orderBy: { createdAt: "desc" },
    take: 500,
    select: {
      id: true, name: true, createdAt: true, baseCurrency: true,
      _count: { select: { members: true } },
    },
  });
  const ids = orgs.map((o) => o.id);
  const [docs, expenses, ai, aiMonth, subs] = await Promise.all([
    db.document.groupBy({ by: ["organizationId"], where: { organizationId: { in: ids } }, _count: true, _sum: { sizeBytes: true } }),
    db.expense.groupBy({ by: ["organizationId"], where: { organizationId: { in: ids }, deletedAt: null }, _count: true }),
    db.aIUsageLog.groupBy({ by: ["organizationId"], where: { organizationId: { in: ids } }, _sum: { costUsd: true }, _count: true }),
    db.aIUsageLog.groupBy({ by: ["organizationId"], where: { organizationId: { in: ids }, createdAt: { gte: ms } }, _sum: { costUsd: true } }),
    db.billingSubscription.findMany({ where: { organizationId: { in: ids } }, select: { organizationId: true, planId: true, status: true } }),
  ]);
  return orgs.map((o) => {
    const d = docs.find((x) => x.organizationId === o.id);
    const a = ai.find((x) => x.organizationId === o.id);
    const s = subs.find((x) => x.organizationId === o.id);
    return {
      id: o.id, name: o.name, createdAt: o.createdAt, members: o._count.members,
      plan: s ? `${s.planId}${s.status !== "active" ? ` (${s.status})` : ""}` : "free",
      documents: d?._count ?? 0, storageBytes: num(d?._sum.sizeBytes),
      expenses: expenses.find((x) => x.organizationId === o.id)?._count ?? 0,
      aiCost: num(a?._sum.costUsd), aiCalls: a?._count ?? 0,
      aiCostMonth: num(aiMonth.find((x) => x.organizationId === o.id)?._sum.costUsd),
    };
  });
}

/** /admin/storage: per-organisation storage policy and disk use, plus every backup run. */
export async function adminStorage() {
  const [orgs, docs, backups] = await Promise.all([
    db.organization.findMany({ orderBy: { createdAt: "desc" }, take: 500, select: { id: true, name: true, settings: { select: { retentionYears: true, maxUploadMb: true } } } }),
    db.document.groupBy({ by: ["organizationId"], _count: true, _sum: { sizeBytes: true } }),
    db.backupRecord.findMany({ orderBy: { startedAt: "desc" }, take: 30 }),
  ]);
  return {
    orgs: orgs.map((o) => {
      const d = docs.find((x) => x.organizationId === o.id);
      return { id: o.id, name: o.name, retentionYears: o.settings?.retentionYears ?? 7, maxUploadMb: o.settings?.maxUploadMb ?? 25, documents: d?._count ?? 0, storageBytes: num(d?._sum.sizeBytes) };
    }),
    backups: backups.map((b) => ({ id: b.id, kind: b.kind, status: b.status, error: b.error, startedAt: b.startedAt, finishedAt: b.finishedAt, sizeBytes: b.sizeBytes ? Number(b.sizeBytes) : null, sha256: b.sha256 })),
  };
}

/** Platform-wide AI usage for /admin/ai: this month vs budget, 6-month history, recent calls and jobs. */
export async function adminAiUsage() {
  const now = new Date();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const sixStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5, 1));
  const [month, logs, jobs, docsAnalysed, monthly, failed] = await Promise.all([
    db.aIUsageLog.aggregate({ where: { createdAt: { gte: monthStart } }, _sum: { inputTokens: true, outputTokens: true, cacheReadTokens: true, costUsd: true }, _count: true }),
    db.aIUsageLog.findMany({ orderBy: { createdAt: "desc" }, take: 30, include: { organization: { select: { name: true } } } }),
    db.aIProcessingJob.findMany({ orderBy: { createdAt: "desc" }, take: 15, include: { organization: { select: { name: true } } } }),
    db.documentExtraction.count({ where: { createdAt: { gte: monthStart } } }),
    db.$queryRaw<{ m: Date; cost: string; calls: bigint }[]>`
      SELECT date_trunc('month', "createdAt") AS m, COALESCE(SUM("costUsd"),0)::text AS cost, COUNT(*) AS calls
      FROM "AIUsageLog" WHERE "createdAt" >= ${sixStart}
      GROUP BY 1 ORDER BY 1`,
    db.aIUsageLog.count({ where: { createdAt: { gte: monthStart }, success: false } }),
  ]);
  const byMonth = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5 + i, 1));
    const row = monthly.find((r) => new Date(r.m).getTime() === d.getTime());
    return { month: d.toISOString().slice(0, 7), cost: row ? Number(row.cost) : 0, calls: row ? Number(row.calls) : 0 };
  });
  const daysInMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0)).getUTCDate();
  const spent = dec(month._sum.costUsd?.toString() ?? 0);
  return {
    calls: month._count,
    failed,
    inputTokens: month._sum.inputTokens ?? 0,
    outputTokens: month._sum.outputTokens ?? 0,
    cacheReadTokens: month._sum.cacheReadTokens ?? 0,
    costUsd: spent.toNumber(),
    projectedUsd: spent.div(Math.max(now.getUTCDate(), 1)).mul(daysInMonth).toNumber(),
    docsAnalysed,
    byMonth,
    logs: logs.map((l) => ({ id: l.id, createdAt: l.createdAt.toISOString(), org: l.organization.name, model: l.model, purpose: l.purpose, inputTokens: l.inputTokens, outputTokens: l.outputTokens, costUsd: Number(l.costUsd), success: l.success, error: l.error })),
    jobs: jobs.map((j) => ({ id: j.id, createdAt: j.createdAt.toISOString(), org: j.organization.name, status: j.status, attempts: j.attempts, error: j.error })),
  };
}
