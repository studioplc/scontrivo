import "server-only";
import { db } from "../db";

const SUFFIXES = /\b(limited|ltd|co|company|inc|llc|gmbh|sarl|sas|sa|plc|pte|corp|corporation|hk|hong kong)\b\.?/gi;
// \b does not work for CJK, so Chinese/Japanese legal suffixes are stripped separately.
const CJK_SUFFIXES = /(股份有限公司|有限責任公司|有限责任公司|有限公司|株式会社|分公司|分店)/g;

export function normalizeMerchant(name: string): string {
  return name
    .normalize("NFKC")
    .toLowerCase()
    .replace(SUFFIXES, " ")
    .replace(CJK_SUFFIXES, " ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
}

/** Finds (via aliases too) or creates the merchant record. */
export async function resolveMerchant(orgId: string, name: string, extra?: { country?: string | null; address?: string | null; phone?: string | null; taxId?: string | null; legalName?: string | null }) {
  const normalized = normalizeMerchant(name) || name.toLowerCase();
  const alias = await db.merchantAlias.findFirst({ where: { normalized, merchant: { organizationId: orgId } }, include: { merchant: true } });
  if (alias) return alias.merchant.mergedIntoId ? db.merchant.findUniqueOrThrow({ where: { id: alias.merchant.mergedIntoId } }) : alias.merchant;
  const m = await db.merchant.upsert({
    where: { organizationId_normalizedName: { organizationId: orgId, normalizedName: normalized } },
    create: {
      organizationId: orgId,
      name: name.trim().slice(0, 120),
      normalizedName: normalized,
      country: extra?.country?.slice(0, 2).toUpperCase() ?? null,
      address: extra?.address ?? null,
      phone: extra?.phone ?? null,
      taxId: extra?.taxId ?? null,
      legalName: extra?.legalName ?? null,
    },
    update: {},
  });
  if (m.mergedIntoId) return db.merchant.findUniqueOrThrow({ where: { id: m.mergedIntoId } });
  return m;
}
