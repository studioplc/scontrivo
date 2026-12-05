"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/server/db";
import { requireContext } from "@/server/tenancy";
import { assertFeature, assertSeatAvailable } from "@/server/billing/entitlements";
import { action } from "@/server/api";
import { audit } from "@/server/audit";
import { encryptSecret, randomToken, sha256 } from "@/server/crypto";
import { getRate } from "@/server/fx";
import { storage } from "@/server/storage";
import { CURRENCY_CODES } from "@/lib/money";
import { COUNTRY_CODES, TIMEZONE_SET } from "@/lib/geo";
import { LOCALES } from "@/i18n";
import { ROLE_LABELS } from "@/server/permissions";
import type { Role } from "@/generated/prisma/enums";
import { emailContent, mailEnabled, sendMail } from "@/server/mail";

const currency = z.string().length(3).refine((c) => CURRENCY_CODES.has(c), "Devise non prise en charge");
const optStr = (max = 200) => z.string().trim().max(max).transform((v) => (v === "" ? null : v)).nullable().optional();
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/, "La couleur doit être une valeur hexadécimale, par ex. #6558F5");

// ───────────────────────────── Profile ─────────────────────────────

export async function updateProfile(input: { name: string; locale: string; timezone: string; theme: string }) {
  return action(async () => {
    const ctx = await requireContext();
    const v = z
      .object({
        name: z.string().trim().min(1).max(80),
        locale: z.enum(LOCALES.map((l) => l.id) as [string, ...string[]]),
        timezone: z.string().refine((tz) => { try { new Intl.DateTimeFormat("en", { timeZone: tz }); return true; } catch { return false; } }, "Fuseau horaire inconnu"),
        theme: z.enum(["light", "dark", "system"]),
      })
      .parse(input);
    await db.user.update({ where: { id: ctx.userId }, data: { name: v.name } });
    await db.userSettings.upsert({ where: { userId: ctx.userId }, create: { userId: ctx.userId, locale: v.locale, timezone: v.timezone, theme: v.theme, activeOrganizationId: ctx.orgId }, update: { locale: v.locale, timezone: v.timezone, theme: v.theme } });
    await audit({ orgId: ctx.orgId, userId: ctx.userId, action: "profile.updated", entityType: "User", entityId: ctx.userId, metadata: { locale: v.locale, timezone: v.timezone } });
    revalidatePath("/settings", "layout");
  }, "Profil enregistré");
}

export async function uploadAvatar(form: FormData) {
  return action(async () => {
    const ctx = await requireContext();
    const file = form.get("file");
    if (!(file instanceof File)) throw new Error("Aucun fichier");
    if (file.size > 3 * 1024 * 1024) throw new Error("La photo doit faire moins de 3\u00a0Mo");
    const sharp = (await import("sharp")).default;
    const buf = await sharp(Buffer.from(await file.arrayBuffer()), { failOn: "error" }).rotate().resize(256, 256, { fit: "cover" }).webp({ quality: 85 }).toBuffer().catch(() => {
      throw new Error("Format d’image non pris en charge");
    });
    const key = `${ctx.orgId}/avatars/${ctx.userId}-${Date.now()}.webp`;
    await storage().put(key, buf, "image/webp");
    await db.user.update({ where: { id: ctx.userId }, data: { image: `/api/settings/avatar?k=${encodeURIComponent(key)}` } });
    await audit({ orgId: ctx.orgId, userId: ctx.userId, action: "profile.avatar_updated" });
    revalidatePath("/", "layout");
  }, "Photo mise à jour");
}

export async function removeAvatar() {
  return action(async () => {
    const ctx = await requireContext();
    await db.user.update({ where: { id: ctx.userId }, data: { image: null } });
    revalidatePath("/", "layout");
  }, "Photo supprimée");
}

