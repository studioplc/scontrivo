"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requireContext } from "@/server/tenancy";
import { action } from "@/server/api";
import { audit } from "@/server/audit";
import { db } from "@/server/db";
import { createDraftReport } from "@/server/assistant/reports";

const Confirm = z.object({ title: z.string().trim().min(1).max(120), expenseIds: z.array(z.string().uuid()).min(1).max(200) });

/** Executes an assistant proposal only after the user explicitly confirmed the card. */
export async function confirmReportProposal(input: z.infer<typeof Confirm>) {
  return action(async () => {
    const ctx = await requireContext();
    const data = Confirm.parse(input);
    const res = await createDraftReport(ctx, data);
    await audit({ orgId: ctx.orgId, userId: ctx.userId, action: "report.create", entityType: "ExpenseReport", entityId: res.id, metadata: { source: "assistant", count: res.count } });
    revalidatePath("/reports");
    return res;
  }, "Brouillon de note de frais créé");
}

export async function clearConversation(conversationId: string) {
  return action(async () => {
    const ctx = await requireContext();
    const id = z.string().uuid().parse(conversationId);
    await db.assistantMessage.deleteMany({ where: { conversationId: id, userId: ctx.userId, organizationId: ctx.orgId } });
  });
}
