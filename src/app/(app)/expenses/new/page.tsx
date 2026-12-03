import { db } from "@/server/db";
import { requirePageContext } from "@/server/tenancy";
import { PageHeader } from "@/components/ui/misc";
import { NewExpenseForm } from "./new-expense-form";

export const metadata = { title: "Nouvelle dépense" };

export default async function NewExpensePage() {
  const ctx = await requirePageContext("expense:write:own");
  const [categories, settings] = await Promise.all([
    db.category.findMany({ where: { organizationId: ctx.orgId, archived: false, parentId: null }, orderBy: { sortOrder: "asc" }, select: { id: true, name: true } }),
    db.organizationSettings.findUnique({ where: { organizationId: ctx.orgId }, select: { favoriteCurrencies: true } }),
  ]);
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Nouvelle dépense" description="Saisissez une dépense sans justificatif. Vous pourrez joindre un document ensuite." />
      <NewExpenseForm categories={categories} baseCurrency={ctx.org.baseCurrency} favorites={settings?.favoriteCurrencies ?? []} />
    </div>
  );
}
