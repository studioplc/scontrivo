import { requirePageContext } from "@/server/tenancy";
import { db } from "@/server/db";
import { PageHeader } from "@/components/ui/misc";
import { OrganizationForm } from "@/components/settings/organization";

export const metadata = { title: "Organisation" };

export default async function OrganizationPage() {
  const ctx = await requirePageContext("settings:org");
  const [org, s, validatedCount] = await Promise.all([
    db.organization.findUniqueOrThrow({ where: { id: ctx.orgId } }),
    db.organizationSettings.findUnique({ where: { organizationId: ctx.orgId } }),
    db.expense.count({ where: { organizationId: ctx.orgId, status: "VALIDATED", deletedAt: null } }),
  ]);
  const ep = (s?.exportPreferences ?? {}) as { dateFormat?: string; decimalSeparator?: string; includeReceipts?: boolean };
  return (
    <>
      <PageHeader title="Organisation" description="Informations sur la société, devise de référence, exercice fiscal et politiques." />
      <OrganizationForm org={{
        name: org.name, logoUrl: org.logoUrl, address: org.address, country: org.country, companyId: org.companyId, taxInfo: org.taxInfo,
        baseCurrency: org.baseCurrency, timezone: org.timezone, fiscalYearStartMonth: org.fiscalYearStartMonth, reimbursementPolicy: s?.reimbursementPolicy ?? null,
        exportDateFormat: ep.dateFormat ?? "YYYY-MM-DD", exportDecimalSeparator: ep.decimalSeparator ?? ".", exportIncludeReceipts: ep.includeReceipts ?? true, validatedCount,
      }} />
    </>
  );
}
