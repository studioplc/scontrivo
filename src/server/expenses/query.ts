import "server-only";
import { expenseScope, type Ctx } from "../tenancy";
import { periodRange } from "@/components/shell/period";
import type { Prisma } from "@/generated/prisma/client";
import type { AnalysisStatus, ReimbursementStatus } from "@/generated/prisma/enums";

export type ExpenseSearchParams = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;
const many = (v: string | string[] | undefined) => (v ? (Array.isArray(v) ? v : v.split(",")).filter(Boolean) : []);
const isDate = (s?: string) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);
const isNum = (s?: string) => !!s && /^-?\d+(\.\d+)?$/.test(s);

export const SORTABLE = { date: "transactionDate", amount: "baseAmount", merchant: "merchantName", created: "createdAt", status: "status", number: "number" } as const;

/** Builds a tenant-scoped Prisma where-clause from URL filters (shared by list, exports and drill-downs). */
export function buildExpenseWhere(ctx: Ctx, sp: ExpenseSearchParams, extra?: { parsedText?: Prisma.ExpenseWhereInput }): Prisma.ExpenseWhereInput {
  const and: Prisma.ExpenseWhereInput[] = [expenseScope(ctx)];
  const from = one(sp.from), to = one(sp.to);
  if (isDate(from) || isDate(to)) {
    and.push({ transactionDate: { ...(isDate(from) ? { gte: new Date(`${from}T00:00:00Z`) } : {}), ...(isDate(to) ? { lte: new Date(`${to}T00:00:00Z`) } : {}) } });
  } else if (one(sp.period)) {
    const r = periodRange(one(sp.period));
    and.push({ transactionDate: { gte: r.from, lt: r.to } });
  }
  const cats = many(sp.category);
  if (cats.length) and.push({ OR: [{ categoryId: { in: cats } }, { subcategoryId: { in: cats } }] });
  const sup = many(sp.supplier); if (sup.length) and.push({ merchantId: { in: sup } });
  const proj = many(sp.project); if (proj.length) and.push({ projectId: { in: proj } });
  const usr = many(sp.user); if (usr.length && ctx.can("expense:read:all")) and.push({ ownerId: { in: usr } });
  const cur = many(sp.currency); if (cur.length) and.push({ currency: { in: cur.map((c) => c.toUpperCase()) } });
  const pay = many(sp.payment); if (pay.length) and.push({ OR: [{ paymentType: { in: pay } }, { paymentMethodId: { in: pay } }, ...(pay.includes("none") ? [{ paymentMethodId: null }] : [])] });
  const cc = many(sp.costCenter); if (cc.length) and.push({ costCenterId: { in: cc } });
  const country = many(sp.country); if (country.length) and.push({ country: { in: country } });
  const st = many(sp.status) as AnalysisStatus[]; if (st.length) and.push({ status: { in: st } });
  const rb = many(sp.reimbursement) as ReimbursementStatus[]; if (rb.length) and.push({ reimbursementStatus: { in: rb } });
  const min = one(sp.min)?.replace(",", "."), max = one(sp.max)?.replace(",", ".");
  if (isNum(min) || isNum(max)) and.push({ baseAmount: { ...(isNum(min) ? { gte: min } : {}), ...(isNum(max) ? { lte: max } : {}) } });
  const personal = one(sp.personal); if (personal === "1" || personal === "0") and.push({ isPersonal: personal === "1" });
  const receipt = one(sp.receipt);
  if (receipt === "1") and.push({ documents: { some: {} } });
  if (receipt === "0") and.push({ documents: { none: {} } });
  const tag = many(sp.tag); if (tag.length) and.push({ tags: { some: { tagId: { in: tag } } } });
  if (extra?.parsedText) and.push(extra.parsedText);
  else {
    const q = one(sp.q)?.trim();
    if (q) {
      const terms = q.toLowerCase().split(/\s+/).slice(0, 6);
      for (const t of terms) and.push({ OR: [{ searchText: { contains: t, mode: "insensitive" } }, { merchantName: { contains: t, mode: "insensitive" } }, { invoiceNumber: { contains: t, mode: "insensitive" } }, { category: { name: { contains: t, mode: "insensitive" } } }, { project: { name: { contains: t, mode: "insensitive" } } }] });
    }
  }
  return { AND: and };
}

export function buildOrderBy(sort?: string): Prisma.ExpenseOrderByWithRelationInput[] {
  const parts = (sort || "date:desc").split(",").slice(0, 3);
  const out: Prisma.ExpenseOrderByWithRelationInput[] = [];
  for (const p of parts) {
    const [k, dir] = p.split(":");
    const field = SORTABLE[k as keyof typeof SORTABLE];
    if (field) out.push({ [field]: dir === "asc" ? "asc" : "desc" } as Prisma.ExpenseOrderByWithRelationInput);
  }
  out.push({ number: "desc" });
  return out;
}
