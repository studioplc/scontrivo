import "server-only";
import { db } from "../db";
import { notify } from "../notify";

/**
 * Notifications that respect each user's preference (Settings › Notifications):
 *  ALL            → every event, including "expense saved"
 *  ANOMALIES      → only events that need the user (default)
 *  DAILY/WEEKLY   → only essential events immediately; the rest arrives in a digest
 *  ESSENTIAL_ONLY → only essential events (processing failures)
 */
export type NotifyKind = "routine" | "action" | "essential";

export async function notifyByPreference(orgId: string, userId: string, kind: NotifyKind, n: { type: string; title: string; body?: string; href?: string }) {
  const s = await db.userSettings.findUnique({ where: { userId }, select: { notifyMode: true, notifyInApp: true } });
  if (s && !s.notifyInApp) return;
  const mode = s?.notifyMode ?? "ANOMALIES";
  const send = kind === "essential" || mode === "ALL" || (mode === "ANOMALIES" && kind === "action");
  if (send) await notify(orgId, [userId], n);
}

/** Daily / weekly summaries. Run hourly by the worker; each user receives at most one digest per period. */
export async function sendDigests(now = new Date()) {
  const users = await db.userSettings.findMany({ where: { notifyMode: { in: ["DAILY_DIGEST", "WEEKLY_DIGEST"] }, notifyInApp: true } });
  let sent = 0;
  for (const u of users) {
    const period = u.notifyMode === "WEEKLY_DIGEST" ? 7 * 86400_000 : 86400_000;
    const since = u.lastDigestAt ?? new Date(now.getTime() - period);
    if (now.getTime() - since.getTime() < period) continue;
    const memberships = await db.organizationMember.findMany({ where: { userId: u.userId, isActive: true }, select: { organizationId: true } });
    for (const { organizationId } of memberships) {
      const docs = await db.document.findMany({ where: { organizationId, uploadedById: u.userId, isPrimary: true, createdAt: { gte: since } }, select: { status: true, expense: { select: { validationStatus: true } } } });
      if (!docs.length) continue;
      const auto = docs.filter((d) => d.expense?.validationStatus === "AUTO_VALIDATED").length;
      const attention = docs.filter((d) => ["NEEDS_REVIEW", "READY", "DUPLICATE_SUSPECTED", "ERROR"].includes(d.status)).length;
      await notify(organizationId, [u.userId], {
        type: "digest",
        title: u.notifyMode === "WEEKLY_DIGEST" ? "Résumé de la semaine" : "Résumé du jour",
        body: `${docs.length} justificatif${docs.length > 1 ? "s" : ""} traité${docs.length > 1 ? "s" : ""} · ${auto} validé${auto > 1 ? "s" : ""} automatiquement · ${attention} à vérifier`,
        href: attention ? "/inbox" : "/expenses",
      });
      sent++;
    }
    await db.userSettings.update({ where: { userId: u.userId }, data: { lastDigestAt: now } });
  }
  return sent;
}
