import { Suspense } from "react";
import { requirePageContext } from "@/server/tenancy";
import { db } from "@/server/db";
import { Sidebar } from "@/components/shell/sidebar";
import { Topbar } from "@/components/shell/topbar";
import { MobileNav } from "@/components/shell/mobile-nav";
import { CommandPalette } from "@/components/shell/command-palette";
import { OfflineSync } from "@/components/capture/offline-sync";
import { scanUsageBadge } from "@/server/billing/entitlements";
import { isSuperAdminEmail } from "@/server/admin-emails";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requirePageContext();
  const [inboxCount, memberships, usage] = await Promise.all([
    db.document.count({ where: { organizationId: ctx.orgId, status: { in: ["NEEDS_REVIEW", "READY", "DUPLICATE_SUSPECTED", "ERROR"] }, isPrimary: true, ...(ctx.can("expense:read:all") ? {} : { uploadedById: ctx.userId }) } }),
    db.organizationMember.findMany({ where: { userId: ctx.userId, isActive: true }, include: { organization: { select: { id: true, name: true } } } }),
    scanUsageBadge(ctx.orgId).catch(() => null),
  ]);
  const menuUsage = usage && usage.enforced ? { ...usage, href: ctx.can("billing:manage") ? "/settings/billing" : null } : null;
  return (
    <div className="flex min-h-dvh">
      <Sidebar user={ctx.user} orgs={memberships.map((m) => m.organization)} activeOrgId={ctx.orgId} superAdmin={isSuperAdminEmail(ctx.user.email)} inboxCount={inboxCount} usage={menuUsage} />
      <div className="flex min-w-0 flex-1 flex-col">
        <Suspense fallback={<div className="h-16 border-b border-border" />}>
          <Topbar />
        </Suspense>
        <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 pb-28 pt-5 sm:px-6 sm:pt-7 lg:px-8 lg:pb-12">{children}</main>
      </div>
      <MobileNav user={ctx.user} orgs={memberships.map((m) => m.organization)} activeOrgId={ctx.orgId} superAdmin={isSuperAdminEmail(ctx.user.email)} usage={menuUsage} />
      <CommandPalette />
      <OfflineSync />
    </div>
  );
}
