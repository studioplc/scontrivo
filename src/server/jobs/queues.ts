import { Queue } from "bullmq";
import { redis } from "./connection";
import { db } from "../db";

export const QUEUE = { extract: "ai-extract", maintenance: "maintenance", drive: "drive-sync" } as const;

const queues = new Map<string, Queue>();
export function queue(name: string) {
  let q = queues.get(name);
  if (!q) {
    q = new Queue(name, {
      connection: redis(),
      defaultJobOptions: { attempts: 4, backoff: { type: "exponential", delay: 15_000 }, removeOnComplete: 1000, removeOnFail: 5000 },
    });
    queues.set(name, q);
  }
  return q;
}

/** Idempotent: jobId = document id, so double-clicking "analyse" never double-bills. */
export async function enqueueExtraction(orgId: string, documentId: string, opts?: { force?: boolean }) {
  const job = await db.aIProcessingJob.create({ data: { organizationId: orgId, documentId, status: "queued" } });
  await db.document.update({ where: { id: documentId }, data: { status: "PROCESSING", processingStage: "QUEUED", processingFinishedAt: null } });
  // Settings › Traitement & automatisation › "Nouvelle tentative automatique": 4 attempts with exponential backoff, or a single one.
  const settings = await db.organizationSettings.findUnique({ where: { organizationId: orgId }, select: { autoRetry: true } });
  const attempts = settings?.autoRetry === false ? 1 : 4;
  const jobId = opts?.force ? `${documentId}-${job.id}` : `extract-${documentId}`;
  const existing = await queue(QUEUE.extract).getJob(jobId);
  if (existing && !(await existing.isCompleted()) && !(await existing.isFailed())) return job;
  if (existing) await existing.remove().catch(() => undefined);
  await queue(QUEUE.extract).add("extract", { orgId, documentId, aiJobId: job.id, force: !!opts?.force }, { jobId, attempts });
  return job;
}

/** A receipt forwarded by e-mail (Brevo inbound). Idempotent per message: Brevo retries never import twice. */
export async function enqueueInboundEmail(data: { id: string } & Record<string, unknown>) {
  const { createHash } = await import("node:crypto");
  const jobId = `inbound-${createHash("sha256").update(data.id).digest("hex").slice(0, 32)}`;
  await queue(QUEUE.maintenance).add("inbound-email", data, { jobId, attempts: 3, backoff: { type: "exponential", delay: 30_000 } });
}

/** PDF thumbnail (page 1), rendered by the worker after import. Idempotent per document. */
export async function enqueuePdfPreview(documentId: string) {
  await queue(QUEUE.maintenance).add("pdf-preview", { documentId }, { jobId: `pdf-preview-${documentId}`, attempts: 2, backoff: { type: "fixed", delay: 10_000 } });
}

/**
 * Google Drive copy of one member's receipts. One job per integration at a time; when a run is already going,
 * a single follow-up run is queued so receipts that arrive meanwhile are not forgotten.
 */
export async function enqueueDriveSync(integrationId: string, delayMs = 0) {
  const q = queue(QUEUE.drive);
  const opts = { attempts: 3, backoff: { type: "exponential", delay: 60_000 }, delay: delayMs };
  for (const jobId of [`drive-${integrationId}`, `drive-${integrationId}-next`]) {
    const existing = await q.getJob(jobId);
    if (!existing) return q.add("sync", { integrationId }, { ...opts, jobId });
    const state = await existing.getState();
    if (state === "waiting" || state === "delayed" || state === "prioritized") return existing;
    if (state === "completed" || state === "failed") {
      await existing.remove().catch(() => undefined);
      return q.add("sync", { integrationId }, { ...opts, jobId });
    }
    // active: try the follow-up slot
  }
  return null;
}

/** After a new receipt was analysed: copy it to the Drive of the members who connected one. */
export async function enqueueDriveSyncForOrg(orgId: string, delayMs = 30_000) {
  const list = await db.integration.findMany({ where: { organizationId: orgId, type: "GOOGLE_DRIVE", status: { in: ["CONNECTED", "ERROR"] } }, select: { id: true } });
  for (const i of list) await enqueueDriveSync(i.id, delayMs);
}

/**
 * "Receipts processed" e-mail for one member, sent once their batch is fully analysed (see notify-email/processed.ts).
 * The delay groups receipts that finish close together; one pending job per member, plus one follow-up slot
 * when the job is already running (same pattern as the Drive copy).
 */
export async function enqueueProcessedEmail(orgId: string, userId: string, delayMs = 90_000) {
  const q = queue(QUEUE.maintenance);
  const opts = { attempts: 3, backoff: { type: "exponential", delay: 60_000 }, delay: delayMs };
  for (const jobId of [`processed-email-${orgId}-${userId}`, `processed-email-${orgId}-${userId}-next`]) {
    const existing = await q.getJob(jobId);
    if (!existing) return q.add("processed-email", { orgId, userId }, { ...opts, jobId });
    const state = await existing.getState();
    if (state === "waiting" || state === "delayed" || state === "prioritized") return existing;
    if (state === "completed" || state === "failed") {
      await existing.remove().catch(() => undefined);
      return q.add("processed-email", { orgId, userId }, { ...opts, jobId });
    }
  }
  return null;
}
