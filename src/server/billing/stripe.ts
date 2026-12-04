import "server-only";
import Stripe from "stripe";
import { PRICE_ENV_KEYS } from "./prices";

/** Online payment is only offered when every Stripe variable is set — otherwise nothing pretends to work. */
export function billingConfigured() {
  return !!process.env.STRIPE_SECRET_KEY && !!process.env.STRIPE_WEBHOOK_SECRET && PRICE_ENV_KEYS.every((k) => !!process.env[k]);
}

/** Plan limits apply unless BILLING_ENFORCED=false (self-hosted / internal use). */
export function billingEnforced() {
  return process.env.BILLING_ENFORCED !== "false";
}

let client: Stripe | null = null;
export function stripe(): Stripe {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new Error("Le paiement en ligne n'est pas configuré sur ce serveur");
  if (!client) client = new Stripe(key, { maxNetworkRetries: 2, appInfo: { name: "DolceBazar" } });
  return client;
}
