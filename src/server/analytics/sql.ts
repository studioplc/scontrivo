import "server-only";
import { Prisma } from "@/generated/prisma/client";
import type { Ctx } from "../tenancy";
import type { AnalyticsFilters } from "./filters";

export type Range = { from: Date; to: Date };

/** `payment` filter: a payment method id, "none" (no method), or a payment type read on the receipt. */
const isUuid = (v: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

/** WHERE fragment for alias `e` — tenant + visibility scope + optional filters. */
export function scopeSql(ctx: Ctx, f: AnalyticsFilters = {}, range?: Range): Prisma.Sql {
  const parts: Prisma.Sql[] = [Prisma.sql`e."organizationId" = ${ctx.orgId}`, Prisma.sql`e."deletedAt" IS NULL`];
  if (!ctx.can("expense:read:all")) parts.push(Prisma.sql`e."ownerId" = ${ctx.userId}`);
  if (range) parts.push(Prisma.sql`e."transactionDate" >= ${range.from}::date AND e."transactionDate" < ${range.to}::date`);
  if (f.category) parts.push(Prisma.sql`(e."categoryId" = ${f.category} OR e."subcategoryId" = ${f.category})`);
  if (f.supplier) parts.push(Prisma.sql`e."merchantId" = ${f.supplier}`);
  if (f.project) parts.push(Prisma.sql`e."projectId" = ${f.project}`);
  if (f.user) parts.push(Prisma.sql`e."ownerId" = ${f.user}`);
  if (f.country) parts.push(Prisma.sql`e."country" = ${f.country.toUpperCase()}`);
  if (f.currency) parts.push(Prisma.sql`e."currency" = ${f.currency.toUpperCase()}`);
  if (f.payment) parts.push(f.payment === "none" ? Prisma.sql`e."paymentMethodId" IS NULL` : isUuid(f.payment) ? Prisma.sql`e."paymentMethodId" = ${f.payment}` : Prisma.sql`e."paymentType" = ${f.payment}`);
  if (f.reimbursement) parts.push(Prisma.sql`e."reimbursementStatus" = ${f.reimbursement}::"ReimbursementStatus"`);
  if (f.costCenter) parts.push(Prisma.sql`e."costCenterId" = ${f.costCenter}`);
  if (f.personal === "1") parts.push(Prisma.sql`e."isPersonal" = true`);
  if (f.personal === "0") parts.push(Prisma.sql`e."isPersonal" = false`);
  return Prisma.join(parts, " AND ");
}

/** Prisma where for model queries (same semantics as scopeSql). */
export function scopeWhere(ctx: Ctx, f: AnalyticsFilters = {}, range?: Range): Prisma.ExpenseWhereInput {
  return {
    organizationId: ctx.orgId,
    deletedAt: null,
    ...(ctx.can("expense:read:all") ? {} : { ownerId: ctx.userId }),
    ...(range ? { transactionDate: { gte: range.from, lt: range.to } } : {}),
    ...(f.category ? { OR: [{ categoryId: f.category }, { subcategoryId: f.category }] } : {}),
    ...(f.supplier ? { merchantId: f.supplier } : {}),
    ...(f.project ? { projectId: f.project } : {}),
    ...(f.user ? { ownerId: f.user } : {}),
    ...(f.country ? { country: f.country.toUpperCase() } : {}),
    ...(f.currency ? { currency: f.currency.toUpperCase() } : {}),
    ...(f.payment ? (f.payment === "none" ? { paymentMethodId: null } : isUuid(f.payment) ? { paymentMethodId: f.payment } : { paymentType: f.payment }) : {}),
    ...(f.reimbursement ? { reimbursementStatus: f.reimbursement } : {}),
    ...(f.costCenter ? { costCenterId: f.costCenter } : {}),
    ...(f.personal ? { isPersonal: f.personal === "1" } : {}),
  };
}

/** Decimal → canonical string (2dp is enough for display aggregation; values are already rounded). */
export const s = (v: unknown): string => (v == null ? "0" : typeof v === "object" && "toFixed" in (v as object) ? (v as { toFixed: (n: number) => string }).toFixed(2) : String(v));
