import "server-only";
import { db } from "../db";
import { notify } from "../notify";
import { billingEnforced } from "./stripe";
import { crossedThresholds, effectivePlan, limitFor, seatsAvailable, storageAllows, usageWindow, type UsageKind } from "./rules";
import { formatPrice, type PlanVersion } from "@/lib/plans";
import { Prisma } from "@/generated/prisma/client";

/**
 * Central entitlement module — every plan limit is checked here, server-side.
 * Rights come only from BillingSubscription rows written by verified webhooks (or the operator's
 * `billing:grant` script). No row = Free plan. BILLING_ENFORCED=false disables all limits.
 */

/** A plan limit blocks the action. Mapped to HTTP 402 / a French action error by src/server/api.ts. */
export class PlanLimitError extends Error {
  status = 402;
  constructor(message: string, public code: "quota" | "not_included" | "seats" | "storage" | "feature" = "feature") {
    super(message);
  }
}

export type Feature = "xlsxAdvancedAnalytics" | "approvalsAdvancedRoles";
const FEATURE_LABEL: Record<Feature, { label: string; minPlan: string }> = {
  xlsxAdvancedAnalytics: { label: "L’export XLSX", minPlan: "Pro" },
  approvalsAdvancedRoles: { label: "Les rôles avancés", minPlan: "Business" },
};

export async function getBillingState(orgId: string, now = new Date()) {
  const sub = await db.billingSubscription.findUnique({ where: { organizationId: orgId } });
  const { plan, paid } = effectivePlan(sub, now);
  // Quotas renew monthly from the subscription anchor (also on yearly plans); Free = calendar month.
  const window = usageWindow(paid && sub ? sub.currentPeriodStart : null, now);
  return { sub, plan, paid, window, enforced: billingEnforced() };
}

export async function getPlanFor(orgId: string): Promise<PlanVersion> {
  return (await getBillingState(orgId)).plan;
}

export async function hasFeature(orgId: string, feature: Feature) {
  if (!billingEnforced()) return true;
  return (await getPlanFor(orgId)).features[feature];
}

export async function assertFeature(orgId: string, feature: Feature) {
  if (await hasFeature(orgId, feature)) return;
  const f = FEATURE_LABEL[feature];
  throw new PlanLimitError(`${f.label} n’est pas incluse dans votre forfait. Passez au forfait ${f.minPlan} ou supérieur (Paramètres → Facturation).`, "feature");
}

// ───────────────────────────── Atomic usage reservation ─────────────────────────────

export type Reservation =
  | { ok: true; eventId: string; used: number; limit: number; enforced: boolean; duplicate: boolean }
  | { ok: false; reason: "quota" | "not_included"; used: number; limit: number };

class QuotaExhausted extends Error {}

/**
 * Reserves `quantity` units BEFORE the paid processing. Safe under concurrency: the counter row is
 * incremented with a single conditional UPDATE (`used = used + n WHERE used <= limit - n`), which
 * PostgreSQL serialises on the row lock and re-checks after waiting. Idempotent per `idempotencyKey`:
 * a retry of the same job reuses its live reservation instead of charging twice.
 * `bypass` (own API key) or BILLING_ENFORCED=false: usage is logged and counted but never blocked.
 */
