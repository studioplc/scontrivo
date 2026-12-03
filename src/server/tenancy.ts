import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "./auth";
import { db } from "./db";
import { can, type Permission } from "./permissions";
import type { Role } from "@/generated/prisma/enums";

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export type Ctx = {
  userId: string;
  user: { id: string; name: string; email: string; image: string | null };
  orgId: string;
  org: { id: string; name: string; baseCurrency: string; timezone: string; slug: string; logoUrl: string | null };
  role: Role;
  can: (p: Permission) => boolean;
};

/**
 * Resolves the signed-in user and their active organization. Every server query
 * that touches tenant data MUST scope by ctx.orgId — this is the single source.
 */
export const getContext = cache(async (): Promise<Ctx | null> => {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return null;
  const userId = session.user.id;
  const settings = await db.userSettings.findUnique({ where: { userId } });
  const memberships = await db.organizationMember.findMany({
    where: { userId, isActive: true },
    include: { organization: true },
    orderBy: { createdAt: "asc" },
  });
  if (memberships.length === 0) return null;
  const m = memberships.find((x) => x.organizationId === settings?.activeOrganizationId) ?? memberships[0];
  const role = m.role;
  return {
    userId,
    user: { id: userId, name: session.user.name, email: session.user.email, image: session.user.image ?? null },
    orgId: m.organizationId,
    org: {
      id: m.organization.id,
      name: m.organization.name,
      baseCurrency: m.organization.baseCurrency,
      timezone: m.organization.timezone,
      slug: m.organization.slug,
      logoUrl: m.organization.logoUrl,
    },
    role,
    can: (p) => can(role, p),
  };
});

/** For pages: redirect to login / onboarding when needed. */
export async function requirePageContext(perm?: Permission): Promise<Ctx> {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/login");
  const ctx = await getContext();
  if (!ctx) redirect("/onboarding");
  if (perm && !ctx.can(perm)) redirect("/dashboard?denied=1");
  return ctx;
}

/** For server actions & route handlers: throw 401/403. */
export async function requireContext(perm?: Permission): Promise<Ctx> {
  const ctx = await getContext();
  if (!ctx) throw new HttpError(401, "Non authentifié");
  if (perm && !ctx.can(perm)) throw new HttpError(403, "Vous n'avez pas l'autorisation d'effectuer cette action");
  return ctx;
}

/** Where-clause restricting expenses to what the user may read. */
export function expenseScope(ctx: Ctx) {
  return ctx.can("expense:read:all")
    ? { organizationId: ctx.orgId, deletedAt: null }
    : { organizationId: ctx.orgId, ownerId: ctx.userId, deletedAt: null };
}

export function canWriteExpense(ctx: Ctx, ownerId: string) {
  return ctx.can("expense:write:all") || (ownerId === ctx.userId && ctx.can("expense:write:own"));
}