export async function updateNotificationPrefs(input: { notifyInApp: boolean; notifyEmail: boolean; notifyPush: boolean }) {
  return action(async () => {
    const ctx = await requireContext();
    const v = z.object({ notifyInApp: z.boolean(), notifyEmail: z.boolean(), notifyPush: z.boolean() }).parse(input);
    await db.userSettings.upsert({ where: { userId: ctx.userId }, create: { userId: ctx.userId, ...v }, update: v });
    await audit({ orgId: ctx.orgId, userId: ctx.userId, action: "profile.notifications_updated", metadata: v });
  }, "Préférences de notification enregistrées");
}

// ───────────────────────────── Organization ─────────────────────────────

export async function updateOrganization(input: Record<string, unknown>) {
  return action(async () => {
    const ctx = await requireContext("settings:org");
    const v = z
      .object({
        name: z.string().trim().min(1).max(80),
        address: optStr(300),
        country: z.string().trim().toUpperCase().refine((c) => c === "" || COUNTRY_CODES.has(c), "Pays inconnu").transform((x) => x || null),
        companyId: optStr(60),
        taxInfo: optStr(300),
        baseCurrency: currency,
        timezone: z.string().refine((tz) => TIMEZONE_SET.has(tz), "Fuseau horaire inconnu"),
        fiscalYearStartMonth: z.coerce.number().int().min(1).max(12),
        reimbursementPolicy: optStr(4000),
        exportDateFormat: z.enum(["YYYY-MM-DD", "DD/MM/YYYY", "MM/DD/YYYY"]),
        exportDecimalSeparator: z.enum([".", ","]),
        exportIncludeReceipts: z.boolean(),
      })
      .parse(input);
    const before = await db.organization.findUniqueOrThrow({ where: { id: ctx.orgId } });
    await db.organization.update({
      where: { id: ctx.orgId },
      data: { name: v.name, address: v.address, country: v.country, companyId: v.companyId, taxInfo: v.taxInfo, baseCurrency: v.baseCurrency, timezone: v.timezone, fiscalYearStartMonth: v.fiscalYearStartMonth },
    });
    await db.organizationSettings.update({
      where: { organizationId: ctx.orgId },
      data: { reimbursementPolicy: v.reimbursementPolicy, exportPreferences: { dateFormat: v.exportDateFormat, decimalSeparator: v.exportDecimalSeparator, includeReceipts: v.exportIncludeReceipts } },
    });
    await audit({ orgId: ctx.orgId, userId: ctx.userId, action: "organization.updated", entityType: "Organization", entityId: ctx.orgId, metadata: { ...v, previousBaseCurrency: before.baseCurrency } });
    revalidatePath("/", "layout");
  }, "Organisation enregistrée");
}

export async function uploadOrgLogo(form: FormData) {
  return action(async () => {
    const ctx = await requireContext("settings:org");
    const file = form.get("file");
    if (!(file instanceof File)) throw new Error("Aucun fichier");
    if (file.size > 3 * 1024 * 1024) throw new Error("Le logo doit faire moins de 3\u00a0Mo");
    const sharp = (await import("sharp")).default;
    const buf = await sharp(Buffer.from(await file.arrayBuffer())).resize(512, 512, { fit: "inside", withoutEnlargement: true }).png().toBuffer().catch(() => {
      throw new Error("Format d’image non pris en charge");
    });
    const key = `${ctx.orgId}/avatars/org-logo-${Date.now()}.png`;
    await storage().put(key, buf, "image/png");
    await db.organization.update({ where: { id: ctx.orgId }, data: { logoUrl: `/api/settings/avatar?k=${encodeURIComponent(key)}` } });
    await audit({ orgId: ctx.orgId, userId: ctx.userId, action: "organization.logo_updated" });
    revalidatePath("/", "layout");
  }, "Logo mis à jour");
}

// ───────────────────────────── Currency ─────────────────────────────

