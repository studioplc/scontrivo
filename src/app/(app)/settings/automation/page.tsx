import { requirePageContext } from "@/server/tenancy";
import { db } from "@/server/db";
import { PageHeader } from "@/components/ui/misc";
import { AutomationPerformance, AutomationSettingsForm } from "@/components/settings/automation";
import { automationStats } from "@/server/automation/stats";

export const metadata = { title: "Traitement & automatisation" };

export default async function AutomationPage() {
  const ctx = await requirePageContext();
  const s = await db.organizationSettings.upsert({ where: { organizationId: ctx.orgId }, create: { organizationId: ctx.orgId }, update: {} });
  const [categories, merchants, stats] = await Promise.all([
    db.category.findMany({ where: { organizationId: ctx.orgId, archived: false, parentId: null }, orderBy: { sortOrder: "asc" }, select: { id: true, name: true, color: true } }),
    db.merchant.findMany({ where: { organizationId: ctx.orgId, mergedIntoId: null }, orderBy: { name: "asc" }, select: { id: true, name: true }, take: 500 }),
    automationStats(ctx.orgId),
  ]);
  return (
    <>
      <PageHeader title="Traitement & automatisation" description="Photographiez, puis oubliez : choisissez jusqu’où DolceBazar traite vos justificatifs sans vous." />
      <div className="space-y-6">
        <AutomationPerformance s={stats} />
        <AutomationSettingsForm
          canEdit={ctx.can("settings:org")}
          baseCurrency={ctx.org.baseCurrency}
          categories={categories}
          merchants={merchants}
          initial={{
            processingMode: s.processingMode, autoAnalyze: s.autoAnalyze, autoCategorize: s.autoCategorize, autoConvert: s.autoConvert, duplicateDetection: s.duplicateDetection, autoRetry: s.autoRetry,
            autoValidateScore: s.autoValidateScore, reviewScore: s.reviewScore, reviewAboveAmount: s.reviewAboveAmount?.toString() ?? null,
            reviewCategoryIds: s.reviewCategoryIds, reviewMerchantIds: s.reviewMerchantIds, reviewCreditNotes: s.reviewCreditNotes,
          }}
        />
      </div>
    </>
  );
}
