import "server-only";
import { db } from "../db";
import { dec } from "@/lib/money";
import { hammingHex } from "../documents/image";
import type { DuplicateKind } from "@/generated/prisma/enums";

/**
 * Multi-criteria duplicate scoring. Never deletes anything — only creates candidates for human review.
 * Signals: SHA-256, perceptual hash, invoice number, merchant, date, amount+currency, Gmail message id.
 */
export async function detectDuplicates(orgId: string, expenseId: string) {
  const e = await db.expense.findUniqueOrThrow({ where: { id: expenseId }, include: { documents: true } });
  const from = new Date(e.transactionDate.getTime() - 5 * 86400_000);
  const to = new Date(e.transactionDate.getTime() + 5 * 86400_000);
  const candidates = await db.expense.findMany({
    where: {
      organizationId: orgId,
      id: { not: e.id },
      deletedAt: null,
      OR: [
        { transactionDate: { gte: from, lte: to }, currency: e.currency },
        ...(e.invoiceNumber ? [{ invoiceNumber: e.invoiceNumber }] : []),
        { documents: { some: { sha256: { in: e.documents.map((d) => d.sha256) } } } },
      ],
    },
    include: { documents: true },
    take: 50,
  });

  const found: { id: string; kind: DuplicateKind; score: number; reasons: string[] }[] = [];
  for (const c of candidates) {
    const reasons: string[] = [];
    let score = 0;
    const shaA = new Set(e.documents.map((d) => d.sha256));
    if (c.documents.some((d) => shaA.has(d.sha256))) { reasons.push("Fichier identique (SHA-256)"); score += 1; }
    const ph = e.documents.map((d) => d.perceptualHash).filter(Boolean) as string[];
    if (c.documents.some((d) => d.perceptualHash && ph.some((p) => hammingHex(p, d.perceptualHash!) <= 6))) { reasons.push("Image visuellement quasi identique"); score += 0.5; }
    if (e.invoiceNumber && c.invoiceNumber && e.invoiceNumber === c.invoiceNumber) { reasons.push("Même numéro de facture"); score += 0.5; }
    if (e.merchantId && e.merchantId === c.merchantId) { reasons.push("Même fournisseur"); score += 0.2; }
    if (dec(e.total.toString()).eq(dec(c.total.toString())) && e.currency === c.currency) { reasons.push("Même montant"); score += 0.25; }
    if (e.transactionDate.getTime() === c.transactionDate.getTime()) { reasons.push("Même date"); score += 0.15; }
    const gA = e.documents.map((d) => d.gmailMessageId).filter(Boolean);
    if (gA.length && c.documents.some((d) => d.gmailMessageId && gA.includes(d.gmailMessageId))) { reasons.push("Même message Gmail"); score += 0.5; }

    const kind: DuplicateKind | null = score >= 1 ? "EXACT" : score >= 0.6 ? "PROBABLE" : score >= 0.45 ? "SIMILAR" : null;
    if (kind) found.push({ id: c.id, kind, score: Math.min(score, 1), reasons });
  }

  for (const f of found) {
    const [a, b] = [e.id, f.id].sort();
    await db.duplicateCandidate.upsert({
      where: { expenseAId_expenseBId: { expenseAId: a, expenseBId: b } },
      create: { organizationId: orgId, expenseAId: a, expenseBId: b, kind: f.kind, score: f.score.toFixed(3), reasons: f.reasons },
      update: { kind: f.kind, score: f.score.toFixed(3), reasons: f.reasons },
    });
  }
  return found;
}