export async function updateCurrencySettings(input: { favoriteCurrencies: string[]; fxConversionPolicy: string; fxApiKey?: string | null; clearFxKey?: boolean }) {
  return action(async () => {
    const ctx = await requireContext("settings:org");
    const v = z
      .object({
        favoriteCurrencies: z.array(currency).max(20),
        fxConversionPolicy: z.enum(["transaction_date", "manual", "bank_debit"]),
        fxApiKey: z.string().trim().max(300).nullable().optional(),
        clearFxKey: z.boolean().optional(),
      })
      .parse(input);
    await db.organizationSettings.update({
      where: { organizationId: ctx.orgId },
      data: {
        favoriteCurrencies: v.favoriteCurrencies,
        fxConversionPolicy: v.fxConversionPolicy,
        ...(v.fxApiKey ? { fxApiKeyEncrypted: encryptSecret(v.fxApiKey) } : {}),
        ...(v.clearFxKey ? { fxApiKeyEncrypted: null } : {}),
      },
    });
    await audit({ orgId: ctx.orgId, userId: ctx.userId, action: "settings.currency_updated", metadata: { favoriteCurrencies: v.favoriteCurrencies, policy: v.fxConversionPolicy, fxKeyChanged: !!v.fxApiKey || !!v.clearFxKey } });
    revalidatePath("/settings/currency");
  }, "Paramètres de devise enregistrés");
}

export async function fetchRateNow(input: { base: string; quote: string; date: string }) {
  return action(async () => {
    await requireContext();
    const v = z.object({ base: currency, quote: currency, date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }).parse(input);
    const q = await getRate(v.base, v.quote, new Date(`${v.date}T00:00:00Z`));
    revalidatePath("/settings/currency");
    return { rate: q.rate.toString(), rateDate: q.rateDate.toISOString().slice(0, 10), source: q.source };
  });
}

// ───────────────────────────── Categories ─────────────────────────────

const CategoryInput = z.object({
  id: z.string().uuid().optional(),
  parentId: z.string().uuid().nullable().optional(),
  name: z.string().trim().min(1).max(60),
  icon: z.string().trim().min(1).max(40),
  color,
  accountCode: optStr(30),
  reimbursable: z.boolean(),
  taxRule: optStr(200),
});

export async function saveCategory(input: z.input<typeof CategoryInput>) {
  return action(async () => {
    const ctx = await requireContext("categories:manage");
    const v = CategoryInput.parse(input);
    if (v.parentId) await db.category.findFirstOrThrow({ where: { id: v.parentId, organizationId: ctx.orgId, parentId: null } });
    const data = { name: v.name, icon: v.icon, color: v.color, accountCode: v.accountCode, reimbursable: v.reimbursable, taxRule: v.taxRule, parentId: v.parentId ?? null };
    let id = v.id;
    if (id) {
      await db.category.findFirstOrThrow({ where: { id, organizationId: ctx.orgId } });
      await db.category.update({ where: { id }, data });
    } else {
      const max = await db.category.aggregate({ where: { organizationId: ctx.orgId }, _max: { sortOrder: true } });
      id = (await db.category.create({ data: { ...data, organizationId: ctx.orgId, sortOrder: (max._max.sortOrder ?? 0) + 1 } })).id;
    }
    await audit({ orgId: ctx.orgId, userId: ctx.userId, action: v.id ? "category.updated" : "category.created", entityType: "Category", entityId: id, metadata: data });
    revalidatePath("/settings/categories");
  }, "Catégorie enregistrée");
}

/** Deletes an unused category; archives it if expenses reference it. */
export async function removeCategory(id: string) {
  return action(async () => {
    const ctx = await requireContext("categories:manage");
    const cat = await db.category.findFirstOrThrow({ where: { id, organizationId: ctx.orgId }, include: { _count: { select: { expenses: true, subExpenses: true, children: true } } } });
    const used = cat._count.expenses + cat._count.subExpenses + cat._count.children > 0;
    if (used) await db.category.update({ where: { id }, data: { archived: !cat.archived } });
    else await db.category.delete({ where: { id } });
    await audit({ orgId: ctx.orgId, userId: ctx.userId, action: used ? (cat.archived ? "category.unarchived" : "category.archived") : "category.deleted", entityType: "Category", entityId: id });
    revalidatePath("/settings/categories");
    return used ? (cat.archived ? "restored" : "archived") : "deleted";
  });
}

