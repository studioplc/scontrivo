import type { PickableExpense } from "./expense-picker";

export function toPickable(e: {
  id: string; transactionDate: Date; merchantName: string | null; description: string | null; currency: string;
  total: { toString(): string }; baseAmount: { toString(): string }; isPersonal: boolean; isCompanyPaid: boolean; projectId: string | null;
  category: { name: string; color: string } | null; project: { name: string } | null; documents: { id: string; thumbnailKey: string | null }[];
}): PickableExpense {
  return {
    id: e.id, date: e.transactionDate.toISOString(), merchant: e.merchantName, description: e.description, category: e.category?.name ?? null,
    categoryColor: e.category?.color ?? null, project: e.project?.name ?? null, projectId: e.projectId, currency: e.currency, total: e.total.toString(),
    baseAmount: e.baseAmount.toString(), reimbursable: !e.isPersonal && !e.isCompanyPaid, docId: e.documents[0]?.id ?? null, hasThumb: !!e.documents[0]?.thumbnailKey,
  };
}
