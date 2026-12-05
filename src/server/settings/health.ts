import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { db } from "@/server/db";
import { queue, QUEUE } from "@/server/jobs/queues";
import { redis } from "@/server/jobs/connection";

const when = (d: Date) => new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(d);

type Check = { status: "ok" | "degraded" | "down" | "unknown"; detail: string; latencyMs?: number };

async function timed<T>(fn: () => Promise<T>, timeoutMs = 3000): Promise<{ value?: T; ms: number; error?: string }> {
  const t0 = performance.now();
  try {
    const value = await Promise.race([fn(), new Promise<never>((_, rej) => setTimeout(() => rej(new Error("timeout")), timeoutMs))]);
    return { value, ms: Math.round(performance.now() - t0) };
  } catch (e) {
    return { ms: Math.round(performance.now() - t0), error: (e as Error).message };
  }
}

/** Platform-wide health (super administrator). `orgId` narrows the AI status and recent errors to one organisation. */
export async function systemHealth(orgId?: string) {
  const pkg = JSON.parse(await readFile(path.join(process.cwd(), "package.json"), "utf8").catch(() => "{}")) as { version?: string };
  const mem = process.memoryUsage();

  const dbr = await timed(() => db.$queryRaw`SELECT 1`);
  const database: Check = dbr.error ? { status: "down", detail: dbr.error } : { status: dbr.ms > 200 ? "degraded" : "ok", detail: "PostgreSQL accessible", latencyMs: dbr.ms };

  const rr = await timed(() => redis().ping());
  const redisCheck: Check = rr.error ? { status: "down", detail: rr.error } : { status: "ok", detail: `PING → ${rr.value}`, latencyMs: rr.ms };

  const queues: { name: string; counts: Record<string, number> | null; error?: string }[] = [];
  for (const name of Object.values(QUEUE)) {
    const r = await timed(() => queue(name).getJobCounts("waiting", "active", "delayed", "failed", "completed"));
    queues.push({ name, counts: r.value ?? null, error: r.error });
  }
  const workers = await timed(() => queue(QUEUE.extract).getWorkers());
  const workerCheck: Check = workers.error ? { status: "unknown", detail: workers.error } : (workers.value?.length ?? 0) > 0 ? { status: "ok", detail: `${workers.value!.length} connexion${workers.value!.length > 1 ? "s" : ""} de worker` } : { status: "down", detail: "Aucun worker connecté — démarrez le service worker" };

  const [lastOk, lastFail] = await Promise.all([
    db.aIUsageLog.findFirst({ where: { ...(orgId ? { organizationId: orgId } : {}), success: true }, orderBy: { createdAt: "desc" } }),
    db.aIUsageLog.findFirst({ where: { ...(orgId ? { organizationId: orgId } : {}), success: false }, orderBy: { createdAt: "desc" } }),
  ]);
  const ai: Check = !lastOk && !lastFail
    ? { status: "unknown", detail: "Aucun appel API pour l’instant" }
    : lastFail && (!lastOk || lastFail.createdAt > lastOk.createdAt)
      ? { status: "degraded", detail: `Le dernier appel a échoué\u00a0: ${lastFail.error ?? "erreur"}` }
      : { status: "ok", detail: `Dernier appel réussi le ${when(lastOk!.createdAt)}` };

  const fxr = await timed(async () => {
    const r = await fetch("https://api.frankfurter.app/latest?from=USD&to=HKD", { signal: AbortSignal.timeout(3000) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.json() as Promise<{ date: string }>;
  });
  const fx: Check = fxr.error ? { status: "degraded", detail: `Injoignable (${fxr.error}) — les taux en cache restent utilisés` } : { status: "ok", detail: `Dernier fixing\u00a0: ${fxr.value?.date ? new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${fxr.value.date}T00:00:00Z`)) : "—"}`, latencyMs: fxr.ms };

  const [aiErrors, syncErrors, lastBackup] = await Promise.all([
    db.aIProcessingJob.findMany({ where: { ...(orgId ? { organizationId: orgId } : {}), status: "failed" }, orderBy: { createdAt: "desc" }, take: 8, select: { id: true, error: true, createdAt: true, documentId: true, organization: { select: { name: true } } } }),
    db.synchronizationJob.findMany({ where: { ...(orgId ? { organizationId: orgId } : {}), status: "failed" }, orderBy: { createdAt: "desc" }, take: 8, select: { id: true, kind: true, error: true, createdAt: true, organization: { select: { name: true } } } }),
    db.backupRecord.findFirst({ orderBy: { startedAt: "desc" } }),
  ]);

  return {
    version: pkg.version ?? "inconnue",
    node: process.version,
    uptimeSec: Math.round(process.uptime()),
    memory: { rssMb: Math.round(mem.rss / 1048576), heapMb: Math.round(mem.heapUsed / 1048576) },
    checks: { database, redis: redisCheck, worker: workerCheck, ai, fx },
    queues,
    errors: [
      ...aiErrors.map((e) => ({ id: e.id, source: orgId ? "Analyse IA" : `Analyse IA · ${e.organization.name}`, message: e.error ?? "échec", at: e.createdAt.toISOString(), href: orgId ? `/inbox?doc=${e.documentId}` : null })),
      ...syncErrors.map((e) => ({ id: e.id, source: orgId ? e.kind : `${e.kind} · ${e.organization.name}`, message: e.error ?? "échec", at: e.createdAt.toISOString(), href: null })),
    ].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 12),
    lastBackup: lastBackup ? { status: lastBackup.status, at: (lastBackup.finishedAt ?? lastBackup.startedAt).toISOString(), kind: lastBackup.kind } : null,
  };
}
export type SystemHealth = Awaited<ReturnType<typeof systemHealth>>;