const RuleInput = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(1).max(80),
  field: z.enum(["MERCHANT", "MERCHANT_CONTAINS", "GMAIL_SENDER", "DESCRIPTION_CONTAINS", "CURRENCY", "AMOUNT_GT"]),
  value: z.string().trim().min(1).max(200),
  priority: z.coerce.number().int().min(0).max(1000),
  isActive: z.boolean(),
  categoryId: z.string().uuid().nullable(),
  projectId: z.string().uuid().nullable(),
  isPersonal: z.boolean().nullable(),
  tagIds: z.array(z.string().uuid()).max(10),
});

export async function saveRule(input: z.input<typeof RuleInput>) {
  return action(async () => {
    const ctx = await requireContext("categories:manage");
    const v = RuleInput.parse(input);
    if (v.field === "AMOUNT_GT" && !/^\d+(\.\d+)?$/.test(v.value)) throw new Error("Le montant doit être un nombre");
    if (v.categoryId) await db.category.findFirstOrThrow({ where: { id: v.categoryId, organizationId: ctx.orgId } });
    if (v.projectId) await db.project.findFirstOrThrow({ where: { id: v.projectId, organizationId: ctx.orgId } });
    if (v.tagIds.length) {
      const n = await db.tag.count({ where: { id: { in: v.tagIds }, organizationId: ctx.orgId } });
      if (n !== v.tagIds.length) throw new Error("Tag inconnu");
    }
    if (!v.categoryId && !v.projectId && v.isPersonal === null && !v.tagIds.length) throw new Error("Une règle doit comporter au moins une action");
    const { id, ...data } = v;
    if (id) {
      await db.classificationRule.findFirstOrThrow({ where: { id, organizationId: ctx.orgId } });
      await db.classificationRule.update({ where: { id }, data: { ...data, isLearned: false } });
    } else await db.classificationRule.create({ data: { ...data, organizationId: ctx.orgId } });
    await audit({ orgId: ctx.orgId, userId: ctx.userId, action: id ? "rule.updated" : "rule.created", entityType: "ClassificationRule", entityId: id, metadata: data });
    revalidatePath("/settings/categories");
  }, "Règle enregistrée");
}

export async function toggleRule(id: string, isActive: boolean) {
  return action(async () => {
    const ctx = await requireContext("categories:manage");
    await db.classificationRule.updateMany({ where: { id, organizationId: ctx.orgId }, data: { isActive } });
    await audit({ orgId: ctx.orgId, userId: ctx.userId, action: "rule.toggled", entityType: "ClassificationRule", entityId: id, metadata: { isActive } });
    revalidatePath("/settings/categories");
  });
}

export async function deleteRule(id: string) {
  return action(async () => {
    const ctx = await requireContext("categories:manage");
    await db.classificationRule.deleteMany({ where: { id, organizationId: ctx.orgId } });
    await audit({ orgId: ctx.orgId, userId: ctx.userId, action: "rule.deleted", entityType: "ClassificationRule", entityId: id });
    revalidatePath("/settings/categories");
  }, "Règle supprimée");
}

