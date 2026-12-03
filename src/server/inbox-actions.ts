"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { db } from "./db";
import { requireContext, HttpError, canWriteExpense } from "./tenancy";
import { action } from "./api";
import { resolveAiAccess } from "./ai/usage";
import { audit } from "./audit";
import { enqueueExtraction } from "./jobs/queues";
import { validateExpense } from "./expenses/service";
import { ingestDocument } from "./documents/ingest";
import { storage } from "./storage";
import { deleteWithConsequences, previewDeletion } from "./documents/delete";

const Ids = z.array(z.string().uuid()).min(1).max(200);

async function ownedDocs(ids: string[]) {
  const ctx = await requireContext("expense:write:own");
  const docs = await db.document.findMany({ where: { id: { in: ids }, organizationId: ctx.orgId }, include: { expense: true } });
  for (const d of docs) {
    const owner = d.expense?.ownerId ?? d.uploadedById;
    if (!canWriteExpense(ctx, owner ?? "")) throw new HttpError(403, "Vous ne pouvez modifier que vos propres documents");
  }
  return { ctx, docs };
}

export async function analyzeDocuments(ids: string[], force = false) {
  return action(async () => {
    const { ctx, docs } = await ownedDocs(Ids.parse(ids));
    if (!(await resolveAiAccess()).enabled) throw new Error("L'analyse par IA est désactivée sur ce service — saisissez les dépenses manuellement");
    for (const d of docs) if (d.isPrimary && d.status !== "VALIDATED") await enqueueExtraction(ctx.orgId, d.id, { force });
    await audit({ orgId: ctx.orgId, userId: ctx.userId, action: "document.analyze", metadata: { count: docs.length, force } });
    revalidatePath("/inbox");
    return docs.length;
  }, "Analyse lancée");
}

export async function validateDocuments(ids: string[]) {
  return action(async () => {
    const { ctx, docs } = await ownedDocs(Ids.parse(ids));
    let n = 0;
    const errors: string[] = [];
    for (const d of docs) {
      if (!d.expenseId) continue;
      try { await validateExpense(ctx.orgId, ctx.userId, d.expenseId); n++; } catch (e) { errors.push((e as Error).message); }
    }
    revalidatePath("/inbox");
    if (errors.length && !n) throw new Error(errors[0]);
    return n;
  });
}

export async function previewDocumentDeletion(ids: string[]) {
  return action(async () => previewDeletion(await requireContext("expense:write:own"), { documentIds: Ids.parse(ids) }));
}

export async function deleteDocuments(ids: string[], confirmValidated = false) {
  return action(async () => {
    const ctx = await requireContext("expense:write:own");
    const r = await deleteWithConsequences(ctx, { documentIds: Ids.parse(ids) }, { confirmValidated });
    revalidatePath("/inbox");
    revalidatePath("/expenses");
    revalidatePath("/reports", "layout");
    return r.documents;
  }, "Supprimé");
}

/** Merge pages: the first document stays primary; others become additional pages of the same expense. */
export async function mergeDocuments(ids: string[]) {
  return action(async () => {
    const { ctx, docs } = await ownedDocs(Ids.parse(ids));
    if (docs.length < 2) throw new Error("Sélectionnez au moins deux documents à fusionner");
    const ordered = ids.map((id) => docs.find((d) => d.id === id)!).filter(Boolean);
    const primary = ordered[0];
    for (const d of ordered.slice(1)) {
      if (d.expenseId && d.expenseId !== primary.expenseId) {
        if (d.expense?.status === "VALIDATED") throw new Error("Impossible de fusionner une dépense validée");
        await db.expense.update({ where: { id: d.expenseId }, data: { deletedAt: new Date() } });
      }
      await db.document.update({ where: { id: d.id }, data: { isPrimary: false, expenseId: primary.expenseId, status: primary.status, events: { create: { type: "merged", message: `Fusionné dans le document ${primary.id}` } } } });
    }
    await audit({ orgId: ctx.orgId, userId: ctx.userId, action: "document.merge", metadata: { primary: primary.id, ids } });
    revalidatePath("/inbox");
  }, "Documents fusionnés");
}

