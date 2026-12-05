"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { db } from "../db";
import { audit } from "../audit";
import { action } from "../api";
import { requireContext, type Ctx } from "../tenancy";
import { billingConfigured, stripe } from "./stripe";
import { priceIdFor } from "./prices";
import { linkCustomer, syncSubscription } from "./sync";
import { changeKind } from "./rules";
import { CURRENT_PLAN_VERSION, PLAN_IDS, type BillingInterval, type PlanId } from "@/lib/plans";

/** Billing is managed by Owners / Administrators only. Secrets and price IDs never leave the server. */

const Selection = z.object({ planId: z.enum(PLAN_IDS), interval: z.enum(["month", "year"]) });
const appUrl = () => (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
const LIVE = ["active", "trialing", "past_due", "incomplete"];

function assertConfigured() {
  if (!billingConfigured()) throw new Error("Le paiement en ligne n’est pas encore activé sur ce serveur");
}

async function currentStripeSub(ctx: Ctx) {
  const sub = await db.billingSubscription.findUnique({ where: { organizationId: ctx.orgId } });
  if (!sub || !LIVE.includes(sub.status)) return null;
  if (sub.provider !== "stripe" || !sub.providerSubscriptionId) throw new Error("Cet abonnement est géré manuellement par l’opérateur du service — contactez-le pour le modifier");
  return { row: sub, id: sub.providerSubscriptionId };
}

async function ensureCustomer(ctx: Ctx) {
  const existing = await db.billingCustomer.findUnique({ where: { organizationId: ctx.orgId } });
  if (existing) return existing.providerCustomerId;
  const c = await stripe().customers.create(
    { email: ctx.user.email, name: ctx.org.name, metadata: { orgId: ctx.orgId, orgSlug: ctx.org.slug } },
    { idempotencyKey: `customer-${ctx.orgId}` },
  );
  await linkCustomer(ctx.orgId, c.id);
  return c.id;
}

/** Creates a hosted Stripe Checkout session. Rights are NOT granted here — only by the verified webhook. */
export async function startCheckout(input: { planId: string; interval: string; accepted: boolean }) {
  return action(async () => {
    const ctx = await requireContext("billing:manage");
    const v = Selection.parse(input);
    if (!input.accepted) throw new Error("Veuillez accepter les conditions et le renouvellement automatique");
    if (v.planId === "free") throw new Error("Le forfait Gratuit ne nécessite aucun paiement");
    assertConfigured();
    if (await currentStripeSub(ctx)) throw new Error("Votre organisation a déjà un abonnement actif — changez de forfait depuis Paramètres → Facturation");
    const price = priceIdFor(v.planId, v.interval)!;
    const customer = await ensureCustomer(ctx);
    const session = await stripe().checkout.sessions.create({
      mode: "subscription",
      customer,
      client_reference_id: ctx.orgId,
      line_items: [{ price, quantity: 1 }],
      metadata: { orgId: ctx.orgId, planId: v.planId, interval: v.interval },
      subscription_data: { metadata: { orgId: ctx.orgId, planId: v.planId, planVersion: CURRENT_PLAN_VERSION } },
      ...(process.env.STRIPE_AUTOMATIC_TAX === "true" ? { automatic_tax: { enabled: true }, billing_address_collection: "required" as const, customer_update: { address: "auto" as const, name: "auto" as const } } : {}),
      locale: "fr",
      success_url: `${appUrl()}/checkout/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${appUrl()}/checkout?plan=${v.planId}&interval=${v.interval}&canceled=1`,
    });
    await audit({ orgId: ctx.orgId, userId: ctx.userId, action: "billing.checkout_started", metadata: { planId: v.planId, interval: v.interval, session: session.id } });
    if (!session.url) throw new Error("Stripe n’a pas renvoyé d’URL de paiement");
    return { url: session.url };
  });
}

export type ChangePreview =
  | { kind: "upgrade"; amountDue: number; currency: string; prorationDate: number }
  | { kind: "downgrade"; effectiveAt: string }
  | { kind: "none" };

async function resolveChange(ctx: Ctx, input: { planId: string; interval: string }) {
  const v = Selection.parse(input);
  const cur = await currentStripeSub(ctx);
  if (!cur) throw new Error("Aucun abonnement payant actif — choisissez un forfait sur la page de paiement");
  const kind = changeKind({ planId: cur.row.planId as PlanId, interval: cur.row.interval as BillingInterval }, v);
  return { v, cur, kind };
}

/** Upgrade: exact prorated amount from Stripe's invoice preview, shown before confirmation. */
export async function previewPlanChange(input: { planId: string; interval: string }) {
  return action<ChangePreview>(async () => {
    const ctx = await requireContext("billing:manage");
    assertConfigured();
    const { v, cur, kind } = await resolveChange(ctx, input);
    if (kind === "none") return { kind };
    if (kind === "downgrade") return { kind, effectiveAt: cur.row.currentPeriodEnd.toISOString() };
    const sub = await stripe().subscriptions.retrieve(cur.id);
    const prorationDate = Math.floor(Date.now() / 1000);
    const preview = await stripe().invoices.createPreview({
      customer: typeof sub.customer === "string" ? sub.customer : sub.customer.id,
      subscription: sub.id,
      subscription_details: { items: [{ id: sub.items.data[0].id, price: priceIdFor(v.planId, v.interval)! }], proration_behavior: "always_invoice", proration_date: prorationDate },
    });
    return { kind, amountDue: preview.amount_due, currency: preview.currency, prorationDate };
  });
}

/** Upgrade = immediate with proration (charged now); downgrade = scheduled at the next renewal; Free = cancel at period end. */
export async function changePlan(input: { planId: string; interval: string; prorationDate?: number }) {
  return action(async () => {
    const ctx = await requireContext("billing:manage");
    assertConfigured();
    const { v, cur, kind } = await resolveChange(ctx, input);
    if (kind === "none") return "Vous êtes déjà sur ce forfait";
    const s = stripe();
    const sub = await s.subscriptions.retrieve(cur.id);
    const scheduleId = typeof sub.schedule === "string" ? sub.schedule : sub.schedule?.id;

    if (v.planId === "free") {
      if (scheduleId) await s.subscriptionSchedules.release(scheduleId);
      await s.subscriptions.update(sub.id, { cancel_at_period_end: true });
    } else if (kind === "upgrade") {
      if (scheduleId) await s.subscriptionSchedules.release(scheduleId);
      await s.subscriptions.update(sub.id, {
        items: [{ id: sub.items.data[0].id, price: priceIdFor(v.planId, v.interval)! }],
        proration_behavior: "always_invoice",
        ...(input.prorationDate ? { proration_date: input.prorationDate } : {}),
        // Only applied if the prorated invoice is paid — otherwise the subscription stays on the current plan.
        payment_behavior: "pending_if_incomplete",
      });
      await s.subscriptions.update(sub.id, { metadata: { orgId: ctx.orgId, planId: v.planId, planVersion: CURRENT_PLAN_VERSION }, ...(sub.cancel_at_period_end ? { cancel_at_period_end: false } : {}) });
    } else {
      const sched = scheduleId ? await s.subscriptionSchedules.retrieve(scheduleId) : await s.subscriptionSchedules.create({ from_subscription: sub.id });
      const now = Date.now() / 1000;
      const current = sched.phases.find((p) => p.start_date <= now && p.end_date > now) ?? sched.phases[0];
      await s.subscriptionSchedules.update(sched.id, {
        end_behavior: "release",
        proration_behavior: "none",
        phases: [
          {
            items: current.items.map((i) => ({ price: typeof i.price === "string" ? i.price : i.price.id, quantity: i.quantity ?? 1 })),
            start_date: current.start_date,
            end_date: current.end_date,
          },
          {
            items: [{ price: priceIdFor(v.planId, v.interval)!, quantity: 1 }],
            duration: { interval: v.interval, interval_count: 1 },
            metadata: { orgId: ctx.orgId, planId: v.planId, planVersion: CURRENT_PLAN_VERSION },
          },
        ],
      });
    }
    // Server-side re-fetch from Stripe (authoritative); the webhook will confirm the same state.
    await syncSubscription(sub.id, { orgIdHint: ctx.orgId });
    await audit({ orgId: ctx.orgId, userId: ctx.userId, action: `billing.plan_${kind}`, metadata: { from: `${cur.row.planId}/${cur.row.interval}`, to: `${v.planId}/${v.interval}` } });
    revalidatePath("/settings/billing");
    return v.planId === "free" ? "Résiliation programmée à la fin de la période" : kind === "upgrade" ? "Forfait mis à niveau" : "Changement programmé au prochain renouvellement";
  });
}

/** Self-service cancellation: access stays until the end of the paid period. Data stays readable/exportable. */
export async function cancelSubscription() {
  return action(async () => {
    const ctx = await requireContext("billing:manage");
    assertConfigured();
    const cur = await currentStripeSub(ctx);
    if (!cur) throw new Error("Aucun abonnement actif");
    const s = stripe();
    const sub = await s.subscriptions.retrieve(cur.id);
    const scheduleId = typeof sub.schedule === "string" ? sub.schedule : sub.schedule?.id;
    if (scheduleId) await s.subscriptionSchedules.release(scheduleId);
    await s.subscriptions.update(cur.id, { cancel_at_period_end: true });
    await syncSubscription(cur.id, { orgIdHint: ctx.orgId });
    await audit({ orgId: ctx.orgId, userId: ctx.userId, action: "billing.cancel_requested" });
    revalidatePath("/settings/billing");
  }, "Abonnement résilié — il reste actif jusqu’à la fin de la période payée");
}

export async function resumeSubscription() {
  return action(async () => {
    const ctx = await requireContext("billing:manage");
    assertConfigured();
    const cur = await currentStripeSub(ctx);
    if (!cur) throw new Error("Aucun abonnement à reprendre");
    await stripe().subscriptions.update(cur.id, { cancel_at_period_end: false });
    await syncSubscription(cur.id, { orgIdHint: ctx.orgId });
    await audit({ orgId: ctx.orgId, userId: ctx.userId, action: "billing.resumed" });
    revalidatePath("/settings/billing");
  }, "Abonnement repris");
}

/** Drops a scheduled downgrade (the current plan simply continues). */
export async function cancelPendingChange() {
  return action(async () => {
    const ctx = await requireContext("billing:manage");
    assertConfigured();
    const cur = await currentStripeSub(ctx);
    if (!cur) throw new Error("Aucun abonnement actif");
    const sub = await stripe().subscriptions.retrieve(cur.id);
    const scheduleId = typeof sub.schedule === "string" ? sub.schedule : sub.schedule?.id;
    if (scheduleId) await stripe().subscriptionSchedules.release(scheduleId);
    await syncSubscription(cur.id, { orgIdHint: ctx.orgId });
    revalidatePath("/settings/billing");
  }, "Changement programmé annulé");
}

/** Stripe Customer Portal: payment method, billing details, invoices. Card data never touches our servers. */
export async function openCustomerPortal() {
  return action(async () => {
    const ctx = await requireContext("billing:manage");
    assertConfigured();
    const c = await db.billingCustomer.findUnique({ where: { organizationId: ctx.orgId } });
    if (!c) throw new Error("Aucun compte de facturation pour cette organisation");
    const session = await stripe().billingPortal.sessions.create({ customer: c.providerCustomerId, return_url: `${appUrl()}/settings/billing`, locale: "fr" });
    return { url: session.url };
  });
}

