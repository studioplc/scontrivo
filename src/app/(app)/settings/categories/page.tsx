import { requirePageContext } from "@/server/tenancy";
import { db } from "@/server/db";
import { PageHeader } from "@/components/ui/misc";
import { CategoriesManager } from "@/components/settings/categories";

export const metadata = { title: "Catégories et règles" };

export default async function CategoriesPage() {
  const ctx = await requirePageContext();
  const orgId = ctx.orgId;
  const [cats, rules, projects, costCenters, tags, pms] = await Promise.all([
    db.category.findMany({ where: { organizationId: orgId }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], include: { _count: { select: { expenses: true, subExpenses: true } } } }),
    db.classificationRule.findMany({ where: { organizationId: orgId }, orderBy: [{ isLearned: "asc" }, { priority: "asc" }, { createdAt: "asc" }] }),
    db.project.findMany({ where: { organizationId: orgId }, orderBy: { name: "asc" } }),
    db.costCenter.findMany({ where: { organizationId: orgId }, orderBy: { name: "asc" } }),
    db.tag.findMany({ where: { organizationId: orgId }, orderBy: { name: "asc" } }),
    db.paymentMethod.findMany({ where: { organizationId: orgId }, orderBy: { label: "asc" } }),
  ]);
  return (
    <>
      <PageHeader title="Catégories et règles" description="Comment les dépenses sont classées — d’abord par vos règles, puis par les corrections apprises, enfin par l’IA." />
      <CategoriesManager
        canEdit={ctx.can("categories:manage")}
        categories={cats.map((c) => ({ id: c.id, parentId: c.parentId, name: c.name, icon: c.icon, color: c.color, accountCode: c.accountCode, reimbursable: c.reimbursable, taxRule: c.taxRule, archived: c.archived, count: c._count.expenses + c._count.subExpenses }))}
        rules={rules.map((r) => ({ id: r.id, name: r.name, field: r.field, value: r.value, priority: r.priority, isActive: r.isActive, isLearned: r.isLearned, categoryId: r.categoryId, projectId: r.projectId, isPersonal: r.isPersonal, tagIds: r.tagIds, timesApplied: r.timesApplied }))}
        projects={projects.map((p) => ({ id: p.id, name: p.name, code: p.code, color: p.color, archived: p.archived }))}
        costCenters={costCenters.map((c) => ({ id: c.id, name: c.name, code: c.code }))}
        tags={tags.map((t) => ({ id: t.id, name: t.name, color: t.color }))}
        paymentMethods={pms.map((p) => ({ id: p.id, label: p.label, type: p.type, last4: p.last4, isCompanyPaid: p.isCompanyPaid }))}
      />
    </>
  );
}
