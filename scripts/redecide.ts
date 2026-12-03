/**
 * Re-runs the automation engine on non-validated expenses (e.g. after deploying Smart Autopilot,
 * for expenses analysed before the engine existed). Never touches validated expenses.
 * Usage: pnpm tsx --conditions react-server scripts/redecide.ts [orgId]
 */
import { db } from "../src/server/db";
import { decideExpense } from "../src/server/automation/pipeline";

async function main() {
  const orgId = process.argv[2];
  const list = await db.expense.findMany({ where: { deletedAt: null, status: { not: "VALIDATED" }, ...(orgId ? { organizationId: orgId } : {}) }, select: { id: true, organizationId: true } });
  const tally: Record<string, number> = {};
  for (const e of list) {
    const { result } = await decideExpense(e.organizationId, e.id, { notify: false });
    tally[result.decision] = (tally[result.decision] ?? 0) + 1;
  }
  console.log(`${list.length} dépense(s) réévaluée(s)`, tally);
}
main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