/** Detach a secondary page back into its own document (re-analysed separately). */
export async function splitDocument(id: string) {
  return action(async () => {
    const { ctx, docs } = await ownedDocs([z.string().uuid().parse(id)]);
    const d = docs[0];
    if (!d) throw new HttpError(404, "Introuvable");
    if (d.isPrimary && d.mimeType === "application/pdf" && d.pageCount > 1) {
      // Split a multi-invoice PDF: one new document per page; the original PDF is kept untouched.
      const { PDFDocument } = await import("pdf-lib");
      const src = await PDFDocument.load(await storage().get(d.storageKey), { ignoreEncryption: true });
      for (let i = 0; i < src.getPageCount(); i++) {
        const out = await PDFDocument.create();
        const [p] = await out.copyPages(src, [i]);
        out.addPage(p);
        await ingestDocument({ orgId: ctx.orgId, userId: ctx.userId, buffer: Buffer.from(await out.save()), filename: d.originalFilename.replace(/\.pdf$/i, `-p${i + 1}.pdf`), source: d.source });
      }
      await db.document.update({ where: { id: d.id }, data: { events: { create: { type: "split", message: `Scindé en ${src.getPageCount()} documents` } } } });
    } else {
      await db.document.update({ where: { id: d.id }, data: { isPrimary: true, expenseId: null, status: "RECEIVED", events: { create: { type: "split", message: "Détaché en document distinct" } } } });
      await enqueueExtraction(ctx.orgId, d.id);
    }
    await audit({ orgId: ctx.orgId, userId: ctx.userId, action: "document.split", entityType: "Document", entityId: d.id });
    revalidatePath("/inbox");
  }, "Document scindé");
}

export async function resolveDuplicate(candidateId: string, resolution: "CONFIRMED_DUPLICATE" | "KEPT_BOTH", removeExpenseId?: string) {
  return action(async () => {
    const ctx = await requireContext("expense:write:own");
    const c = await db.duplicateCandidate.findFirst({ where: { id: z.string().uuid().parse(candidateId), organizationId: ctx.orgId } });
    if (!c) throw new HttpError(404, "Introuvable");
    const pair = await db.expense.findMany({ where: { id: { in: [c.expenseAId, c.expenseBId] }, organizationId: ctx.orgId } });
    for (const e of pair) if (!canWriteExpense(ctx, e.ownerId)) throw new HttpError(403, "Action non autorisée");
    if (resolution === "CONFIRMED_DUPLICATE") {
      const victim = pair.find((e) => e.id === removeExpenseId);
      if (!victim) throw new Error("Choisissez la dépense à écarter");
      if (victim.status === "VALIDATED") throw new Error("La copie validée ne peut pas être écartée — écartez l'autre");
      // Never hard-deletes: soft delete + documents kept attached for audit.
      await db.expense.update({ where: { id: victim.id }, data: { deletedAt: new Date(), revisions: { create: { source: "user", userId: ctx.userId, changes: { deleted: { from: null, to: "Doublon confirmé" } } } } } });
    }
    for (const e of pair) if (e.status === "DUPLICATE_SUSPECTED" && e.id !== removeExpenseId) {
      await db.expense.update({ where: { id: e.id }, data: { status: "NEEDS_REVIEW" } });
      await db.document.updateMany({ where: { expenseId: e.id, status: "DUPLICATE_SUSPECTED" }, data: { status: "NEEDS_REVIEW" } });
    }
    await db.duplicateCandidate.update({ where: { id: c.id }, data: { resolution, resolvedById: ctx.userId, resolvedAt: new Date() } });
    await audit({ orgId: ctx.orgId, userId: ctx.userId, action: "duplicate.resolve", entityType: "DuplicateCandidate", entityId: c.id, metadata: { resolution, removeExpenseId } });
    revalidatePath("/inbox");
  }, resolution === "KEPT_BOTH" ? "Les deux dépenses ont été conservées" : "Doublon écarté");
}
