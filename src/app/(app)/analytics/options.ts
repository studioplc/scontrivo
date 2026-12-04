import "server-only";
import { db } from "@/server/db";
import type { Ctx } from "@/server/tenancy";
import type { FilterOptions } from "@/components/analytics/filters-bar";

export async function getFilterOptions(ctx: Ctx): Promise<FilterOptions> {
  const base = { organizationId: ctx.orgId, deletedAt: null, ...(ctx.can("expense:read:all") ? {} : { ownerId: ctx.userId }) };
  const [categories, suppliers, projects, members, costCenters, countries, currencies, payments] = await Promise.all([
    db.category.findMany({ where: { organizationId: ctx.orgId, archived: false }, select: { id: true, name: true, parentId: true }, orderBy: { sortOrder: "asc" } }),
    db.merchant.findMany({ where: { organizationId: ctx.orgId, mergedIntoId: null, expenses: { some: base } }, select: { id: true, name: true }, orderBy: { name: "asc" }, take: 300 }),
    db.project.findMany({ where: { organizationId: ctx.orgId, archived: false }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    ctx.can("expense:read:all") ? db.organizationMember.findMany({ where: { organizationId: ctx.orgId }, include: { user: { select: { id: true, name: true } } } }) : Promise.resolve([]),
    db.costCenter.findMany({ where: { organizationId: ctx.orgId }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    db.expense.findMany({ where: { ...base, country: { not: null } }, distinct: ["country"], select: { country: true } }),
    db.expense.findMany({ where: base, distinct: ["currency"], select: { currency: true } }),
    db.paymentMethod.findMany({ where: { organizationId: ctx.orgId, expenses: { some: base } }, select: { id: true, label: true, last4: true }, orderBy: { label: "asc" } }),
  ]);
  return {
    categories,
    suppliers,
    projects,
    users: members.map((m) => m.user),
    costCenters,
    countries: countries.map((c) => c.country!).sort(),
    currencies: currencies.map((c) => c.currency).sort(),
    payments: [...payments.map((p) => ({ id: p.id, name: `${p.label}${p.last4 ? ` •••• ${p.last4}` : ""}` })), { id: "none", name: "Non renseigné" }],
  };
}
