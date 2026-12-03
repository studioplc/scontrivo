"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireContext } from "@/server/tenancy";
import { action } from "@/server/api";
import { db } from "@/server/db";
import { audit } from "@/server/audit";

const BudgetInput = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(1).max(80),
  categoryId: z.string().uuid().nullable().optional(),
  projectId: z.string().uuid().nullable().optional(),
  period: z.enum(["monthly", "quarterly", "yearly"]),
  amount: z.string().regex(/^\d+(\.\d{1,2})?$/, "Saisissez un montant valide"),
  alertAtPercent: z.coerce.number().int().min(1).max(200).default(80),
});

export async function saveBudget(input: z.input<typeof BudgetInput>) {
  return action(async () => {
    const ctx = await requireContext("categories:manage");
    const b = BudgetInput.parse(input);
    // Referenced category / project must belong to this org.
    if (b.categoryId) await db.category.findFirstOrThrow({ where: { id: b.categoryId, organizationId: ctx.orgId } });
    if (b.projectId) await db.project.findFirstOrThrow({ where: { id: b.projectId, organizationId: ctx.orgId } });
    const data = { name: b.name, categoryId: b.categoryId ?? null, projectId: b.projectId ?? null, period: b.period, amount: b.amount, alertAtPercent: b.alertAtPercent, currency: ctx.org.baseCurrency };
    const saved = b.id
      ? await db.budget.update({ where: { id: (await db.budget.findFirstOrThrow({ where: { id: b.id, organizationId: ctx.orgId } })).id }, data })
      : await db.budget.create({ data: { ...data, organizationId: ctx.orgId } });
    await audit({ orgId: ctx.orgId, userId: ctx.userId, action: b.id ? "budget.updated" : "budget.created", entityType: "Budget", entityId: saved.id });
    revalidatePath("/analytics");
  }, "Budget enregistré");
}

export async function deleteBudget(id: string) {
  return action(async () => {
    const ctx = await requireContext("categories:manage");
    await db.budget.deleteMany({ where: { id: z.string().uuid().parse(id), organizationId: ctx.orgId } });
    await audit({ orgId: ctx.orgId, userId: ctx.userId, action: "budget.deleted", entityType: "Budget", entityId: id });
    revalidatePath("/analytics");
  }, "Budget supprimé");
}
