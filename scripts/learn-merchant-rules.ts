/**
 * Supplier recognition backfill: builds the learned "supplier → category" rules from the corrections and manual
 * validations already recorded. Idempotent; never touches a rule written by the user or a learned rule switched off.
 * Usage: pnpm tsx --conditions=react-server --env-file=.env scripts/learn-merchant-rules.ts [--dry-run]
 */
import { db } from "../src/server/db";
import { learnMerchantCategory } from "../src/server/expenses/rules";

async function main() {
  // suppliers with at least one human-set category
  const rows = await db.expense.findMany({
    where: { deletedAt: null, merchantId: { not: null }, categoryId: { not: null }, OR: [{ classificationSource: "manual" }, { validationStatus: "MANUALLY_VALIDATED" }] },
    select: { organizationId: true, merchantId: true },
    distinct: ["organizationId", "merchantId"],
  });
  const tally: Record<string, number> = {};
  for (const r of rows) {
    const outcome = await learnMerchantCategory(r.organizationId, r.merchantId);
    tally[outcome] = (tally[outcome] ?? 0) + 1;
  }
  console.log(`${rows.length} fournisseur(s) examiné(s) · ${tally.created ?? 0} règle(s) créée(s) · ${tally.updated ?? 0} mise(s) à jour · ${tally.removed ?? 0} retirée(s) (ambiguës) · ${tally.unchanged ?? 0} inchangée(s) · ${tally.skipped ?? 0} ignorée(s) (règle manuelle ou désactivée)`);
}
main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
