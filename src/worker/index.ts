/**
 * Background worker — run as a separate process (docker service "worker").
 *   tsx --conditions=react-server src/worker/index.ts
 * Handles: AI extraction and the daily FX refresh.
 */
import "dotenv/config";
import { Worker, UnrecoverableError } from "bullmq";
import { redis } from "@/server/jobs/connection";
import { QUEUE, queue } from "@/server/jobs/queues";
import { processExtraction, markExtractionFailed, PermanentError } from "@/server/jobs/extract";
import { db } from "@/server/db";
import { refreshLatest } from "@/server/fx";

const concurrency = Number(process.env.AI_CONCURRENCY ?? 3);

const extractWorker = new Worker(
  QUEUE.extract,
  async (job) => {
    try {
      await processExtraction(job.data, job.attemptsMade + 1);
    } catch (e) {
      const err = e as Error;
      const final = e instanceof PermanentError || job.attemptsMade + 1 >= (job.opts.attempts ?? 1);
      await markExtractionFailed(job.data, err, final);
      if (e instanceof PermanentError) throw new UnrecoverableError(err.message);
      throw err;
    }
  },
  { connection: redis(), concurrency, limiter: { max: 30, duration: 60_000 } },
);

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
  },
  { connection: redis(), concurrency: 1 },
);

async function schedule() {
  const q = queue(QUEUE.maintenance);
  await q.upsertJobScheduler("fx-refresh", { pattern: "0 30 17 * * *", tz: "Europe/Berlin" }, { name: "fx-refresh" }); // after ECB fixing
  // Gmail import and Google Drive sync were removed: drop their schedulers left over from older deployments.
  await q.removeJobScheduler("gmail-poll").catch(() => undefined);
  await q.removeJobScheduler("drive-verify").catch(() => undefined);
}

for (const w of [extractWorker, maintenance]) {
  w.on("failed", (job, err) => console.error(`[${w.name}] job ${job?.id} failed: ${err.message}`));
  w.on("completed", (job) => console.log(`[${w.name}] job ${job.id} done`));
}
schedule().then(() => console.log(`Worker ready (AI concurrency ${concurrency})`));

async function shutdown() {
  await Promise.all([extractWorker, maintenance].map((w) => w.close()));
  process.exit(0);
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
