import { requirePageContext } from "@/server/tenancy";
import { db } from "@/server/db";
import { availableExpenses } from "@/server/reports/service";
import { PageHeader } from "@/components/ui/misc";
import { toPickable } from "@/components/reports/pickable";
import { NewReportForm } from "./new-report-form";

export const metadata = { title: "Nouvelle note de frais" };

export default async function NewReportPage({ searchParams }: { searchParams: Promise<{ ids?: string }> }) {
  const ctx = await requirePageContext("expense:write:own");
  const sp = await searchParams;
  const [expenses, projects] = await Promise.all([
    availableExpenses(ctx),
    db.project.findMany({ where: { organizationId: ctx.orgId, archived: false }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  const preselected = (sp.ids ?? "").split(",").filter((id) => expenses.some((e) => e.id === id));
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Nouvelle note de frais" description="Choisissez vous-même les dépenses, ou laissez-nous regrouper toutes celles d’une période." />
      <NewReportForm expenses={expenses.map(toPickable)} projects={projects} baseCurrency={ctx.org.baseCurrency} preselected={preselected} />
    </div>
  );
}
