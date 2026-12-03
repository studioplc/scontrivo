import { requirePageContext } from "@/server/tenancy";
import { db } from "@/server/db";
import { PageHeader } from "@/components/ui/misc";
import { Card } from "@/components/ui/card";
import { UsersManager } from "@/components/settings/users";
import { ROLE_LABELS } from "@/server/permissions";
import { relativeTime } from "@/lib/utils";

export const metadata = { title: "Utilisateurs et permissions" };

const ACTION_LABEL: Record<string, string> = { "user.invited": "Invitation envoyée", "user.invitation_revoked": "Invitation révoquée", "user.invitation_accepted": "Invitation acceptée", "user.role_changed": "Rôle modifié", "user.deactivated": "Compte désactivé", "user.reactivated": "Compte réactivé", "user.sessions_revoked": "Sessions révoquées" };

export default async function UsersPage() {
  const ctx = await requirePageContext("users:manage");
  const [members, invites, history] = await Promise.all([
    db.organizationMember.findMany({
      where: { organizationId: ctx.orgId },
      orderBy: [{ isActive: "desc" }, { createdAt: "asc" }],
      include: { user: { select: { id: true, name: true, email: true, image: true, twoFactorEnabled: true, sessions: { select: { updatedAt: true, expiresAt: true }, orderBy: { updatedAt: "desc" } } } } },
    }),
    db.invitation.findMany({ where: { organizationId: ctx.orgId, acceptedAt: null, expiresAt: { gt: new Date() } }, orderBy: { createdAt: "desc" } }),
    db.auditLog.findMany({ where: { organizationId: ctx.orgId, action: { startsWith: "user." } }, orderBy: { createdAt: "desc" }, take: 20, include: { user: { select: { name: true } } } }),
  ]);
  const now = new Date();
  return (
    <>
      <PageHeader title="Utilisateurs et permissions" description="Chaque permission est appliquée côté serveur, pas seulement masquée dans l’interface." />
      <UsersManager
        roles={ROLE_LABELS}
        canAssignOwner={ctx.role === "OWNER"}
        members={members.map((m) => {
          const live = m.user.sessions.filter((s) => s.expiresAt > now);
          return { id: m.id, userId: m.userId, name: m.user.name, email: m.user.email, image: m.user.image, role: m.role, isActive: m.isActive, twoFactor: !!m.user.twoFactorEnabled, lastSeen: m.user.sessions[0]?.updatedAt.toISOString() ?? null, sessions: live.length, isMe: m.userId === ctx.userId };
        })}
        invites={invites.map((i) => ({ id: i.id, email: i.email, role: i.role, expiresAt: i.expiresAt.toISOString(), createdAt: i.createdAt.toISOString() }))}
      />
      <Card className="mt-6 overflow-hidden">
        <div className="border-b border-border px-6 py-4"><h2 className="text-[15px] font-semibold">Historique des accès</h2><p className="text-sm text-muted">Invitations, changements de rôle, désactivations et révocations de sessions.</p></div>
        {history.length === 0 ? <p className="px-6 py-8 text-center text-sm text-muted">Aucune activité pour l’instant.</p> : (
          <ul className="divide-y divide-border">
            {history.map((h) => (
              <li key={h.id} className="flex flex-wrap items-center gap-x-3 px-6 py-2.5 text-sm">
                <span className="text-xs font-medium text-brand" title={h.action}>{ACTION_LABEL[h.action] ?? h.action}</span>
                <span className="text-muted">par {h.user?.name ?? "le système"}</span>
                <span className="ml-auto text-xs text-subtle">{relativeTime(h.createdAt)}{h.ipAddress ? ` · ${h.ipAddress}` : ""}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
