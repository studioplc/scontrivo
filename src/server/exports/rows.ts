import "server-only";
import { db } from "../db";
import { expenseRef } from "../expenses/service";
import { currencyDecimals, dec } from "@/lib/money";
import type { Prisma } from "@/generated/prisma/client";
import type { ExportColumnKey } from "./columns";

export const MAX_EXPORT_ROWS = 20_000;

export const exportInclude = {
  category: { select: { name: true, accountCode: true } },
  subcategory: { select: { name: true } },
  project: { select: { name: true } },
  costCenter: { select: { name: true } },
  owner: { select: { name: true, email: true } },
  paymentMethod: { select: { label: true } },
  documents: {
    where: { isPrimary: true },
    select: { id: true, originalFilename: true, mimeType: true, storageKey: true, optimizedKey: true },
  },
} satisfies Prisma.ExpenseInclude;

export type ExportExpense = Prisma.ExpenseGetPayload<{ include: typeof exportInclude }>;

export async function loadExportExpenses(where: Prisma.ExpenseWhereInput) {
  return db.expense.findMany({ where, include: exportInclude, orderBy: [{ transactionDate: "asc" }, { number: "asc" }], take: MAX_EXPORT_ROWS });
}

const ext = (mime: string, name: string) => {
  const m = name.match(/\.([a-z0-9]{2,5})$/i);
  if (m) return m[1].toLowerCase();
  return mime === "application/pdf" ? "pdf" : mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : mime.includes("heic") ? "heic" : "jpg";
};
const slug = (s: string | null | undefined) => (s ?? "UNKNOWN").normalize("NFKD").replace(/[^\w]+/g, "-").replace(/^-|-$/g, "").toUpperCase().slice(0, 30) || "UNKNOWN";

/** Consistent receipt file name: 2026-12-03_UBER_HKD-185.00_EXP-001245.jpg */
export function receiptFileName(e: Pick<ExportExpense, "transactionDate" | "merchantName" | "currency" | "total" | "number">, doc: { mimeType: string; originalFilename: string }, suffix = "") {
  const amt = dec(e.total.toString()).toFixed(currencyDecimals(e.currency));
  return `${e.transactionDate.toISOString().slice(0, 10)}_${slug(e.merchantName)}_${e.currency}-${amt}_${expenseRef(e.number)}${suffix}.${ext(doc.mimeType, doc.originalFilename)}`;
}

export type CellValue = string | number | null;

/** Column value; numbers kept as decimal strings for CSV/JSON, converted to numbers only for XLSX cells. */
export function cell(e: ExportExpense, key: ExportColumnKey): CellValue {
  const doc = e.documents[0];
  switch (key) {
    case "ref": return expenseRef(e.number);
    case "date": return e.transactionDate.toISOString().slice(0, 10);
    case "supplier": return e.merchantName;
    case "invoiceNumber": return e.invoiceNumber ?? e.receiptNumber;
    case "description": return e.description;
    case "category": return e.category?.name ?? null;
    case "subcategory": return e.subcategory?.name ?? null;
    case "accountCode": return e.accountCode ?? e.category?.accountCode ?? null;
    case "originalAmount": return dec(e.total.toString()).toFixed(currencyDecimals(e.currency));
    case "originalCurrency": return e.currency;
    case "fxRate": return e.fxRate ? dec(e.fxRate.toString()).toDecimalPlaces(8).toString() : null;
    case "fxRateDate": return e.fxRateDate?.toISOString().slice(0, 10) ?? null;
    case "baseAmount": return dec(e.baseAmount.toString()).toFixed(currencyDecimals(e.baseCurrency));
    case "taxes": return e.taxTotal ? dec(e.taxTotal.toString()).toFixed(currencyDecimals(e.currency)) : null;
    case "paymentMethod": return e.paymentMethod?.label ?? e.paymentType;
    case "project": return e.project?.name ?? null;
    case "costCenter": return e.costCenter?.name ?? null;
    case "employee": return e.owner.name;
    case "reimbursementStatus": return e.reimbursementStatus;
    case "status": return e.status;
    case "personal": return e.isPersonal ? "oui" : "non";
    case "receiptFile": return doc ? receiptFileName(e, doc) : null;
  }
}

export const NUMERIC_COLUMNS = new Set<ExportColumnKey>(["originalAmount", "baseAmount", "taxes", "fxRate"]);
