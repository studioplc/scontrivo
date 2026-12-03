import "server-only";
import { expenseScope, type Ctx } from "../tenancy";
import { periodRange } from "@/components/shell/period";
import type { Prisma } from "@/generated/prisma/client";
import type { AnalysisStatus, ReimbursementStatus } from "@/generated/prisma/enums";

const STATUSES = ["RECEIVED", "PROCESSING", "NEEDS_REVIEW", "READY", "VALIDATED", "DUPLICATE_SUSPECTED", "ERROR"];
const REIMB = ["NOT_REIMBURSABLE", "PENDING", "IN_REPORT", "APPROVED", "PARTIALLY_PAID", "PAID", "REJECTED"];
const isUuid = (s: string) => /^[0-9a-f-]{36}$/i.test(s);

/**
 * Translates expenses-list style URL params into a tenant-scoped Prisma where clause.
 * Params: ids, q, period, from, to, category, status, reimbursement, currency, project, min, max, owner.
 */
export function buildExpenseWhere(ctx: Ctx, sp: URLSearchParams): Prisma.ExpenseWhereInput {
  const and: Prisma.ExpenseWhereInput[] = [expenseScope(ctx)];
  const ids = (sp.get("ids") ?? "").split(",").filter(isUuid);
  if (ids.length) and.push({ id: { in: ids.slice(0, 20000) } });
  const q = sp.get("q")?.trim();
  if (q) and.push({ OR: [{ searchText: { contains: q.toLowerCase() } }, { merchantName: { contains: q, mode: "insensitive" } }, { invoiceNumber: { contains: q, mode: "insensitive" } }] });
  const from = sp.get("from"), to = sp.get("to");
  if (from || to) {
    and.push({ transactionDate: { ...(from ? { gte: new Date(`${from}T00:00:00Z`) } : {}), ...(to ? { lte: new Date(`${to}T00:00:00Z`) } : {}) } });
  } else if (sp.get("period") && !ids.length) {
    const r = periodRange(sp.get("period"));
    and.push({ transactionDate: { gte: r.from, lt: r.to } });
  }
  const cat = sp.get("category");
  if (cat && isUuid(cat)) and.push({ OR: [{ categoryId: cat }, { subcategoryId: cat }] });
  const status = sp.get("status");
  if (status && STATUSES.includes(status)) and.push({ status: status as AnalysisStatus });
  const reimb = sp.get("reimbursement");
  if (reimb && REIMB.includes(reimb)) and.push({ reimbursementStatus: reimb as ReimbursementStatus });
  const cur = sp.get("currency");
  if (cur && /^[A-Z]{3}$/.test(cur)) and.push({ currency: cur });
  const project = sp.get("project");
  if (project && isUuid(project)) and.push({ projectId: project });
  const owner = sp.get("owner");
  if (owner && isUuid(owner)) and.push({ ownerId: owner });
  const min = sp.get("min"), max = sp.get("max");
  if (min && /^\d+(\.\d+)?$/.test(min)) and.push({ baseAmount: { gte: min } });
  if (max && /^\d+(\.\d+)?$/.test(max)) and.push({ baseAmount: { lte: max } });
  return { AND: and };
}
