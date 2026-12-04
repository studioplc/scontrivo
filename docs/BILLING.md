# Billing — plans, quotas and Stripe

DolceBazar sells four plans (Free, Personal, Pro, Business — internal ids `free`, `starter`, `pro`, `business`). **The single source of truth for prices, quotas
and features is `src/lib/plans.ts`**; never duplicate a number elsewhere. Stripe only holds the matching
recurring Prices, referenced server-side by env (`src/server/billing/prices.ts`).

Until Stripe is fully configured, nothing pretends to work: `/checkout` shows the complete summary but replaces
the pay button with "Le paiement en ligne n'est pas encore activé sur ce serveur", and no paid plan can be activated
except by the operator's grant script.

## 1. Stripe setup (test mode first)

1. Create a Stripe account, stay in **Test mode**.
2. **Products & prices** — create 3 products, each with 2 recurring prices in **USD**, amounts from `plans.ts`:

   | Product | Monthly price | Yearly price | Env vars |
   |---|---|---|---|
   | DolceBazar Personal | 3,99 € / month | 39,99 € / year | `STRIPE_PRICE_STARTER_MONTHLY`, `STRIPE_PRICE_STARTER_YEARLY` |
   | DolceBazar Pro | 7,99 € / month | 79,99 € / year | `STRIPE_PRICE_PRO_MONTHLY`, `STRIPE_PRICE_PRO_YEARLY` |
   | DolceBazar Business | 19,99 € / month | 199,99 € / year | `STRIPE_PRICE_BUSINESS_MONTHLY`, `STRIPE_PRICE_BUSINESS_YEARLY` |

   Use "tax behaviour: exclusive" if you enable Stripe Tax. Copy each `price_…` id into `.env`.
3. **API key** — Developers → API keys → secret key `sk_test_…` → `STRIPE_SECRET_KEY`. (A restricted key works too:
   write access to Customers, Checkout Sessions, Subscriptions, Subscription Schedules, Invoices (read + preview),
   Customer Portal sessions; read access to Events/Prices.)
4. **Webhook** — Developers → Webhooks → Add endpoint `https://<domain>/api/billing/webhook`, events:
   - `checkout.session.completed`
   - `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`,
     `customer.subscription.paused`, `customer.subscription.resumed`
   - `subscription_schedule.updated`, `subscription_schedule.released`, `subscription_schedule.completed`, `subscription_schedule.canceled`
   - `invoice.paid`, `invoice.payment_failed`, `invoice.finalized`, `invoice.voided`

   Copy the signing secret `whsec_…` → `STRIPE_WEBHOOK_SECRET`.
5. **Customer Portal** — Settings → Billing → Customer portal: enable *payment methods*, *billing information*,
   *invoice history* and *cancellation* (mode: **at end of billing period**, no retention offers — the spec forbids a
   dissuasive flow). Plan switching is done in DolceBazar (Settings → Billing), so it may stay disabled in the portal;
   if you enable it, list only the 6 prices above and set downgrades to "wait until end of period".
6. Optional: **Stripe Tax** (registrations per country) then `STRIPE_AUTOMATIC_TAX=true`. Default `false` = no tax
   calculation. Also set the **default currency / statement descriptor / invoice template** in Stripe settings.
7. Restart the app (web container) after editing `.env`. `billingConfigured()` is true only when the secret key, the
   webhook secret and the 6 price ids are all set.

### Local testing

```bash
stripe login
stripe listen --forward-to localhost:3000/api/billing/webhook   # prints a whsec_… → STRIPE_WEBHOOK_SECRET
# then pay on /checkout with test card 4242 4242 4242 4242 (3DS test: 4000 0027 6000 3184; failure: 4000 0000 0000 0341)
stripe trigger invoice.payment_failed
```

Use Stripe **test clocks** to test renewals, end-of-period downgrade and cancellation without waiting.

## 2. How it works

| Concern | Where |
|---|---|
| Plans, prices, quotas, features, `scansForPages` | `src/lib/plans.ts` |
| Pure rules (effective plan, monthly window, upgrade vs downgrade, thresholds) | `src/server/billing/rules.ts` |
| Entitlements, atomic reservation, seats, storage | `src/server/billing/entitlements.ts` |
| Stripe client / price ids | `src/server/billing/stripe.ts`, `prices.ts` |
| Webhook → DB sync | `src/app/api/billing/webhook/route.ts`, `src/server/billing/sync.ts` |
| Checkout, change plan, cancel/resume, portal (server actions, Owner/Admin only) | `src/server/billing/actions.ts` |
| UI | `/checkout`, `/checkout/success`, `/settings/billing`, sidebar indicator |

**Data model** (`prisma/schema.prisma`): `BillingCustomer` (org ↔ Stripe customer), `BillingSubscription` (one row per
org, no row = Free; `planVersion` keeps the terms the customer subscribed to), `UsageEvent` (append-only ledger,
`reserved → committed | released`, unique `idempotencyKey`), `UsageCounter` (per org / kind / monthly window, used for
the atomic reservation and the once-per-cycle 80 %/100 % alerts), `BillingWebhookEvent` (dedupe by Stripe event id),
`BillingInvoice`.