// Simple reference lists: projects, cost centers, tags, payment methods
const RefInput = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("project"), id: z.string().uuid().optional(), name: z.string().trim().min(1).max(80), code: optStr(30), color, archived: z.boolean().default(false) }),
  z.object({ kind: z.literal("costCenter"), id: z.string().uuid().optional(), name: z.string().trim().min(1).max(80), code: optStr(30) }),
  z.object({ kind: z.literal("tag"), id: z.string().uuid().optional(), name: z.string().trim().min(1).max(40), color }),
  z.object({
    kind: z.literal("paymentMethod"),
    id: z.string().uuid().optional(),
    label: z.string().trim().min(1).max(60),
    type: z.enum(["credit_card", "debit_card", "cash", "bank_transfer", "company_card", "other"]),
    last4: z.string().trim().regex(/^\d{4}$/, "Uniquement les 4 derniers chiffres").or(z.literal("")).transform((x) => x || null),
    isCompanyPaid: z.boolean(),
  }),
]);

export async function saveReference(input: z.input<typeof RefInput>) {
  return action(async () => {
    const ctx = await requireContext("categories:manage");
    const v = RefInput.parse(input);
    const orgId = ctx.orgId;
    try {
      switch (v.kind) {
        case "project": {
          const data = { name: v.name, code: v.code, color: v.color, archived: v.archived };
          if (v.id) { await db.project.findFirstOrThrow({ where: { id: v.id, organizationId: orgId } }); await db.project.update({ where: { id: v.id }, data }); }
          else await db.project.create({ data: { ...data, organizationId: orgId } });
          break;
        }
        case "costCenter": {
          const data = { name: v.name, code: v.code };
          if (v.id) { await db.costCenter.findFirstOrThrow({ where: { id: v.id, organizationId: orgId } }); await db.costCenter.update({ where: { id: v.id }, data }); }
          else await db.costCenter.create({ data: { ...data, organizationId: orgId } });
          break;
        }
        case "tag": {
          const data = { name: v.name, color: v.color };
          if (v.id) { await db.tag.findFirstOrThrow({ where: { id: v.id, organizationId: orgId } }); await db.tag.update({ where: { id: v.id }, data }); }
          else await db.tag.create({ data: { ...data, organizationId: orgId } });
          break;
        }
        case "paymentMethod": {
          const data = { label: v.label, type: v.type, last4: v.last4, isCompanyPaid: v.isCompanyPaid };
          if (v.id) { await db.paymentMethod.findFirstOrThrow({ where: { id: v.id, organizationId: orgId } }); await db.paymentMethod.update({ where: { id: v.id }, data }); }
          else await db.paymentMethod.create({ data: { ...data, organizationId: orgId } });
          break;
        }
      }
    } catch (e) {
      if ((e as { code?: string }).code === "P2002") throw new Error("Un élément portant ce nom existe déjà");
      throw e;
    }
    await audit({ orgId, userId: ctx.userId, action: `${v.kind}.${v.id ? "updated" : "created"}`, entityType: v.kind, entityId: v.id });
    revalidatePath("/settings/categories");
  }, "Enregistré");
}

export async function deleteReference(kind: "project" | "costCenter" | "tag" | "paymentMethod", id: string) {
  return action(async () => {
    const ctx = await requireContext("categories:manage");
    const where = { id, organizationId: ctx.orgId };
    if (kind === "project") {
      const used = await db.expense.count({ where: { projectId: id, deletedAt: null } });
      if (used) { await db.project.updateMany({ where, data: { archived: true } }); return "archived"; }
      await db.project.deleteMany({ where });
    } else if (kind === "costCenter") await db.costCenter.deleteMany({ where });
    else if (kind === "tag") await db.tag.deleteMany({ where });
    else await db.paymentMethod.deleteMany({ where });
    await audit({ orgId: ctx.orgId, userId: ctx.userId, action: `${kind}.deleted`, entityType: kind, entityId: id });
    revalidatePath("/settings/categories");
    return "deleted";
  });
}

// ───────────────────────────── Users ─────────────────────────────

const ROLES = Object.keys(ROLE_LABELS) as [Role, ...Role[]];
/** Roles beyond Owner / Administrator / Employee are part of "advanced roles" (Ultra plan). */
const ADVANCED_ROLES: Role[] = ["FINANCE_MANAGER", "ACCOUNTANT", "APPROVER", "READ_ONLY"];

