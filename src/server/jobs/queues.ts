import { Queue } from "bullmq";
import { redis } from "./connection";
import { db } from "../db";

export const QUEUE = { extract: "ai-extract", maintenance: "maintenance" } as const;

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

/** PDF thumbnail (page 1), rendered by the worker after import. Idempotent per document. */
export async function enqueuePdfPreview(documentId: string) {
  await queue(QUEUE.maintenance).add("pdf-preview", { documentId }, { jobId: `pdf-preview-${documentId}`, attempts: 2, backoff: { type: "fixed", delay: 10_000 } });
}
