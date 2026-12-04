import "server-only";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { twoFactor } from "better-auth/plugins";
import { APIError } from "better-auth/api";
import { db } from "./db";
import { isSuperAdminEmail } from "./admin-emails";
import { socialProvidersConfig } from "./auth-providers";

export const auth = betterAuth({
  appName: "DolceBazar",
  baseURL: process.env.BETTER_AUTH_URL ?? process.env.APP_URL,
  secret: process.env.BETTER_AUTH_SECRET,
  database: prismaAdapter(db, { provider: "postgresql" }),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 10,
  },
  // Google / Apple: enabled only when their credentials are configured (see auth-providers.ts).
  socialProviders: socialProvidersConfig(),
  account: {
    // Google and Apple verify e-mail ownership, so signing in with them reaches the existing account of that e-mail.
    accountLinking: { enabled: true, trustedProviders: ["google", "apple"] },
  },
  // Apple returns with a cross-site form POST.
  trustedOrigins: ["https://appleid.apple.com"],
  session: {
    expiresIn: 60 * 60 * 24 * 7, // 7 days
    updateAge: 60 * 60 * 24,
    freshAge: 60 * 15,
  },
  advanced: {
    database: { generateId: false }, // Postgres generates UUIDv7
    useSecureCookies: process.env.NODE_ENV === "production",
  },
  rateLimit: { enabled: true, window: 60, max: 100, customRules: { "/sign-in/email": { window: 60, max: 10 } } },
  databaseHooks: {
    user: {
      create: {
        // With ALLOW_SIGNUP=false, only people holding a pending invitation may create an account.
        before: async (user) => {
          if (process.env.ALLOW_SIGNUP !== "false") return;
          if (isSuperAdminEmail(user.email)) return; // operator-designated super admin may always register
          const invited = await db.invitation.count({ where: { email: { equals: user.email, mode: "insensitive" }, acceptedAt: null, expiresAt: { gt: new Date() } } });
          if (!invited) throw new APIError("FORBIDDEN", { message: "Sign-ups are invitation-only on this server." });
        },
      },
    },
  },
  plugins: [twoFactor({ issuer: "DolceBazar" }), nextCookies()],
});

export type AuthSession = typeof auth.$Infer.Session;
