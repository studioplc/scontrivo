/**
 * Operator tool: grant a plan to an organisation without online payment (provider = "manual").
 *   pnpm billing:grant <orgSlug> <free|starter|pro|business> [months=12] [--interval=month|year]
 * "free" removes a manual grant (the organisation falls back to the Free plan).
 * Refuses to overwrite a live Stripe subscription (manage it in Stripe instead).
 * Docker (VPS): docker compose exec worker node_modules/.bin/tsx --conditions=react-server scripts/billing-grant.ts <orgSlug> business 12
 */
import { db } from "@/server/db";
import { CURRENT_PLAN_VERSION, PLAN_IDS, type PlanId } from "@/lib/plans";

async function main() {
  const args = process.argv.slice(2).filter((a) => !a.startsWith("--"));
  const intervalArg = process.argv.find((a) => a.startsWith("--interval="))?.split("=")[1];
  const [slug, plan, monthsRaw] = args;
  if (!slug || !plan || !(PLAN_IDS as readonly string[]).includes(plan)) {
    console.error("Usage: pnpm billing:grant <orgSlug> <free|starter|pro|business> [months=12] [--interval=month|year]");
    process.exit(1);
  }
  const months = Math.max(1, Math.min(120, Number(monthsRaw ?? 12) || 12));
  const org = await db.organization.findUnique({ where: { slug } });
  if (!org) {
    console.error(`Organisation « ${slug} » introuvable. Organisations : ${(await db.organization.findMany({ select: { slug: true } })).map((o) => o.slug).join(", ")}`);
    process.exit(1);
  }
  const existing = await db.billingSubscription.findUnique({ where: { organizationId: org.id } });
  if (existing?.provider === "stripe" && ["active", "trialing", "past_due", "incomplete"].includes(existing.status)) {
    console.error(`« ${slug} » a un abonnement Stripe actif (${existing.providerSubscriptionId}). Modifiez-le dans Stripe.`);
    process.exit(1);
  }
  if (plan === "free") {
    if (existing?.provider === "manual") await db.billingSubscription.delete({ where: { organizationId: org.id } });
    console.log(`« ${slug} » est revenue au forfait Free.`);
    return;
  }
  const start = new Date();
  const end = new Date(start);
  end.setUTCMonth(end.getUTCMonth() + months);
  const interval = intervalArg === "month" ? "month" : months % 12 === 0 ? "year" : "month";
  const data = {
    provider: "manual",
    providerSubscriptionId: null,
    planId: plan as PlanId,
    planVersion: CURRENT_PLAN_VERSION,
    interval,
    status: "active",
    currentPeriodStart: start, // also the monthly quota anchor
    currentPeriodEnd: end,
    cancelAtPeriodEnd: false, // a manual grant simply expires at currentPeriodEnd; nothing is ever charged
    canceledAt: null,
    pendingPlanId: null,
    pendingInterval: null,
    pendingChangeAt: null,
  };
  await db.billingSubscription.upsert({ where: { organizationId: org.id }, create: { organizationId: org.id, ...data }, update: data });
  await db.auditLog.create({ data: { organizationId: org.id, action: "billing.manual_grant", entityType: "BillingSubscription", metadata: { plan, months, until: end.toISOString() } } });
  console.log(`« ${slug} » : forfait ${plan} (${CURRENT_PLAN_VERSION}) attribué manuellement jusqu’au ${end.toISOString().slice(0, 10)}.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
