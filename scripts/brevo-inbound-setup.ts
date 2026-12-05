/**
 * Creates (once) the Brevo inbound webhook that delivers forwarded receipts to the app.
 *   docker compose run --rm --entrypoint "" web node_modules/.bin/tsx scripts/brevo-inbound-setup.ts
 * Reads BREVO_API_KEY, INBOUND_EMAIL_DOMAIN, INBOUND_WEBHOOK_SECRET and APP_URL from the environment.
 * Never prints the API key or the webhook secret.
 */
const API = "https://api.brevo.com/v3/webhooks";

(async () => {
  const key = process.env.BREVO_API_KEY;
  const domain = process.env.INBOUND_EMAIL_DOMAIN?.trim().toLowerCase();
  const secret = process.env.INBOUND_WEBHOOK_SECRET;
  const app = (process.env.APP_URL ?? "").replace(/\/$/, "");
  const missing = Object.entries({ BREVO_API_KEY: key, INBOUND_EMAIL_DOMAIN: domain, INBOUND_WEBHOOK_SECRET: secret, APP_URL: app }).filter(([, v]) => !v).map(([k]) => k);
  if (missing.length) throw new Error(`Variables manquantes : ${missing.join(", ")}`);
  const headers = { "api-key": key!, "content-type": "application/json", accept: "application/json" };
  const endpoint = `${app}/api/inbound/brevo`;

  // The list endpoint does not accept type=inbound everywhere: read the default list and, if allowed, the inbound one.
  const webhooks: { id: number; url: string }[] = [];
  for (const q of ["", "?type=inbound"]) {
    const list = await fetch(`${API}${q}`, { headers });
    const body = (await list.json().catch(() => ({}))) as { webhooks?: { id: number; url: string }[]; code?: string };
    if (list.ok) webhooks.push(...(body.webhooks ?? []));
    else if (body.code === "document_not_found") continue; // Brevo's answer for an empty list
    else if (!q) throw new Error(`Brevo a refusé la liste des webhooks (${list.status})`);
  }
  const existing = webhooks.filter((w) => w.url.startsWith(endpoint));
  if (existing.length) {
    console.log(`Webhook déjà en place (id ${existing.map((w) => w.id).join(", ")}) pour ${endpoint} — rien à faire.`);
    return;
  }
  const res = await fetch(API, {
    method: "POST",
    headers,
    body: JSON.stringify({ type: "inbound", events: ["inboundEmailProcessed"], url: `${endpoint}?key=${encodeURIComponent(secret!)}`, domain, description: "Impekko — reçus transférés par e-mail" }),
  });
  const body = (await res.json().catch(() => ({}))) as { id?: number; message?: string };
  if (!res.ok) throw new Error(`Création refusée par Brevo (${res.status}) : ${body.message ?? "?"}`);
  console.log(`Webhook créé (id ${body.id}) : ${endpoint}?key=•••• pour le domaine ${domain}`);
})().catch((e) => {
  console.error((e as Error).message);
  process.exit(1);
});
