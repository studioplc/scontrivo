import "server-only";
import { z } from "zod";

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  APP_URL: z.url().default("http://localhost:3000"), // the web app, e.g. https://app.impekko.com
  SITE_URL: z.url().optional(), // the marketing site, e.g. https://www.impekko.com (unset: served from APP_URL)
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().default("redis://localhost:6379"),
  BETTER_AUTH_SECRET: z.string().min(32),
  ENCRYPTION_KEY: z.string().min(40, "ENCRYPTION_KEY must be 32 random bytes, base64"),
  STORAGE_DRIVER: z.enum(["local", "s3"]).default("local"),
  STORAGE_LOCAL_DIR: z.string().default("./storage"),
  S3_ENDPOINT: z.string().optional(),
  S3_BUCKET: z.string().optional(),
  S3_REGION: z.string().optional(),
  S3_ACCESS_KEY_ID: z.string().optional(),
  S3_SECRET_ACCESS_KEY: z.string().optional(),
  S3_FORCE_PATH_STYLE: z.enum(["true", "false"]).default("false"),
  MISTRAL_API_KEY: z.string().optional(),
  MISTRAL_BASE_URL: z.string().optional(), // e.g. https://api.eu.mistral.ai for EU/EFTA processing (default https://api.mistral.ai)
  CLAMAV_HOST: z.string().optional(),
  CLAMAV_PORT: z.coerce.number().default(3310),
  SMTP_URL: z.string().optional(),
  MAIL_FROM: z.string().default("Impekko <no-reply@localhost>"),
  MAIL_REPLY_TO: z.string().optional(), // e.g. support@impekko.com
  // Receipts forwarded by e-mail (Brevo inbound parsing). All three are needed to turn the feature on.
  INBOUND_EMAIL_DOMAIN: z.string().optional(), // e.g. recus.impekko.com (MX → Brevo inbound)
  INBOUND_WEBHOOK_SECRET: z.string().min(24).optional(), // in the webhook URL (?key=) or as a Bearer token
  BREVO_API_KEY: z.string().optional(), // downloads the attachments of inbound e-mails; never sent to the browser
  ALLOW_SIGNUP: z.enum(["true", "false"]).default("true"),
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  APPLE_CLIENT_ID: z.string().optional(),
  APPLE_TEAM_ID: z.string().optional(),
  APPLE_KEY_ID: z.string().optional(),
  APPLE_PRIVATE_KEY: z.string().optional(),
  SUPER_ADMIN_EMAILS: z.string().optional(), // comma-separated; access to /admin (platform-wide statistics)
  // Billing (Stripe). All optional: without them, checkout shows the summary but no payment button.
  BILLING_ENFORCED: z.enum(["true", "false"]).default("true"),
  STRIPE_SECRET_KEY: z.string().optional(),
  STRIPE_WEBHOOK_SECRET: z.string().optional(),
  STRIPE_PRICE_PRO_MONTHLY: z.string().optional(),
  STRIPE_PRICE_PRO_YEARLY: z.string().optional(),
  STRIPE_PRICE_ULTRA_MONTHLY: z.string().optional(),
  STRIPE_PRICE_ULTRA_YEARLY: z.string().optional(),
  STRIPE_AUTOMATIC_TAX: z.enum(["true", "false"]).default("false"),
});

export const env = schema.parse(process.env);
export const isProd = env.NODE_ENV === "production";
