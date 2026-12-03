import "server-only";
import { db } from "./db";

export async function notify(orgId: string, userIds: string[] | "admins", n: { type: string; title: string; body?: string; href?: string }) {
  let ids: string[];
  if (userIds === "admins") {
    const admins = await db.organizationMember.findMany({ where: { organizationId: orgId, role: { in: ["OWNER", "ADMINISTRATOR", "FINANCE_MANAGER"] }, isActive: true } });
    ids = admins.map((a) => a.userId);
  } else ids = userIds;
  if (!ids.length) return;
  await db.notification.createMany({ data: ids.map((userId) => ({ organizationId: orgId, userId, ...n })) });
}