export async function reserveUsage(input: { orgId: string; kind: UsageKind; quantity: number; idempotencyKey: string; documentId?: string | null; aiJobId?: string | null; bypass?: boolean }): Promise<Reservation> {
  const { orgId, kind, idempotencyKey } = input;
  const quantity = Math.max(1, Math.floor(input.quantity));
  const { plan, window } = await getBillingState(orgId);
  const enforced = billingEnforced() && !input.bypass;
  const limit = limitFor(plan, kind);
  if (enforced && limit <= 0) return { ok: false, reason: "not_included", used: 0, limit };

  const counterKey = { organizationId_kind_periodStart: { organizationId: orgId, kind, periodStart: window.start } };
  try {
    const res = await db.$transaction(async (tx) => {
      const existing = await tx.usageEvent.findUnique({ where: { idempotencyKey } });
      if (existing && existing.status !== "released") {
        const c = await tx.usageCounter.findUnique({ where: { organizationId_kind_periodStart: { organizationId: orgId, kind, periodStart: existing.periodStart } } });
        return { eventId: existing.id, used: c?.used ?? 0, before: c?.used ?? 0, duplicate: true };
      }
      await tx.usageCounter.createMany({ data: [{ organizationId: orgId, kind, periodStart: window.start, periodEnd: window.end, used: 0 }], skipDuplicates: true });
      const inc = await tx.usageCounter.updateMany({
        where: { organizationId: orgId, kind, periodStart: window.start, ...(enforced ? { used: { lte: limit - quantity } } : {}) },
        data: { used: { increment: quantity } },
      });
      if (inc.count !== 1) throw new QuotaExhausted();
      const c = await tx.usageCounter.findUniqueOrThrow({ where: counterKey });
      let eventId: string;
      if (existing) {
        // A previous attempt of the same job was released (technical error): reserve again under the same key.
        const r = await tx.usageEvent.updateMany({ where: { id: existing.id, status: "released" }, data: { status: "reserved", quantity, periodStart: window.start, enforced } });
        if (r.count !== 1) throw new Prisma.PrismaClientKnownRequestError("concurrent reservation", { code: "P2002", clientVersion: "billing" });
        eventId = existing.id;
      } else {
        eventId = (await tx.usageEvent.create({ data: { organizationId: orgId, kind, quantity, status: "reserved", enforced, documentId: input.documentId ?? null, aiJobId: input.aiJobId ?? null, idempotencyKey, periodStart: window.start } })).id;
      }
      return { eventId, used: c.used, before: c.used - quantity, duplicate: false };
    }, { maxWait: 10_000, timeout: 15_000 });
    if (!res.duplicate && enforced) await maybeAlert(orgId, kind, window.start, res.before, res.used, limit, plan);
    return { ok: true, eventId: res.eventId, used: res.used, limit, enforced, duplicate: res.duplicate };
  } catch (e) {
    if (e instanceof QuotaExhausted) {
      // A concurrent attempt with the same key may have taken the last credits for this very job.
      const ev = await db.usageEvent.findUnique({ where: { idempotencyKey } });
      if (ev && ev.status !== "released") return { ok: true, eventId: ev.id, used: limit, limit, enforced, duplicate: true };
      const c = await db.usageCounter.findUnique({ where: counterKey });
      const used = c?.used ?? 0;
      await maybeAlert(orgId, kind, window.start, used, used, limit, plan, [100]);
      return { ok: false, reason: "quota", used, limit };
    }
    // Same idempotency key reserved concurrently by another attempt: the other one holds the charge.
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      const ev = await db.usageEvent.findUnique({ where: { idempotencyKey } });
      if (ev) return { ok: true, eventId: ev.id, used: 0, limit, enforced, duplicate: true };
    }
    throw e;
  }
}

/** The processing succeeded: the reservation becomes final. */
export async function commitUsage(idempotencyKey: string) {
  await db.usageEvent.updateMany({ where: { idempotencyKey, status: "reserved" }, data: { status: "committed" } });
}

/** The processing failed for a technical reason: give the units back (idempotent). */
export async function releaseUsage(idempotencyKey: string) {
  await db.$transaction(async (tx) => {
    const ev = await tx.usageEvent.findUnique({ where: { idempotencyKey } });
    if (!ev || ev.status !== "reserved") return;
    const r = await tx.usageEvent.updateMany({ where: { id: ev.id, status: "reserved" }, data: { status: "released" } });
    if (r.count !== 1) return;
    await tx.usageCounter.updateMany({ where: { organizationId: ev.organizationId, kind: ev.kind, periodStart: ev.periodStart, used: { gte: ev.quantity } }, data: { used: { decrement: ev.quantity } } });
  });
}

/** Notifies admins once per cycle at 80 % and once at 100 % (atomic "first writer wins"). */
async function maybeAlert(orgId: string, kind: UsageKind, periodStart: Date, before: number, after: number, limit: number, plan: PlanVersion, force?: number[]) {
  const label = kind === "scan" ? "scans IA" : "requêtes à l’assistant IA";
  for (const t of force ?? crossedThresholds(before, after, limit)) {
    const field = t >= 100 ? "alert100At" : "alert80At";
    const r = await db.usageCounter.updateMany({ where: { organizationId: orgId, kind, periodStart, [field]: null }, data: { [field]: new Date() } });
    if (r.count !== 1) continue;
    await notify(orgId, "admins", t >= 100
      ? { type: "quota_exhausted", title: `Quota de ${label} atteint`, body: kind === "scan" ? "Les nouvelles analyses IA sont en pause jusqu’au renouvellement mensuel. Vos dépenses restent accessibles et la saisie manuelle reste disponible. Aucun dépassement n’est facturé." : "L’assistant IA est en pause jusqu’au renouvellement mensuel. Aucun dépassement n’est facturé.", href: "/settings/billing" }
      : { type: "quota_warning", title: `80 % du quota de ${label} utilisé`, body: `${after} sur ${limit} ce mois-ci (forfait ${plan.id === "free" ? "Free" : plan.id[0].toUpperCase() + plan.id.slice(1)}). Le quota se renouvelle chaque mois, sans report.`, href: "/settings/billing" });
  }
}

