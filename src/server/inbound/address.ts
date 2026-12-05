import "server-only";
import { randomInt } from "node:crypto";
import { db } from "../db";

/** Lowercase letters and digits without look-alikes (no i, l, o, 0, 1): easy to read aloud and to type. */
const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
const TOKEN_LENGTH = 12; // ≈ 59 bits: the address itself is the secret, it cannot be guessed

export function newInboundToken() {
  let t = "";
  for (let i = 0; i < TOKEN_LENGTH; i++) t += ALPHABET[randomInt(ALPHABET.length)];
  return t;
}

export function inboundDomain() {
  return (process.env.INBOUND_EMAIL_DOMAIN ?? "").trim().toLowerCase() || null;
}

/** On only when the domain, the webhook secret and the Brevo key are all configured. */
export function inboundEnabled() {
  return !!(inboundDomain() && process.env.INBOUND_WEBHOOK_SECRET && process.env.BREVO_API_KEY);
}

export function inboundAddress(token: string) {
  const d = inboundDomain();
  return d ? `${token}@${d}` : null;
}

/** "Name <AbC123@recus.impekko.com>" or "abc123+note@…" → "abc123" when the domain is ours, else null. */
export function tokenFromAddress(address: string, domain = inboundDomain()): string | null {
  if (!domain) return null;
  const m = /<([^>]+)>/.exec(address);
  const a = (m ? m[1] : address).trim().toLowerCase();
  const at = a.lastIndexOf("@");
  if (at < 1 || a.slice(at + 1) !== domain) return null;
  const local = a.slice(0, at).split("+")[0];
  return /^[a-z0-9]{8,32}$/.test(local) ? local : null;
}

/** The member's personal address, created on first use. */
export async function ensureInboundToken(memberId: string) {
  const m = await db.organizationMember.findUniqueOrThrow({ where: { id: memberId }, select: { inboundToken: true } });
  if (m.inboundToken) return m.inboundToken;
  return regenerateInboundToken(memberId);
}

/** New address; the old one stops working at once (e-mails sent to it are ignored). */
export async function regenerateInboundToken(memberId: string) {
  for (let i = 0; i < 5; i++) {
    const token = newInboundToken();
    try {
      await db.organizationMember.update({ where: { id: memberId }, data: { inboundToken: token } });
      return token;
    } catch (e) {
      if ((e as { code?: string }).code !== "P2002") throw e; // unique collision: draw again
    }
  }
  throw new Error("Impossible de générer une adresse");
}
