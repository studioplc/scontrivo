import "server-only";
import type Stripe from "stripe";
import { db } from "../db";
import { notify } from "../notify";
import { audit } from "../audit";
import { stripe } from "./stripe";
import { planFromPriceId } from "./prices";
import { CURRENT_PLAN_VERSION, PLAN_IDS, type PlanId } from "@/lib/plans";

/**
 * Provider → database synchronisation. Webhook payloads are only used to know WHICH object changed:
 * the current state is always re-fetched from Stripe, which makes processing idempotent and robust to
 * duplicated or out-of-order deliveries.
 */

const idOf = (x: string | { id: string } | null | undefined) => (typeof x === "string" ? x : x?.id ?? null);
const ts = (s: number | null | undefined) => (s ? new Date(s * 1000) : null);

async function orgForCustomer(customerId: string | null, metadataOrgId?: string | null) {
  if (metadataOrgId) {
    const org = await db.organization.findUnique({ where: { id: metadataOrgId }, select: { id: true } });
    if (org) return org.id;
  }
  if (!customerId) return null;
  const c = await db.billingCustomer.findUnique({ where: { providerCustomerId: customerId } });
  return c?.organizationId ?? null;
}

/**
 * The Stripe account is shared with another app (monsieur4x): every event of the account reaches this webhook.
 * An object is ours only if its customer was created by Impekko (linked in BillingCustomer) or its metadata names
 * an existing organisation. Checked from the payload, before any Stripe API call; other objects are acknowledged and ignored.
 */
async function ownOrg(customer: unknown, metadataOrgId?: string | null) {
  return orgForCustomer(idOf(customer as string | { id: string } | null), metadataOrgId);
}

export async function linkCustomer(orgId: string, customerId: string) {
  await db.billingCustomer.upsert({ where: { organizationId: orgId }, create: { organizationId: orgId, providerCustomerId: customerId }, update: { providerCustomerId: customerId } });
}

/** Pending downgrade = next phase of the subscription schedule (if any). */
async function pendingFromSchedule(sub: Stripe.Subscription) {
  const scheduleId = idOf(sub.schedule as string | { id: string } | null);
  if (!scheduleId) return { pendingPlanId: null, pendingInterval: null, pendingChangeAt: null };
  const sched = await stripe().subscriptionSchedules.retrieve(scheduleId);
  if (sched.status !== "active" && sched.status !== "not_started") return { pendingPlanId: null, pendingInterval: null, pendingChangeAt: null };
  const now = Date.now() / 1000;
  const next = sched.phases.find((p) => p.start_date > now);
  const priceId = next ? idOf(next.items[0]?.price as string | { id: string } | undefined) : null;
  const target = planFromPriceId(priceId);
  return target && next ? { pendingPlanId: target.planId, pendingInterval: target.interval, pendingChangeAt: ts(next.start_date) } : { pendingPlanId: null, pendingInterval: null, pendingChangeAt: null };
}

/** Re-fetches the subscription from Stripe and writes the org's BillingSubscription. Returns the org id. */
export async function syncSubscription(subscriptionId: string, opts: { eventAt?: Date; checkoutSessionId?: string; orgIdHint?: string | null } = {}) {
  const sub = await stripe().subscriptions.retrieve(subscriptionId, { expand: ["items.data.price"] });
  const customerId = idOf(sub.customer as string | { id: string });
  const orgId = await orgForCustomer(customerId, sub.metadata?.orgId ?? opts.orgIdHint);
  if (!orgId) {
    console.warn(`[billing] subscription ${sub.id}: organisation introuvable (customer ${customerId})`);
    return null;
  }
  if (customerId) await linkCustomer(orgId, customerId);

  const item = sub.items.data[0];
  const fromPrice = planFromPriceId(item?.price?.id);
  const metaPlan = (PLAN_IDS as readonly string[]).includes(sub.metadata?.planId ?? "") ? (sub.metadata.planId as PlanId) : null;
  const planId = fromPrice?.planId ?? metaPlan;
  if (!planId) throw new Error(`Prix Stripe inconnu (${item?.price?.id}) — vérifiez les variables STRIPE_PRICE_*`);
  const interval = fromPrice?.interval ?? (item?.price?.recurring?.interval === "year" ? "year" : "month");
  const planVersion = sub.metadata?.planVersion || CURRENT_PLAN_VERSION;

  const existing = await db.billingSubscription.findUnique({ where: { organizationId: orgId } });
  const live = (s: string) => ["active", "trialing", "past_due", "incomplete"].includes(s);
  // An older/other subscription that ended must not overwrite the org's current live one (out-of-order events).
  if (existing && existing.providerSubscriptionId && existing.providerSubscriptionId !== sub.id && live(existing.status) && !live(sub.status)) return orgId;

  const pending = live(sub.status) ? await pendingFromSchedule(sub) : { pendingPlanId: null, pendingInterval: null, pendingChangeAt: null };
  const data = {
    provider: "stripe",
    providerSubscriptionId: sub.id,
    planId,
    planVersion,
    interval,
    status: sub.status,
    currentPeriodStart: ts(item?.current_period_start) ?? ts(sub.start_date)!,
    currentPeriodEnd: ts(item?.current_period_end) ?? ts(sub.start_date)!,
    cancelAtPeriodEnd: sub.cancel_at_period_end || !!sub.cancel_at,
    canceledAt: ts(sub.canceled_at),
    ...pending,
    ...(opts.checkoutSessionId ? { lastCheckoutSessionId: opts.checkoutSessionId } : {}),
    ...(opts.eventAt && (!existing?.lastEventAt || existing.lastEventAt < opts.eventAt) ? { lastEventAt: opts.eventAt } : {}),
  };
  await db.billingSubscription.upsert({ where: { organizationId: orgId }, create: { organizationId: orgId, ...data }, update: data });
  if (!existing || existing.planId !== planId || existing.status !== sub.status)
    await audit({ orgId, userId: null, action: "billing.subscription_synced", entityType: "BillingSubscription", metadata: { from: existing ? `${existing.planId}/${existing.status}` : null, to: `${planId}/${sub.status}`, subscription: sub.id } });
  return orgId;
}

