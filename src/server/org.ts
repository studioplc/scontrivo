import "server-only";
import { db } from "./db";
import { CURRENCIES } from "@/lib/money";

export const DEFAULT_CATEGORIES: { name: string; icon: string; color: string; account?: string; subs?: string[]; reimbursable?: boolean }[] = [
  { name: "Voyages", icon: "plane", color: "#0EA5E9", account: "6100", subs: ["Visas et frais", "Bagages", "Assurance voyage"] },
  { name: "Hébergement", icon: "bed-double", color: "#8B5CF6", account: "6110", subs: ["Hôtel", "Résidence hôtelière"] },
  { name: "Vols", icon: "plane-takeoff", color: "#6366F1", account: "6120" },
  { name: "Transport terrestre", icon: "car-taxi-front", color: "#F59E0B", account: "6130", subs: ["Taxi", "VTC", "Train", "MTR / Métro", "Stationnement", "Carburant"] },
  { name: "Repas et réceptions", icon: "utensils", color: "#F43F5E", account: "6200", subs: ["Déjeuner d'affaires", "Dîner client", "Repas d'équipe", "Café"] },
  { name: "Fournitures de bureau", icon: "paperclip", color: "#64748B", account: "6300" },
  { name: "Logiciels et SaaS", icon: "app-window", color: "#6558F5", account: "6400", subs: ["Services d'IA", "Productivité", "Outils de développement"] },
  { name: "Cloud et hébergement", icon: "server", color: "#14B8A6", account: "6410" },
  { name: "Télécommunications", icon: "smartphone", color: "#06B6D4", account: "6500", subs: ["Mobile", "Internet"] },
  { name: "Marketing", icon: "megaphone", color: "#EC4899", account: "6600", subs: ["Publicité", "Événements", "Impression"] },
  { name: "Honoraires", icon: "briefcase", color: "#0F766E", account: "6700", subs: ["Juridique", "Comptabilité", "Conseil"] },
  { name: "Formation", icon: "graduation-cap", color: "#A855F7", account: "6800" },
  { name: "Matériel", icon: "monitor", color: "#475569", account: "1500" },
  { name: "Assurances", icon: "shield-check", color: "#22C55E", account: "6900" },
  { name: "Frais bancaires", icon: "landmark", color: "#78716C", account: "7000" },
  { name: "Abonnements", icon: "repeat", color: "#7C3AED", account: "6420" },
  { name: "Frais médicaux", icon: "stethoscope", color: "#10B981", account: "6950" },
  { name: "Dépenses personnelles", icon: "user", color: "#94A3B8", reimbursable: false },
  { name: "Autres", icon: "tag", color: "#9CA3AF", account: "6999" },
];

export const DEFAULT_RULES = [
  { name: "Uber → Transport terrestre", field: "MERCHANT_CONTAINS" as const, value: "uber", category: "Transport terrestre" },
  { name: "Anthropic → Logiciels et SaaS", field: "MERCHANT_CONTAINS" as const, value: "anthropic", category: "Logiciels et SaaS" },
  { name: "OVHcloud → Cloud et hébergement", field: "MERCHANT_CONTAINS" as const, value: "ovh", category: "Cloud et hébergement" },
];

export async function ensureCurrencies() {
  const count = await db.currency.count();
  if (count >= CURRENCIES.length) return;
  const { currencyDecimals } = await import("@/lib/money");
  await db.currency.createMany({ data: CURRENCIES.map((c) => ({ ...c, decimals: currencyDecimals(c.code) })), skipDuplicates: true });
}

function slugify(s: string) {
  return s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "org";
}

export async function createOrganization(userId: string, input: { name: string; baseCurrency?: string; timezone?: string; country?: string | null; isDemo?: boolean }) {
  await ensureCurrencies();
  let slug = slugify(input.name);
  if (await db.organization.findUnique({ where: { slug } })) slug = `${slug}-${Math.random().toString(36).slice(2, 7)}`;
  const org = await db.organization.create({
    data: {
      name: input.name,
      slug,
      baseCurrency: input.baseCurrency ?? "EUR",
      timezone: input.timezone ?? "Europe/Paris",
      country: input.country ?? "FR",
      isDemo: !!input.isDemo,
      members: { create: { userId, role: "OWNER" } },
      settings: { create: {} },
    },
  });
  let order = 0;
  const ids = new Map<string, string>();
  for (const c of DEFAULT_CATEGORIES) {
    const parent = await db.category.create({ data: { organizationId: org.id, name: c.name, icon: c.icon, color: c.color, accountCode: c.account, sortOrder: order++, reimbursable: c.reimbursable ?? true } });
    ids.set(c.name, parent.id);
    for (const s of c.subs ?? []) await db.category.create({ data: { organizationId: org.id, parentId: parent.id, name: s, icon: c.icon, color: c.color, accountCode: c.account, sortOrder: order++ } });
  }
  for (const r of DEFAULT_RULES) await db.classificationRule.create({ data: { organizationId: org.id, name: r.name, field: r.field, value: r.value, categoryId: ids.get(r.category), priority: 50 } });
  // Shared methods (company card, cash) + one personal card for the creator, set as their default.
  await db.paymentMethod.createMany({
    data: [
      { organizationId: org.id, label: "Carte d'entreprise", type: "company_card", isCompanyPaid: true, color: "#0EA5E9" },
      { organizationId: org.id, label: "Espèces", type: "cash", color: "#10B981" },
    ],
  });
  const mine = await db.paymentMethod.create({ data: { organizationId: org.id, ownerId: userId, label: "Ma carte personnelle", type: "credit_card", color: "#6558F5" } });
  await db.organizationMember.updateMany({ where: { organizationId: org.id, userId }, data: { defaultPaymentMethodId: mine.id } });
  await db.userSettings.upsert({ where: { userId }, create: { userId, activeOrganizationId: org.id }, update: { activeOrganizationId: org.id } });
  return org;
}
