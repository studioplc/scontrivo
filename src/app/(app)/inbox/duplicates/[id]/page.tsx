import { notFound } from "next/navigation";
import { db } from "@/server/db";
import { requirePageContext } from "@/server/tenancy";
import { PageHeader } from "@/components/ui/misc";
import { DuplicateCompare } from "@/components/inbox/duplicate-compare";

export const metadata = { title: "Comparer les doublons" };

export default async function DuplicatePage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requirePageContext();
  const { id } = await params;
  const c = await db.duplicateCandidate.findFirst({ where: { id, organizationId: ctx.orgId } });
  if (!c) notFound();
  const expenses = await db.expense.findMany({
    where: { id: { in: [c.expenseAId, c.expenseBId] }, organizationId: ctx.orgId },
    include: { documents: { where: { isPrimary: true }, take: 1 }, category: true, owner: { select: { name: true } } },
  });
  if (expenses.length < 2) notFound();
  if (!ctx.can("expense:read:all") && expenses.some((e) => e.ownerId !== ctx.userId)) notFound();
  const view = expenses.map((e) => ({
    id: e.id, number: e.number, merchant: e.merchantName, date: e.transactionDate.toISOString(), total: e.total.toString(), currency: e.currency, invoiceNumber: e.invoiceNumber,
    status: e.status, category: e.category?.name ?? null, owner: e.owner.name, createdAt: e.createdAt.toISOString(), docId: e.documents[0]?.id ?? null, docMime: e.documents[0]?.mimeType ?? null, sha: e.documents[0]?.sha256 ?? null,
  }));
  return (
    <>
      <PageHeader title="Doublon possible" description={`Correspondance ${c.kind === "EXACT" ? "exacte" : c.kind === "PROBABLE" ? "probable" : "similaire"} · ${c.reasons.join(" · ")}. Rien n’est supprimé sans votre confirmation.`} />
      <DuplicateCompare candidateId={c.id} resolved={c.resolution !== "OPEN"} items={view} />
    </>
  );
}