export async function inviteUser(input: { email: string; role: string }) {
  return action(async () => {
    const ctx = await requireContext("users:manage");
    const v = z.object({ email: z.email().toLowerCase(), role: z.enum(ROLES) }).parse(input);
    if (v.role === "OWNER" && ctx.role !== "OWNER") throw new Error("Seul un propriétaire peut inviter un autre propriétaire");
    const existing = await db.organizationMember.findFirst({ where: { organizationId: ctx.orgId, user: { email: v.email }, isActive: true } });
    if (existing) throw new Error("Cette personne est déjà membre");
    if (ADVANCED_ROLES.includes(v.role)) await assertFeature(ctx.orgId, "approvalsAdvancedRoles");
    await assertSeatAvailable(ctx.orgId, "invite");
    const token = randomToken(24);
    await db.invitation.create({ data: { organizationId: ctx.orgId, email: v.email, role: v.role, tokenHash: sha256(token), expiresAt: new Date(Date.now() + 7 * 86400_000), invitedById: ctx.userId } });
    await audit({ orgId: ctx.orgId, userId: ctx.userId, action: "user.invited", metadata: { email: v.email, role: v.role } });
    revalidatePath("/settings/users");
    const base = process.env.APP_URL ?? "http://localhost:3000";
    const link = `${base}/invite/${token}`;
    let emailed = false;
    if (mailEnabled()) {
      const org = await db.organization.findUnique({ where: { id: ctx.orgId }, select: { name: true } });
      const { html, text } = emailContent({
        title: `Invitation à rejoindre ${org?.name ?? "un espace"} sur Impekko`,
        paragraphs: [`${ctx.user.name || ctx.user.email} vous invite à rejoindre l’espace « ${org?.name ?? ""} » sur Impekko, l’application de gestion des notes de frais.`, "L’invitation est valable 7 jours."],
        button: { label: "Accepter l’invitation", url: link },
        footnote: "Vous ne connaissez pas l’expéditeur ? Ignorez simplement cet e-mail.",
      });
      emailed = await sendMail({ to: v.email, replyTo: ctx.user.email, subject: `Invitation Impekko — ${org?.name ?? ""}`, html, text }).then(() => true, (e) => { console.error("[mail] invitation", (e as Error).message); return false; });
    }
    return { link, emailed };
  });
}

export async function revokeInvitation(id: string) {
  return action(async () => {
    const ctx = await requireContext("users:manage");
    await db.invitation.deleteMany({ where: { id, organizationId: ctx.orgId, acceptedAt: null } });
    await audit({ orgId: ctx.orgId, userId: ctx.userId, action: "user.invitation_revoked", entityId: id });
    revalidatePath("/settings/users");
  }, "Invitation révoquée");
}

async function assertNotLastOwner(orgId: string, memberId: string) {
  const m = await db.organizationMember.findFirstOrThrow({ where: { id: memberId, organizationId: orgId } });
  if (m.role === "OWNER") {
    const owners = await db.organizationMember.count({ where: { organizationId: orgId, role: "OWNER", isActive: true } });
    if (owners <= 1) throw new Error("Une organisation doit conserver au moins un propriétaire actif");
  }
  return m;
}

export async function changeMemberRole(memberId: string, role: string) {
  return action(async () => {
    const ctx = await requireContext("users:manage");
    const r = z.enum(ROLES).parse(role);
    const m = await db.organizationMember.findFirstOrThrow({ where: { id: memberId, organizationId: ctx.orgId } });
    if ((r === "OWNER" || m.role === "OWNER") && ctx.role !== "OWNER") throw new Error("Seul un propriétaire peut modifier le rôle d’un propriétaire");
    if (r !== "OWNER") await assertNotLastOwner(ctx.orgId, memberId);
    if (ADVANCED_ROLES.includes(r) && r !== m.role) await assertFeature(ctx.orgId, "approvalsAdvancedRoles");
    await db.organizationMember.update({ where: { id: memberId }, data: { role: r } });
    await audit({ orgId: ctx.orgId, userId: ctx.userId, action: "user.role_changed", entityType: "OrganizationMember", entityId: memberId, metadata: { from: m.role, to: r } });
    revalidatePath("/settings/users");
  }, "Rôle mis à jour");
}