**Activation** — rights come only from `BillingSubscription`, written by verified webhooks (signature over the raw
body; event id stored first; already-processed events acknowledged; the subscription is always **re-fetched from
Stripe**, so duplicates and out-of-order deliveries converge on the true state). The success page only polls
`/api/billing/status` until the webhook has written the subscription for that checkout session.
Statuses `active`, `trialing`, `past_due` (grace while Stripe retries) grant the plan; anything else = Free.

**Plan changes** — upgrade (higher plan, or monthly → yearly) is immediate with proration: the exact amount comes from
Stripe's invoice preview and is shown before confirmation; the update uses `always_invoice` +
`pending_if_incomplete`, so the new plan applies only once that invoice is paid. Downgrade (lower plan, yearly →
monthly) is scheduled at the next renewal with a Subscription Schedule. Back to Free = cancellation at period end.
Cancellation is self-service with resume; paid access lasts until the end of the paid period, data stays
readable/exportable.

### Quotas

- Pooled per organisation, renewed **monthly** (also on yearly plans — the window is anchored on the subscription
  start day; Free = calendar month UTC), no rollover.
- **Scans** (`src/server/jobs/extract.ts`): exact duplicates are detected at ingest and never analysed; extraction-cache
  hits (same sha256) consume nothing. Before the AI provider call, `scansForPages(pageCount)` credits are reserved with
  key `scan:<aiJobId>` (BullMQ retries reuse it, never double-charge), committed on success, released on any failure
  (technical errors are free). Quota reached → no API call, the job is marked `skipped` and the document shows
  "Erreur" with the French explanation, a "Forfait" link and "Réessayer" in the inbox; records and manual entry stay
  available. Orgs with their own AI API key bypass the limit (usage still logged, `enforced=false`).
  Note: a voluntary "Relancer l'analyse" of a successful document creates a new job and consumes credits (no extra
  confirmation dialog yet).
- **Assistant** (`/api/assistant`): `assistantPerMonth`, 0 = not included (402 + French message).
- **Alerts**: admins notified once at 80 % and once at 100 % per cycle. No overage is ever billed.
- **Concurrency**: one conditional `UPDATE "UsageCounter" SET used = used + n WHERE used <= limit - n` per reservation
  (Prisma `updateMany` with `lte` + `increment`). Proven by `tests/unit/billing-reservation.db.test.ts` (30 parallel
  reservations on a 10-scan Free org → exactly 10 granted; same-key races charged once). It runs against the dev
  database from `.env` and skips itself when the database is unreachable.

### Other gates

| Feature | Gate |
|---|---|
| XLSX export (Pro+) | `runExport` (format `xlsx`) and `/api/reports/[id]/xlsx`. CSV/JSON/PDF and the full ZIP archive stay available on every plan. |
| Users (`maxUsers`) | invitations (members + pending invitations), invitation acceptance, member reactivation. |
| Advanced roles (Business) | inviting / changing a member to Finance manager, Accountant, Approver or Read-only. |
| Storage (`storageMb`) | `ingestDocument` (every source). Nothing is ever deleted. |

Not gated: the approval workflow of expense reports (no single clean entry point without breaking basic reports),
"advanced analytics" pages, "basic vs full" reports, `UPLOAD_LIMITS` (the existing per-org `maxUploadMb` applies).

`BILLING_ENFORCED=false` (self-hosted / internal) disables every limit; usage is still counted.

## 3. Operator: grant a plan manually

```bash
pnpm billing:grant <orgSlug> business 12           # 12 months, provider = "manual"
pnpm billing:grant <orgSlug> free                  # remove a manual grant
# VPS (docker compose, no pnpm at runtime):
docker compose exec worker node_modules/.bin/tsx --conditions=react-server scripts/billing-grant.ts <orgSlug> business 12
```

A manual grant never charges anything and expires at its end date. It refuses to overwrite a live Stripe subscription.

## 4. Not done / to validate before real billing

- **Taxes / VAT / GST** rules per country (Stripe Tax registrations, reverse charge, tax ids) — to define with an advisor.
- **Legal**: terms of service / CGV, withdrawal rights, refund policy, retention & deletion policy after cancellation
  (delay, prior notification). The checkout consent checkbox currently refers to "the conditions of the offer above";
  link the real terms once published.
- **Credit packs** (`CREDIT_PACKS` in plans.ts) are deliberately disabled and shown as "bientôt disponible".
- Refund handling is done in the Stripe dashboard (credit notes); no in-app flow.
- Prices are proposals, not yet validated economically (see the spec, §5.4).
- Switch to live mode only after a full test-mode run: checkout, 3DS, renewal (test clock), failed payment, upgrade,
  downgrade at renewal, cancellation and resume.
