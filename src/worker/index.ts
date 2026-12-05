/**
 * Background worker — run as a separate process (docker service "worker").
 *   tsx --conditions=react-server src/worker/index.ts
 * Handles: AI extraction, the daily FX refresh, digests, PDF thumbnails, receipts forwarded by e-mail, the
 * "receipts processed" e-mail and the Google Drive copy.
 */
import "dotenv/config";
import { Worker, UnrecoverableError } from "bullmq";
import { redis } from "@/server/jobs/connection";
import { QUEUE, queue, enqueueDriveSync, enqueueDriveSyncForOrg, enqueueProcessedEmail } from "@/server/jobs/queues";
import { processExtraction, markExtractionFailed, PermanentError } from "@/server/jobs/extract";
import { db } from "@/server/db";
import { refreshLatest } from "@/server/fx";
import { sendDigests } from "@/server/automation/notify";
import { generatePdfPreview } from "@/server/documents/pdf-preview";
import { syncDrive } from "@/server/integrations/google-drive/sync";
import { processInboundEmail, type InboundEmailJob } from "@/server/inbound/brevo";
import { sendProcessedEmail } from "@/server/notify-email/processed";

const concurrency = Number(process.env.AI_CONCURRENCY ?? 3);

const extractWorker = new Worker(
  QUEUE.extract,
  async (job) => {
    try {
      await processExtraction(job.data, job.attemptsMade + 1);
      await enqueueDriveSyncForOrg(job.data.orgId).catch((e) => console.error(`[drive] enqueue: ${(e as Error).message}`));
      await scheduleProcessedEmail(job.data.documentId);
    } catch (e) {
      const err = e as Error;
      const final = e instanceof PermanentError || job.attemptsMade + 1 >= (job.opts.attempts ?? 1);
      await markExtractionFailed(job.data, err, final);
      if (final) await scheduleProcessedEmail(job.data.documentId);
      if (e instanceof PermanentError) throw new UnrecoverableError(err.message);
      throw err;
    }
  },
  { connection: redis(), concurrency, limiter: { max: 30, duration: 60_000 } },
);

/** After a receipt is analysed (or definitively failed): queue the member's "receipts processed" e-mail. */
async function scheduleProcessedEmail(documentId: string) {
  try {
    const d = await db.document.findUnique({ where: { id: documentId }, select: { organizationId: true, uploadedById: true, source: true, isPrimary: true } });
    if (d?.uploadedById && d.isPrimary && d.source !== "DEMO") await enqueueProcessedEmail(d.organizationId, d.uploadedById);
  } catch (e) {
    console.error(`[processed-email] enqueue: ${(e as Error).message}`);
  }
}

const maintenance = new Worker(
  QUEUE.maintenance,
  async (job) => {
    if (job.name === "fx-refresh") {
      const orgs = await db.organization.findMany({ include: { settings: true } });
      const pairs = new Map<string, Set<string>>();
      for (const o of orgs) {
        const set = pairs.get(o.baseCurrency) ?? new Set<string>();
        (o.settings?.favoriteCurrencies ?? ["USD", "EUR"]).forEach((c) => set.add(c));
        pairs.set(o.baseCurrency, set);
      }
      for (const [base, quotes] of pairs) for (const q of quotes) if (q !== base) await refreshLatest(q, [base]).catch(() => undefined);
    }
    if (job.name === "pdf-preview") {
      await generatePdfPreview((job.data as { documentId: string }).documentId);
    }
    if (job.name === "inbound-email") {
      const r = await processInboundEmail(job.data as InboundEmailJob); // Drive copy follows the AI analysis, as for any receipt
      if (r.imported) console.log(`[inbound] ${r.imported} receipt(s) imported`);
    }
    if (job.name === "processed-email") {
      const { orgId, userId } = job.data as { orgId: string; userId: string };
      const r = await sendProcessedEmail(orgId, userId);
      if ("wait" in r) await enqueueProcessedEmail(orgId, userId, 60_000); // batch still being analysed: check again in a minute
      else if ("sent" in r) console.log(`[processed-email] e-mail sent (${r.sent} receipt(s))`);
    }
    if (job.name === "drive-sweep") {
      const list = await db.integration.findMany({ where: { type: "GOOGLE_DRIVE", status: { in: ["CONNECTED", "ERROR"] } }, select: { id: true } });
      for (const i of list) await enqueueDriveSync(i.id);
    }
    if (job.name === "digest") {
      const n = await sendDigests();
      if (n) console.log(`[digest] ${n} summary notification(s) sent`);
    }
  },
  { connection: redis(), concurrency: 1 },
);

const driveWorker = new Worker(
  QUEUE.drive,
  async (job) => {
    const r = await syncDrive((job.data as { integrationId: string }).integrationId);
    if (r?.uploaded || r?.failed) console.log(`[drive] ${job.data.integrationId}: ${r.uploaded} copied, ${r.failed} failed${r.remaining ? ", more to come" : ""}`);
    if (r?.remaining) await enqueueDriveSync(job.data.integrationId, 5_000); // large backlog: next batch right after
    return r;
  },
  { connection: redis(), concurrency: 1 },
);

async function schedule() {
  const q = queue(QUEUE.maintenance);
  await q.upsertJobScheduler("fx-refresh", { pattern: "0 30 17 * * *", tz: "Europe/Berlin" }, { name: "fx-refresh" }); // after ECB fixing
  await q.upsertJobScheduler("digest", { pattern: "0 0 * * * *" }, { name: "digest" }); // hourly; each user gets at most one digest per period
  await q.upsertJobScheduler("drive-sweep", { pattern: "0 */15 * * * *" }, { name: "drive-sweep" }); // catch-up: remaining receipts, changed data, retries
  // Gmail import was removed and the old Drive verifier replaced: drop their schedulers left over from older deployments.
  await q.removeJobScheduler("gmail-poll").catch(() => undefined);
  await q.removeJobScheduler("drive-verify").catch(() => undefined);
}

for (const w of [extractWorker, maintenance, driveWorker]) {
  w.on("failed", (job, err) => console.error(`[${w.name}] job ${job?.id} failed: ${err.message}`));
  w.on("completed", (job) => console.log(`[${w.name}] job ${job.id} done`));
}
schedule().then(() => console.log(`Worker ready (AI concurrency ${concurrency})`));

async function shutdown() {
  await Promise.all([extractWorker, maintenance, driveWorker].map((w) => w.close()));
  process.exit(0);
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