export async function setMemberActive(memberId: string, isActive: boolean) {
  return action(async () => {
    const ctx = await requireContext("users:manage");
    const m = await db.organizationMember.findFirstOrThrow({ where: { id: memberId, organizationId: ctx.orgId } });
    if (m.userId === ctx.userId && !isActive) throw new Error("Vous ne pouvez pas vous désactiver vous-même");
    if (isActive && !m.isActive) await assertSeatAvailable(ctx.orgId, "join");
    if (!isActive) await assertNotLastOwner(ctx.orgId, memberId);
    if (m.role === "OWNER" && ctx.role !== "OWNER") throw new Error("Seul un propriétaire peut désactiver un propriétaire");
    await db.organizationMember.update({ where: { id: memberId }, data: { isActive } });
    if (!isActive) {
      // Revoke sessions that are pinned to this org (user may belong to other orgs).
      await db.session.deleteMany({ where: { userId: m.userId, OR: [{ activeOrganizationId: ctx.orgId }, { activeOrganizationId: null }] } });
    }
    await audit({ orgId: ctx.orgId, userId: ctx.userId, action: isActive ? "user.reactivated" : "user.deactivated", entityType: "OrganizationMember", entityId: memberId });
    revalidatePath("/settings/users");
  }, isActive ? "Utilisateur réactivé" : "Utilisateur désactivé");
}

export async function revokeUserSessions(memberId: string) {
  return action(async () => {
    const ctx = await requireContext("users:manage");
    const m = await db.organizationMember.findFirstOrThrow({ where: { id: memberId, organizationId: ctx.orgId } });
    const n = await db.session.deleteMany({ where: { userId: m.userId } });
    await audit({ orgId: ctx.orgId, userId: ctx.userId, action: "user.sessions_revoked", entityType: "OrganizationMember", entityId: memberId, metadata: { count: n.count } });
    revalidatePath("/settings/users");
    return n.count;
  });
}

// ───────────────────────────── Storage ─────────────────────────────

export async function updateRetention(years: number) {
  return action(async () => {
    const ctx = await requireContext("settings:org");
    const y = z.number().int().min(1).max(30).parse(years);
    await db.organizationSettings.update({ where: { organizationId: ctx.orgId }, data: { retentionYears: y } });
    await audit({ orgId: ctx.orgId, userId: ctx.userId, action: "settings.retention_updated", metadata: { years: y } });
    revalidatePath("/settings/storage");
  }, "Politique de conservation enregistrée");
}

export async function updateUploadLimit(mb: number) {
  return action(async () => {
    const ctx = await requireContext("settings:org");
    const v = z.number().int().min(1).max(100).parse(mb);
    await db.organizationSettings.update({ where: { organizationId: ctx.orgId }, data: { maxUploadMb: v } });
    await audit({ orgId: ctx.orgId, userId: ctx.userId, action: "settings.upload_limit_updated", metadata: { mb: v } });
    revalidatePath("/settings/storage");
  }, "Limite d’import enregistrée");
}

// ───────────────────────────── Invitations (accept) ─────────────────────────────

