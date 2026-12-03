import "server-only";
import { db } from "../db";
import type { Ctx } from "../tenancy";
import type { Prisma } from "@/generated/prisma/client";
import { parseSearchQuery, type ParsedSearch } from "./parse";
import { expenseRef, reportRef } from "../expenses/service";

/** Turns a parsed query into an Expense where-clause (tenant scope applied). Reused by /expenses and the assistant. */
export function searchWhere(ctx: Ctx, p: ParsedSearch): Prisma.ExpenseWhereInput {
  const and: Prisma.ExpenseWhereInput[] = [{ organizationId: ctx.orgId, deletedAt: null }];
  if (!ctx.can("expense:read:all")) and.push({ ownerId: ctx.userId });
  if (p.from) and.push({ transactionDate: { gte: new Date(`${p.from}T00:00:00Z`) } });
  if (p.to) and.push({ transactionDate: { lte: new Date(`${p.to}T00:00:00Z`) } });
  // Amounts in the base currency compare on baseAmount; in another currency on the original total.
  const onOriginal = p.amountCurrency && p.amountCurrency !== ctx.org.baseCurrency;
  if (p.min) and.push(onOriginal ? { total: { gte: p.min }, currency: p.amountCurrency } : { baseAmount: { gte: p.min } });
  if (p.max) and.push(onOriginal ? { total: { lte: p.max }, currency: p.amountCurrency } : { baseAmount: { lte: p.max } });
  if (p.currency) and.push({ currency: p.currency });
  if (p.reimbursement === "unreimbursed") and.push({ reimbursementStatus: { in: ["PENDING", "IN_REPORT", "APPROVED", "PARTIALLY_PAID"] } });
  if (p.reimbursement === "reimbursed") and.push({ reimbursementStatus: "PAID" });
  if (p.noReceipt) and.push({ documents: { none: {} } });
  if (p.status) and.push({ status: p.status });
  if (p.personal) and.push({ isPersonal: true });
  if (p.documentKind === "invoice") and.push({ OR: [{ documentType: { in: ["invoice", "tax_invoice", "subscription_invoice", "software_invoice"] } }, { invoiceNumber: { not: null } }] });
  if (p.documentKind === "receipt") and.push({ documentType: { in: ["receipt", "restaurant_bill", "taxi_receipt"] } });
  for (const t of p.text) {
    const like = { contains: t, mode: "insensitive" as const };
    and.push({
      OR: [
        { searchText: like },
        { merchantName: like },
        { invoiceNumber: like },
        { description: like },
        { notes: like },
        { country: t.length === 2 ? { equals: t.toUpperCase() } : undefined },
        { merchant: { OR: [{ name: like }, { address: like }, { legalName: like }] } },
        { category: { name: like } },
        { subcategory: { name: like } },
        { project: { name: like } },
        { owner: { name: like } },
        { lineItems: { some: { description: like } } },
        { documents: { some: { OR: [{ originalFilename: like }, { gmailMessage: { OR: [{ fromAddress: like }, { subject: like }] } }] } } },
        ...(/^exp-?\d+$/i.test(t) ? [{ number: Number(t.replace(/\D/g, "")) }] : []),
      ].filter((c) => Object.values(c)[0] !== undefined) as Prisma.ExpenseWhereInput[],
    });
  }
  return { AND: and };
}

const REPORT_STATUS_LABEL: Record<string, string> = { DRAFT: "brouillon", SUBMITTED: "soumise", UNDER_REVIEW: "en cours de vérification", APPROVED: "approuvée", REJECTED: "refusée", PAID: "payée" };

export type SearchHit = { type: "expense" | "supplier" | "report"; id: string; title: string; subtitle: string; amount?: string; currency?: string; date?: string; href: string };

export async function universalSearch(ctx: Ctx, q: string): Promise<SearchHit[]> {
  const parsed = parseSearchQuery(q);
  const expenses = await db.expense.findMany({
    where: searchWhere(ctx, parsed),
    orderBy: { transactionDate: "desc" },
    take: 8,
    include: { category: { select: { name: true } } },
  });
  const hits: SearchHit[] = expenses.map((e) => ({
    type: "expense",
    id: e.id,
    title: e.merchantName ?? e.description ?? expenseRef(e.number),
    subtitle: [expenseRef(e.number), e.category?.name, e.invoiceNumber ? `#${e.invoiceNumber}` : null].filter(Boolean).join(" · "),
    amount: e.total.toFixed(2),
    currency: e.currency,
    date: e.transactionDate.toISOString().slice(0, 10),
    href: `/expenses/${e.id}`,
  }));
  const raw = q.trim();
  if (raw.length >= 2) {
    const suppliers = await db.merchant.findMany({
      where: { organizationId: ctx.orgId, mergedIntoId: null, OR: [{ name: { contains: raw, mode: "insensitive" } }, { aliases: { some: { alias: { contains: raw, mode: "insensitive" } } } }] },
      take: 4,
      include: { _count: { select: { expenses: true } } },
    });
    hits.push(...suppliers.map((m) => ({ type: "supplier" as const, id: m.id, title: m.name, subtitle: `Fournisseur · ${m._count.expenses} dépense${m._count.expenses > 1 ? "s" : ""}`, href: `/suppliers/${m.id}` })));
    const reports = await db.expenseReport.findMany({
      where: { organizationId: ctx.orgId, ...(ctx.can("expense:read:all") ? {} : { ownerId: ctx.userId }), OR: [{ title: { contains: raw, mode: "insensitive" } }, ...(/^rpt-?\d+$/i.test(raw) ? [{ number: Number(raw.replace(/\D/g, "")) }] : [])] },
      take: 3,
    });
    hits.push(...reports.map((r) => ({ type: "report" as const, id: r.id, title: r.title, subtitle: `${reportRef(r.number)} · ${REPORT_STATUS_LABEL[r.status] ?? r.status.toLowerCase().replace("_", " ")}`, amount: r.total.toFixed(2), currency: r.currency, href: `/reports/${r.id}` })));
  }
  return hits;
}