export async function syncInvoice(inv: Stripe.Invoice) {
  const customerId = idOf(inv.customer as string | { id: string } | null);
  const subId = idOf(inv.parent?.subscription_details?.subscription as string | { id: string } | undefined);
  const orgId = await orgForCustomer(customerId, inv.parent?.subscription_details?.metadata?.orgId);
  if (!orgId || !inv.id) return null;
  const data = {
    organizationId: orgId,
    providerSubscriptionId: subId,
    number: inv.number,
    status: inv.status,
    currency: inv.currency,
    amountDue: inv.amount_due,
    amountPaid: inv.amount_paid,
    total: inv.total,
    hostedInvoiceUrl: inv.hosted_invoice_url ?? null,
    invoicePdf: inv.invoice_pdf ?? null,
    periodStart: ts(inv.period_start),
    periodEnd: ts(inv.period_end),
    issuedAt: ts(inv.created) ?? new Date(),
  };
  await db.billingInvoice.upsert({ where: { providerInvoiceId: inv.id }, create: { providerInvoiceId: inv.id, ...data }, update: data });
  return { orgId, subId };
}

/** Dispatch for one verified event. Throws on failure so the provider retries. */
export async function handleStripeEvent(event: Stripe.Event) {
  const eventAt = new Date(event.created * 1000);
  switch (event.type) {
    case "checkout.session.completed": {
      const s = event.data.object;
      if (s.mode !== "subscription") return;
      const customerId = idOf(s.customer as string | { id: string } | null);
      const orgId = await ownOrg(customerId, s.client_reference_id ?? s.metadata?.orgId);
      if (!orgId) return; // not an Impekko checkout (shared Stripe account)
      if (customerId) await linkCustomer(orgId, customerId);
      const subId = idOf(s.subscription as string | { id: string } | null);
      if (subId) await syncSubscription(subId, { eventAt, checkoutSessionId: s.id, orgIdHint: orgId });
      return;
    }
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted":
    case "customer.subscription.paused":
    case "customer.subscription.resumed": {
      const sub = event.data.object;
      if (!(await ownOrg(sub.customer, sub.metadata?.orgId))) return;
      await syncSubscription(sub.id, { eventAt });
      return;
    }
    case "subscription_schedule.updated":
    case "subscription_schedule.released":
    case "subscription_schedule.completed":
    case "subscription_schedule.canceled": {
      const sched = event.data.object;
      if (!(await ownOrg(sched.customer, sched.metadata?.orgId))) return;
      const subId = idOf(sched.subscription as string | { id: string } | null);
      if (subId) await syncSubscription(subId, { eventAt });
      return;
    }
    case "invoice.paid":
    case "invoice.payment_failed":
    case "invoice.finalized":
    case "invoice.voided": {
      const payload = event.data.object;
      if (!(await ownOrg(payload.customer, payload.parent?.subscription_details?.metadata?.orgId))) return;
      // Re-fetch: the payload may be stale when events arrive out of order.
      const inv = await stripe().invoices.retrieve(payload.id!);
      const r = await syncInvoice(inv);
      if (r?.subId) await syncSubscription(r.subId, { eventAt });
      if (r && event.type === "invoice.payment_failed")
        await notify(r.orgId, "admins", {
          type: "billing_payment_failed",
          title: "Échec du paiement de votre abonnement Impekko",
          body: "Mettez à jour votre moyen de paiement dans Paramètres → Facturation. Vos données restent accessibles ; Stripe retentera le paiement automatiquement.",
          href: "/settings/billing",
        });
      return;
    }
    default:
      return; // not handled — acknowledged
  }
}