export async function acceptInvitation(token: string) {
  return action(async () => {
    const { auth } = await import("@/server/auth");
    const { headers } = await import("next/headers");
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session) throw new Error("Veuillez d’abord vous connecter");
    const inv = await db.invitation.findUnique({ where: { tokenHash: sha256(token) } });
    if (!inv || inv.acceptedAt || inv.expiresAt < new Date()) throw new Error("Cette invitation n’est pas valide ou a expiré");
    if (inv.email.toLowerCase() !== session.user.email.toLowerCase()) throw new Error(`Cette invitation a été envoyée à ${inv.email}. Connectez-vous avec cette adresse.`);
    const already = await db.organizationMember.findUnique({ where: { organizationId_userId: { organizationId: inv.organizationId, userId: session.user.id } } });
    if (!already?.isActive) await assertSeatAvailable(inv.organizationId, "join");
    await db.$transaction(async (tx) => {
      await tx.organizationMember.upsert({
        where: { organizationId_userId: { organizationId: inv.organizationId, userId: session.user.id } },
        create: { organizationId: inv.organizationId, userId: session.user.id, role: inv.role },
        update: { role: inv.role, isActive: true },
      });
      await tx.invitation.update({ where: { id: inv.id }, data: { acceptedAt: new Date() } });
      await tx.userSettings.upsert({ where: { userId: session.user.id }, create: { userId: session.user.id, activeOrganizationId: inv.organizationId }, update: { activeOrganizationId: inv.organizationId } });
    });
    await audit({ orgId: inv.organizationId, userId: session.user.id, action: "user.invitation_accepted", entityId: inv.id });
  });
}

// ───────────────────────────── Processing & automation ─────────────────────────────

const AutomationInput = z.object({
  processingMode: z.enum(["AUTOPILOT", "SMART_REVIEW", "MANUAL_REVIEW"]),
  autoAnalyze: z.boolean(),
  autoCategorize: z.boolean(),
  autoConvert: z.boolean(),
  duplicateDetection: z.boolean(),
  autoRetry: z.boolean(),
  autoValidateScore: z.number().int().min(50).max(100),
  reviewScore: z.number().int().min(0).max(100),
  reviewAboveAmount: z.string().trim().regex(/^\d+(\.\d{1,2})?$/, "Montant invalide").nullable(),
  reviewCategoryIds: z.array(z.string().uuid()).max(200),
  reviewMerchantIds: z.array(z.string().uuid()).max(500),
  reviewCreditNotes: z.boolean(),
}).refine((v) => v.reviewScore <= v.autoValidateScore, { message: "Le seuil de correction doit être inférieur ou égal au seuil de validation automatique" });

/** Changing the mode never touches expenses that are already validated: it only applies to the next documents. */
export async function updateAutomationSettings(input: z.input<typeof AutomationInput>) {
  return action(async () => {
    const ctx = await requireContext("settings:org");
    const v = AutomationInput.parse(input);
    const [cats, merchants] = await Promise.all([
      db.category.count({ where: { organizationId: ctx.orgId, id: { in: v.reviewCategoryIds } } }),
      db.merchant.count({ where: { organizationId: ctx.orgId, id: { in: v.reviewMerchantIds } } }),
    ]);
    if (cats !== v.reviewCategoryIds.length || merchants !== v.reviewMerchantIds.length) throw new Error("Référence invalide");
    await db.organizationSettings.upsert({ where: { organizationId: ctx.orgId }, create: { organizationId: ctx.orgId, ...v }, update: v });
    await audit({ orgId: ctx.orgId, userId: ctx.userId, action: "settings.automation_updated", metadata: { ...v, reviewCategoryIds: v.reviewCategoryIds.length, reviewMerchantIds: v.reviewMerchantIds.length } });
    revalidatePath("/settings/automation");
  }, "Paramètres d’automatisation enregistrés");
}

export async function updateNotifyMode(mode: string) {
  return action(async () => {
    const ctx = await requireContext();
    const notifyMode = z.enum(["ALL", "ANOMALIES", "DAILY_DIGEST", "WEEKLY_DIGEST", "ESSENTIAL_ONLY"]).parse(mode);
    await db.userSettings.upsert({ where: { userId: ctx.userId }, create: { userId: ctx.userId, notifyMode }, update: { notifyMode } });
  }, "Préférence enregistrée");
}
