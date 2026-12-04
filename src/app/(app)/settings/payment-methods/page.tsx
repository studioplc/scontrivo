import { requirePageContext } from "@/server/tenancy";
import { db } from "@/server/db";
import { PageHeader } from "@/components/ui/misc";
import { PaymentMethodsManager, type PmRow } from "@/components/settings/payment-methods";
import { pastByCardWhere } from "@/server/payment-methods";

export const metadata = { title: "Moyens de paiement" };

export default async function PaymentMethodsPage() {
  const ctx = await requirePageContext();
  const since = new Date(Date.now() - 90 * 86_400_000);
  const [org, member, methods] = await Promise.all([
    db.organization.findUniqueOrThrow({ where: { id: ctx.orgId }, select: { baseCurrency: true } }),
    db.organizationMember.findUnique({ where: { organizationId_userId: { organizationId: ctx.orgId, userId: ctx.userId } }, select: { defaultPaymentMethodId: true } }),
    db.paymentMethod.findMany({ where: { organizationId: ctx.orgId, OR: [{ ownerId: null }, { ownerId: ctx.userId }] }, orderBy: [{ archived: "asc" }, { label: "asc" }] }),
  ]);
  // usage over 90 days: the member's own expenses (shared methods are used by everyone; the page stays personal)
  const usage = await db.expense.groupBy({
    by: ["paymentMethodId"],
    where: { organizationId: ctx.orgId, ownerId: ctx.userId, deletedAt: null, transactionDate: { gte: since }, paymentMethodId: { in: methods.map((m) => m.id) } },
    _count: true,
    _sum: { baseAmount: true },
  });
  const pending = await Promise.all(methods.map((m) => (m.last4 && !m.archived ? db.expense.count({ where: pastByCardWhere(m) }) : 0)));

  const rows: PmRow[] = methods.map((m, i) => {
    const u = usage.find((x) => x.paymentMethodId === m.id);
    return {
      id: m.id, label: m.label, type: m.type, network: m.network, last4: m.last4, isCompanyPaid: m.isCompanyPaid, color: m.color, archived: m.archived,
      scope: m.ownerId ? "personal" : "shared",
      isDefault: member?.defaultPaymentMethodId === m.id,
      count90: u?._count ?? 0,
      total90: u?._sum.baseAmount?.toString() ?? "0",
      pendingPast: pending[i],
    };
  });
  return (
    <>
      <PageHeader title="Moyens de paiement" description="Vos cartes, espèces et portefeuilles. DolceBazar les reconnaît sur les reçus pour classer vos dépenses et alimenter filtres et analyses." />
      <PaymentMethodsManager rows={rows} canManageShared={ctx.can("categories:manage")} currency={org.baseCurrency} />
    </>
  );
}
