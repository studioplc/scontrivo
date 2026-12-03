"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireContext } from "@/server/tenancy";
import { action } from "@/server/api";
import {
  addExpensesToReport, addReportComment, createReport, deleteDraftReport, recordReimbursement,
  removeExpenseFromReport, transitionReport, updateReportDetails, type Transition,
} from "@/server/reports/service";
import { emailReport } from "@/server/reports/outputs";

const uuid = z.string().uuid();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const CreateInput = z.object({
  title: z.string().trim().min(1, "Le titre est obligatoire").max(160),
  periodStart: date.nullish(),
  periodEnd: date.nullish(),
  projectId: uuid.nullish(),
  comments: z.string().max(2000).nullish(),
  expenseIds: z.array(uuid).max(1000).default([]),
  mode: z.enum(["manual", "period"]).default("manual"),
});

export async function createReportAction(input: z.input<typeof CreateInput>) {
  return action(async () => {
    const ctx = await requireContext("expense:write:own");
    const v = CreateInput.parse(input);
    if (v.mode === "manual" && !v.expenseIds.length) throw new Error("Sélectionnez au moins une dépense");
    const r = await createReport(ctx, { ...v, autoByPeriod: v.mode === "period" });
    revalidatePath("/reports");
    return { id: r.id };
  });
}

export async function addExpensesAction(reportId: string, expenseIds: string[]) {
  return action(async () => {
    const ctx = await requireContext("expense:write:own");
    const res = await addExpensesToReport(ctx, uuid.parse(reportId), z.array(uuid).max(1000).parse(expenseIds));
    revalidatePath(`/reports/${reportId}`);
    return res;
  });
}

export async function removeExpenseAction(reportId: string, expenseId: string) {
  return action(async () => {
    const ctx = await requireContext("expense:write:own");
    await removeExpenseFromReport(ctx, uuid.parse(reportId), uuid.parse(expenseId));
    revalidatePath(`/reports/${reportId}`);
  }, "Retirée de la note de frais");
}

export async function updateReportAction(reportId: string, input: { title?: string; comments?: string | null }) {
  return action(async () => {
    const ctx = await requireContext("expense:write:own");
    await updateReportDetails(ctx, uuid.parse(reportId), z.object({ title: z.string().trim().min(1).max(160).optional(), comments: z.string().max(2000).nullish() }).parse(input));
    revalidatePath(`/reports/${reportId}`);
  }, "Enregistré");
}

const TRANSITIONS = ["submit", "start_review", "approve", "reject", "request_correction", "mark_paid", "reopen"] as const;
const MESSAGES: Record<Transition, string> = {
  submit: "Note de frais soumise pour approbation", start_review: "Validation commencée", approve: "Note de frais approuvée", reject: "Note de frais refusée",
  request_correction: "Renvoyée au collaborateur pour correction", mark_paid: "Marquée comme payée", reopen: "Note de frais rouverte en brouillon",
};

export async function transitionAction(reportId: string, t: Transition, note?: string | null) {
  return action(async () => {
    const ctx = await requireContext();
    const tr = z.enum(TRANSITIONS).parse(t);
    await transitionReport(ctx, uuid.parse(reportId), tr, note ? z.string().max(1000).parse(note) : null);
    revalidatePath(`/reports/${reportId}`);
    revalidatePath("/reports");
  }, MESSAGES[t]);
}

export async function recordPaymentAction(reportId: string, input: { amount: string; paidAt: string; reference?: string | null }) {
  return action(async () => {
    const ctx = await requireContext("report:pay");
    const v = z.object({ amount: z.string().regex(/^\d+(\.\d{1,4})?$/, "Saisissez un montant valide, par ex. 1250,00"), paidAt: date, reference: z.string().max(120).nullish() }).parse(input);
    await recordReimbursement(ctx, uuid.parse(reportId), v);
    revalidatePath(`/reports/${reportId}`);
  }, "Paiement enregistré");
}

export async function commentAction(reportId: string, note: string) {
  return action(async () => {
    const ctx = await requireContext();
    await addReportComment(ctx, uuid.parse(reportId), z.string().max(2000).parse(note));
    revalidatePath(`/reports/${reportId}`);
  }, "Commentaire ajouté");
}

export async function deleteReportAction(reportId: string) {
  return action(async () => {
    const ctx = await requireContext("expense:write:own");
    await deleteDraftReport(ctx, uuid.parse(reportId));
    revalidatePath("/reports");
  }, "Brouillon supprimé");
}

export async function emailReportAction(reportId: string, to: string, message?: string) {
  return action(async () => {
    const ctx = await requireContext();
    await emailReport(ctx, uuid.parse(reportId), to.trim(), message?.slice(0, 2000));
  }, "Note de frais envoyée");
}
