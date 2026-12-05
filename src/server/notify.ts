import "server-only";
import { db } from "./db";
import { emailContent, mailEnabled, sendMail } from "./mail";

/**
 * Per-receipt events are not e-mailed one by one: they are grouped in the "receipts processed" e-mail
 * (notify-email/processed.ts). Everything else (expense reports, reimbursements, quotas, e-mail import problems,
 * digests…) is also sent by e-mail to users who keep Settings › Notifications › E-mail on (default).
 */
const NOT_EMAILED = new Set(["needs_review", "analysis_error", "duplicate", "expense", "received", "fixed", "merged"]);

export async function notify(orgId: string, userIds: string[] | "admins", n: { type: string; title: string; body?: string; href?: string }) {
  let ids: string[];
  if (userIds === "admins") {
    const admins = await db.organizationMember.findMany({ where: { organizationId: orgId, role: { in: ["OWNER", "ADMINISTRATOR", "FINANCE_MANAGER"] }, isActive: true } });
    ids = admins.map((a) => a.userId);
  } else ids = userIds;
  if (!ids.length) return;
  await db.notification.createMany({ data: ids.map((userId) => ({ organizationId: orgId, userId, ...n })) });
  if (mailEnabled() && !NOT_EMAILED.has(n.type)) await emailNotification(ids, n).catch((e) => console.error(`[notify] e-mail: ${(e as Error).message}`));
}

async function emailNotification(userIds: string[], n: { title: string; body?: string; href?: string }) {
  const users = await db.user.findMany({ where: { id: { in: userIds } }, select: { email: true, settings: { select: { notifyEmail: true } } } });
  const appUrl = (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
  const { html, text } = emailContent({
    title: n.title,
    paragraphs: n.body ? [n.body] : [],
    button: { label: "Ouvrir Impekko", url: `${appUrl}${n.href?.startsWith("/") ? n.href : "/dashboard"}` },
    footnote: `Pour ne plus recevoir ces e-mails : ${appUrl}/settings/notifications`,
  });
  for (const u of users) {
    if (!u.email || u.settings?.notifyEmail === false) continue;
    await sendMail({ to: u.email, subject: n.title, text, html });
  }
}