export function quotaMessage(kind: UsageKind, r: { reason: "quota" | "not_included"; used: number; limit: number }) {
  if (kind === "assistant")
    return r.reason === "not_included"
      ? "L’assistant IA n’est pas inclus dans votre forfait. Il est disponible à partir du forfait Pro (Paramètres → Facturation)."
      : `Quota mensuel de l’assistant IA atteint (${r.used}/${r.limit}). Il se renouvelle au début du prochain cycle ; vous pouvez aussi passer à un forfait supérieur.`;
  return `Quota de scans IA atteint (${r.used}/${r.limit} ce mois-ci) — analyse en pause. Saisissez la dépense manuellement ou relancez l’analyse après le renouvellement mensuel ou un changement de forfait (Paramètres → Facturation). Aucun dépassement n’est facturé.`;
}

// ───────────────────────────── Seats & storage ─────────────────────────────

export async function seatUsage(orgId: string) {
  const [members, invites] = await Promise.all([
    db.organizationMember.count({ where: { organizationId: orgId, isActive: true } }),
    db.invitation.count({ where: { organizationId: orgId, acceptedAt: null, expiresAt: { gt: new Date() } } }),
  ]);
  return { members, invites };
}

/** `kind`: "invite" counts pending invitations; "join" (accept / reactivate) only counts active members. */
export async function assertSeatAvailable(orgId: string, kind: "invite" | "join") {
  if (!billingEnforced()) return;
  const plan = await getPlanFor(orgId);
  const { members, invites } = await seatUsage(orgId);
  const free = kind === "invite" ? seatsAvailable(plan, members, invites) : seatsAvailable(plan, members, 0);
  if (free > 0) return;
  throw new PlanLimitError(
    `Votre forfait inclut ${plan.maxUsers} utilisateur${plan.maxUsers > 1 ? "s" : ""}${kind === "invite" && invites ? ` (invitations en attente comprises)` : ""}. Passez à un forfait supérieur ou désactivez un membre (Paramètres → Facturation).`,
    "seats",
  );
}

export async function storageUsedBytes(orgId: string) {
  const agg = await db.document.aggregate({ where: { organizationId: orgId }, _sum: { sizeBytes: true } });
  return agg._sum.sizeBytes ?? 0;
}

/** Original-document storage quota. Nothing is ever deleted automatically when over quota. */
export async function assertStorageAvailable(orgId: string, incomingBytes: number) {
  if (!billingEnforced()) return;
  const plan = await getPlanFor(orgId);
  const used = await storageUsedBytes(orgId);
  if (storageAllows(plan, used, incomingBytes)) return;
  const quota = plan.storageMb >= 1024 ? `${plan.storageMb / 1024} Go` : `${plan.storageMb} Mo`;
  throw new PlanLimitError(`Espace de stockage des originaux plein (${quota} inclus dans votre forfait). Vos documents existants restent accessibles ; passez à un forfait supérieur pour importer de nouveaux fichiers.`, "storage");
}

// ───────────────────────────── Summary for the UI ─────────────────────────────

export async function usageSummary(orgId: string) {
  const state = await getBillingState(orgId);
  const [counters, seats, storageBytes] = await Promise.all([
    db.usageCounter.findMany({ where: { organizationId: orgId, periodStart: state.window.start } }),
    seatUsage(orgId),
    storageUsedBytes(orgId),
  ]);
  const used = (k: UsageKind) => counters.find((c) => c.kind === k)?.used ?? 0;
  return {
    ...state,
    scans: { used: used("scan"), limit: state.plan.scansPerMonth },
    assistant: { used: used("assistant"), limit: state.plan.assistantPerMonth },
    seats: { ...seats, limit: state.plan.maxUsers },
    storage: { usedBytes: storageBytes, limitBytes: state.plan.storageMb * 1024 * 1024 },
    priceLabel: state.sub && state.paid ? formatPrice(state.plan.price[state.sub.interval === "year" ? "year" : "month"]) : formatPrice(0),
  };
}

/** Light version for the app shell (sidebar indicator). */
export async function scanUsageBadge(orgId: string) {
  const { plan, window, enforced } = await getBillingState(orgId);
  const c = await db.usageCounter.findUnique({ where: { organizationId_kind_periodStart: { organizationId: orgId, kind: "scan", periodStart: window.start } } });
  return { planId: plan.id, used: c?.used ?? 0, limit: plan.scansPerMonth, enforced };
}
