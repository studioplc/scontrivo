/**
 * Demo data seed — fictional data for demos and local development ONLY.
 *   pnpm db:seed:demo            (refuses NODE_ENV=production unless --force-demo)
 * Idempotent: re-running wipes the previous demo rows (isDemo / source DEMO) of the demo org first.
 * No network calls: exchange rates are synthetic and stored with source "demo seed".
 */
import { randomUUID, createHash } from "node:crypto";
import sharp from "sharp";
import Decimal from "decimal.js";
import { hashPassword } from "better-auth/crypto";
import { db } from "@/server/db";
import { createOrganization } from "@/server/org";
import { storage } from "@/server/storage";
import { analyze, optimize, thumbnail } from "@/server/documents/image";
import { normalizeMerchant } from "@/server/expenses/merchants";
import type { Role, ReimbursementStatus, AnalysisStatus, ReportStatus } from "@/generated/prisma/enums";
import type { Prisma } from "@/generated/prisma/client";

if (process.env.NODE_ENV === "production" && !process.argv.includes("--force-demo")) {
  console.error("Refusing to seed demo data in production. Pass --force-demo if you really mean it.");
  process.exit(1);
}

const ORG_NAME = "Harbour Ventures Ltd";
const PASSWORD = "DemoPassword-2026";
const SOURCE = "demo seed";
const TODAY = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate()));

// ── deterministic RNG ──
let seed = 20261203;
const rnd = () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = <T,>(a: readonly T[]) => a[Math.floor(rnd() * a.length)]!;
const between = (min: number, max: number) => min + rnd() * (max - min);
const daysAgo = (n: number) => new Date(TODAY.getTime() - n * 86400_000);
const ymd = (d: Date) => d.toISOString().slice(0, 10);
const D = (v: Decimal.Value) => new Decimal(v);
const DEC: Record<string, number> = { JPY: 0 };
const money = (v: Decimal.Value, cur: string) => D(v).toDecimalPlaces(DEC[cur] ?? 2, Decimal.ROUND_HALF_UP);

// ── FX (1 unit of currency → HKD) with a gentle deterministic drift ──
const FX_BASE: Record<string, number> = { USD: 7.79, EUR: 8.42, GBP: 9.86, JPY: 0.0521, CNY: 1.077 };
function fxRate(cur: string, d: Date) {
  const t = d.getTime() / 86400_000;
  const drift = cur === "USD" ? 0.002 * Math.sin(t / 40) : 0.018 * Math.sin(t / 37 + cur.length) + 0.006 * Math.cos(t / 9);
  return D(FX_BASE[cur]!).mul(1 + drift).toDecimalPlaces(cur === "JPY" ? 6 : 4);
}
/** ECB-style fixing date: weekends use the previous Friday. */
function fixingDate(d: Date) {
  const day = d.getUTCDay();
  return day === 0 ? new Date(d.getTime() - 2 * 86400_000) : day === 6 ? new Date(d.getTime() - 86400_000) : d;
}

// ── Suppliers ──
type Sup = {
  name: string; cat: string; sub?: string; cur: string; min: number; max: number; country: string; pay: string[];
  items?: [string, number][]; service?: boolean; personalChance?: number; company?: boolean; desc: string; doc?: string;
};
const SUPPLIERS: Sup[] = [
  { name: "Lung King Heen", cat: "Meals & Entertainment", sub: "Client Dinner", cur: "HKD", min: 900, max: 3800, country: "HK", pay: ["credit_card"], service: true, desc: "Client lunch — dim sum", items: [["Har gow (4)", 98], ["Siu mai (4)", 88], ["Barbecued pork bun", 78], ["Crispy suckling pig", 380], ["Steamed garoupa", 680], ["Jasmine tea (per person)", 45]], doc: "restaurant_bill" },
  { name: "Maxim's Palace", cat: "Meals & Entertainment", sub: "Team Meal", cur: "HKD", min: 400, max: 1600, country: "HK", pay: ["credit_card", "octopus"], service: true, desc: "Team dim sum", items: [["Shrimp dumplings", 52], ["Rice noodle rolls", 46], ["Egg tarts", 36], ["Fried rice", 128], ["Pu-erh tea", 18]], doc: "restaurant_bill" },
  { name: "Pret A Manger", cat: "Meals & Entertainment", sub: "Coffee", cur: "HKD", min: 45, max: 160, country: "HK", pay: ["octopus", "apple_pay"], desc: "Breakfast meeting", items: [["Flat white", 42], ["Croissant", 28], ["Chicken sandwich", 58]], personalChance: 0.25 },
  { name: "Starbucks", cat: "Meals & Entertainment", sub: "Coffee", cur: "HKD", min: 38, max: 140, country: "HK", pay: ["octopus", "apple_pay"], desc: "Coffee with prospect", items: [["Caffè latte (grande)", 44], ["Americano", 36], ["Banana cake", 30]], personalChance: 0.3 },
  { name: "Mandarin Oriental Hong Kong", cat: "Meals & Entertainment", sub: "Client Dinner", cur: "HKD", min: 1800, max: 6200, country: "HK", pay: ["credit_card"], service: true, desc: "Client dinner", items: [["Tasting menu", 1688], ["Wine pairing", 880], ["Sparkling water", 85]], doc: "restaurant_bill" },
  { name: "The Peninsula Hong Kong", cat: "Meals & Entertainment", sub: "Business Lunch", cur: "HKD", min: 700, max: 2400, country: "HK", pay: ["credit_card"], service: true, desc: "Afternoon tea with partner", items: [["Afternoon tea set for two", 1088], ["Champagne glass", 268]], doc: "restaurant_bill" },
  { name: "Deliveroo", cat: "Meals & Entertainment", sub: "Team Meal", cur: "HKD", min: 120, max: 680, country: "HK", pay: ["credit_card"], desc: "Late working dinner", items: [["Poke bowl", 128], ["Pad thai", 112], ["Delivery fee", 15]], personalChance: 0.35 },
  { name: "foodpanda", cat: "Meals & Entertainment", sub: "Team Meal", cur: "HKD", min: 90, max: 520, country: "HK", pay: ["credit_card"], desc: "Lunch delivery", items: [["Char siu rice", 58], ["Wonton noodles", 52], ["Milk tea", 22]], personalChance: 0.4 },
  { name: "Uber", cat: "Ground Transportation", sub: "Ride-hailing", cur: "HKD", min: 65, max: 320, country: "HK", pay: ["credit_card"], desc: "Ride to client office" },
  { name: "HKTaxi", cat: "Ground Transportation", sub: "Taxi", cur: "HKD", min: 38, max: 260, country: "HK", pay: ["cash", "octopus"], desc: "Taxi to Central" },
  { name: "MTR Corporation", cat: "Ground Transportation", sub: "MTR / Metro", cur: "HKD", min: 12, max: 115, country: "HK", pay: ["octopus"], desc: "Airport Express", items: [["Airport Express single", 115]] },
  { name: "Citybus", cat: "Ground Transportation", sub: "Taxi", cur: "HKD", min: 8, max: 48, country: "HK", pay: ["octopus"], desc: "Bus fare" },
  { name: "Cathay Pacific", cat: "Flights", cur: "HKD", min: 3200, max: 14800, country: "HK", pay: ["credit_card"], desc: "Return flight", doc: "flight_ticket", items: [["Base fare", 0], ["Fuel surcharge", 0], ["Airport tax", 0]] },
  { name: "Hong Kong Airlines", cat: "Flights", cur: "HKD", min: 1800, max: 6400, country: "HK", pay: ["credit_card"], desc: "Regional flight", doc: "flight_ticket" },
  { name: "Marriott Tokyo", cat: "Accommodation", sub: "Hotel", cur: "JPY", min: 38000, max: 156000, country: "JP", pay: ["credit_card"], desc: "Hotel stay — Tokyo", doc: "hotel_folio", items: [["Room night", 32000], ["Breakfast", 3800], ["Accommodation tax", 200]] },
  { name: "JR East", cat: "Ground Transportation", sub: "Train", cur: "JPY", min: 1400, max: 14600, country: "JP", pay: ["credit_card"], desc: "Shinkansen ticket", doc: "train_ticket" },
  { name: "Eurostar", cat: "Ground Transportation", sub: "Train", cur: "EUR", min: 89, max: 320, country: "FR", pay: ["credit_card"], desc: "Paris–London train", doc: "train_ticket" },
  { name: "SNCF Connect", cat: "Ground Transportation", sub: "Train", cur: "EUR", min: 35, max: 180, country: "FR", pay: ["credit_card"], desc: "TGV ticket", doc: "train_ticket" },
  { name: "Le Petit Bistrot Paris", cat: "Meals & Entertainment", sub: "Business Lunch", cur: "EUR", min: 45, max: 210, country: "FR", pay: ["credit_card"], desc: "Lunch with supplier", items: [["Menu du jour", 26], ["Verre de vin", 8], ["Café", 3]] },
  { name: "The Savoy London", cat: "Accommodation", sub: "Hotel", cur: "GBP", min: 420, max: 1650, country: "GB", pay: ["credit_card"], desc: "Hotel — London", doc: "hotel_folio" },
  { name: "Didi Chuxing", cat: "Ground Transportation", sub: "Ride-hailing", cur: "CNY", min: 18, max: 160, country: "CN", pay: ["alipay", "wechat_pay"], desc: "Ride in Shenzhen" },
  { name: "Haidilao Shenzhen", cat: "Meals & Entertainment", sub: "Client Dinner", cur: "CNY", min: 320, max: 1500, country: "CN", pay: ["wechat_pay", "alipay"], desc: "Hotpot with factory team", items: [["Hotpot base", 68], ["Beef slices", 98], ["Shrimp paste", 58], ["Vegetable platter", 48]] },
  { name: "HKT", cat: "Telecommunications", sub: "Internet", cur: "HKD", min: 288, max: 288, country: "HK", pay: ["credit_card"], desc: "Office broadband", company: true, doc: "invoice" },
  { name: "CSL Mobile", cat: "Telecommunications", sub: "Mobile", cur: "HKD", min: 198, max: 398, country: "HK", pay: ["credit_card"], desc: "Mobile plan", doc: "invoice" },
  { name: "Fortress", cat: "Equipment", cur: "HKD", min: 680, max: 12800, country: "HK", pay: ["credit_card"], desc: "Monitor / peripherals", items: [["27\" 4K monitor", 3280], ["USB-C hub", 498], ["Wireless keyboard", 699]], doc: "invoice" },
  { name: "Apple Store IFC", cat: "Equipment", cur: "HKD", min: 1499, max: 21999, country: "HK", pay: ["credit_card"], desc: "Laptop accessories", items: [["MagSafe charger", 399], ["AppleCare+", 1499], ["USB-C cable", 179]], doc: "invoice", personalChance: 0.2 },
  { name: "Commercial Press", cat: "Office Supplies", cur: "HKD", min: 45, max: 620, country: "HK", pay: ["octopus", "credit_card"], desc: "Stationery", items: [["A4 notebooks", 38], ["Pens (box)", 56], ["Printer paper", 89]] },
  { name: "Amazon Web Services", cat: "Cloud & Hosting", cur: "USD", min: 40, max: 420, country: "US", pay: ["credit_card"], desc: "AWS usage", company: true, doc: "invoice" },
  { name: "HSBC", cat: "Banking Fees", cur: "HKD", min: 25, max: 380, country: "HK", pay: ["bank_transfer"], desc: "Telegraphic transfer fee", company: true, doc: "bank_statement" },
  { name: "Watsons", cat: "Medical", cur: "HKD", min: 35, max: 420, country: "HK", pay: ["octopus"], desc: "Pharmacy", personalChance: 0.85 },
  { name: "HKTDC", cat: "Marketing", sub: "Events", cur: "HKD", min: 1800, max: 9800, country: "HK", pay: ["credit_card"], desc: "Trade fair booth fee", doc: "invoice" },
  { name: "Udemy", cat: "Training", cur: "USD", min: 15, max: 140, country: "US", pay: ["credit_card"], desc: "Online course" },
];
type SubDef = { name: string; cat: string; sub?: string; cur: string; amount: number; day: number; country: string; desc: string; jitter?: number };
const SUBSCRIPTIONS: SubDef[] = [
  { name: "Anthropic", cat: "Software & SaaS", sub: "AI Services", cur: "USD", amount: 100, day: 3, country: "US", desc: "Claude API credits", jitter: 0.6 },
  { name: "Notion", cat: "Software & SaaS", sub: "Productivity", cur: "USD", amount: 40, day: 7, country: "US", desc: "Notion Plus — 4 seats" },
  { name: "Google Workspace", cat: "Software & SaaS", sub: "Productivity", cur: "HKD", amount: 576, day: 1, country: "IE", desc: "Workspace Business Standard — 4 users" },
  { name: "OVHcloud", cat: "Cloud & Hosting", cur: "EUR", amount: 35.99, day: 12, country: "FR", desc: "VPS & domain hosting" },
  { name: "Figma", cat: "Software & SaaS", sub: "Developer Tools", cur: "USD", amount: 45, day: 18, country: "US", desc: "Figma Professional — 3 editors" },
];

// ── Receipt image rendering ──
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
function receiptSvg(r: { merchant: string; address: string; date: string; time: string; no: string; currency: string; lines: { d: string; q: number; a: string }[]; subtotal: string; service?: string; tax?: string; total: string; pay: string; tilt: number }) {
  const W = 620; let y = 120;
  const rows: string[] = [];
  const text = (x: number, s: string, opts = "") => rows.push(`<text x="${x}" y="${y}" ${opts}>${esc(s)}</text>`);
  for (const l of r.lines) { text(40, `${l.q} x ${l.d}`.slice(0, 38)); text(W - 40, l.a, `text-anchor="end"`); y += 32; }
  y += 8; rows.push(`<line x1="40" x2="${W - 40}" y1="${y - 18}" y2="${y - 18}" stroke="#999" stroke-dasharray="6 5"/>`);
  text(40, "Subtotal"); text(W - 40, r.subtotal, `text-anchor="end"`); y += 32;
  if (r.service) { text(40, "Service charge 10%"); text(W - 40, r.service, `text-anchor="end"`); y += 32; }
  if (r.tax) { text(40, "Tax"); text(W - 40, r.tax, `text-anchor="end"`); y += 32; }
  y += 8; text(40, "TOTAL", `font-weight="700" font-size="30"`); text(W - 40, `${r.currency} ${r.total}`, `text-anchor="end" font-weight="700" font-size="30"`); y += 44;
  text(40, `Paid by ${r.pay.replace(/_/g, " ")}`); y += 30;
  text(W / 2, "Thank you — DEMO RECEIPT", `text-anchor="middle" fill="#888" font-size="20"`); y += 40;
  const H = y + 260;
  const header = `<text x="${W / 2}" y="60" text-anchor="middle" font-size="34" font-weight="700">${esc(r.merchant)}</text>
    <text x="${W / 2}" y="92" text-anchor="middle" font-size="18" fill="#555">${esc(r.address)}</text>`;
  const meta = `<text x="40" y="${H - 200}" font-size="20" fill="#444">Date ${r.date}  ${r.time}</text><text x="40" y="${H - 170}" font-size="20" fill="#444">Receipt #${esc(r.no)}</text>`;
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W + 200}" height="${H + 200}">
    <rect width="100%" height="100%" fill="#7a6e63"/>
    <g transform="translate(100 100) rotate(${r.tilt} ${W / 2} ${H / 2})">
      <rect width="${W}" height="${H}" fill="#fbfaf6"/>
      <g font-family="Courier New, monospace" font-size="24" fill="#1d1d1d">${header}${rows.join("")}${meta}</g>
    </g></svg>`);
}

// ── helpers ──
async function ensureUser(email: string, name: string) {
  const existing = await db.user.findUnique({ where: { email } });
  if (existing) return existing;
  const user = await db.user.create({ data: { email, name, emailVerified: true } });
  await db.account.create({ data: { userId: user.id, accountId: user.id, providerId: "credential", password: await hashPassword(PASSWORD) } });
  return user;
}

async function main() {
  const t0 = Date.now();
  const owner = await ensureUser("owner@demo.test", "Demo Owner");
  const finance = await ensureUser("finance@demo.test", "Mei Chan");
  const approver = await ensureUser("approver@demo.test", "Daniel Wong");
  const employee = await ensureUser("employee@demo.test", "Sophie Martin");

  let org = await db.organization.findFirst({ where: { name: ORG_NAME, members: { some: { userId: owner.id } } } });
  if (!org) org = await createOrganization(owner.id, { name: ORG_NAME, baseCurrency: "HKD", timezone: "Asia/Hong_Kong", country: "HK", isDemo: true });
  const orgId = org.id;
  await db.organization.update({ where: { id: orgId }, data: { isDemo: true, address: "18/F, 8 Queen's Road Central, Hong Kong", companyId: "BR 71234567" } });
  const members: [string, Role][] = [[owner.id, "OWNER"], [finance.id, "FINANCE_MANAGER"], [approver.id, "APPROVER"], [employee.id, "EMPLOYEE"]];
  for (const [userId, role] of members) {
    await db.organizationMember.upsert({ where: { organizationId_userId: { organizationId: orgId, userId } }, create: { organizationId: orgId, userId, role }, update: { role, isActive: true } });
    await db.userSettings.upsert({ where: { userId }, create: { userId, activeOrganizationId: orgId }, update: {} });
  }

  // ── wipe previous demo data ──
  const store = storage();
  const oldExpenses = await db.expense.findMany({ where: { organizationId: orgId, isDemo: true }, select: { id: true } });
  const oldReports = await db.expenseReport.findMany({ where: { organizationId: orgId, isDemo: true }, select: { id: true } });
  const oldDocs = await db.document.findMany({ where: { organizationId: orgId, source: "DEMO" }, select: { id: true, storageKey: true, optimizedKey: true, thumbnailKey: true } });
  const hrefs = [...oldExpenses.map((e) => `/expenses/${e.id}`), ...oldReports.map((r) => `/reports/${r.id}`), "/inbox", "/settings/ai", "/analytics"];
  await db.notification.deleteMany({ where: { organizationId: orgId, OR: [{ href: { in: hrefs } }, { type: { startsWith: "demo" } }] } });
  const ids = oldExpenses.map((e) => e.id);
  await db.duplicateCandidate.deleteMany({ where: { organizationId: orgId, OR: [{ expenseAId: { in: ids } }, { expenseBId: { in: ids } }] } });
  await db.expenseReport.deleteMany({ where: { id: { in: oldReports.map((r) => r.id) } } });
  await db.document.deleteMany({ where: { id: { in: oldDocs.map((d) => d.id) } } });
  for (const d of oldDocs) for (const k of [d.storageKey, d.optimizedKey, d.thumbnailKey]) if (k) await store.delete(k);
  await db.expense.deleteMany({ where: { id: { in: ids } } });
  await db.subscription.deleteMany({ where: { organizationId: orgId } });
  await db.budget.deleteMany({ where: { organizationId: orgId, name: { in: ["Travel — monthly", "Meals — monthly", "Software — monthly", "Tokyo Roadshow"] } } });
  await db.exchangeRate.deleteMany({ where: { source: SOURCE } });

  // ── reference data ──
  const cats = await db.category.findMany({ where: { organizationId: orgId } });
  const catId = (name: string, parent?: string) => {
    const p = cats.find((c) => !c.parentId && c.name === name);
    if (!parent) return p?.id ?? null;
    return cats.find((c) => c.parentId === p?.id && c.name === parent)?.id ?? null;
  };
  const acct = (name: string) => cats.find((c) => !c.parentId && c.name === name)?.accountCode ?? null;
  const projectDefs = [["Tokyo Roadshow", "TKY26", "#F43F5E"], ["Website Revamp", "WEB26", "#0EA5E9"], ["Client Alpha", "ALPHA", "#10B981"]] as const;
  const projects: Record<string, string> = {};
  for (const [name, code, color] of projectDefs) projects[name] = (await db.project.upsert({ where: { organizationId_name: { organizationId: orgId, name } }, create: { organizationId: orgId, name, code, color }, update: {} })).id;
  const cc = await db.costCenter.upsert({ where: { organizationId_name: { organizationId: orgId, name: "Sales" } }, create: { organizationId: orgId, name: "Sales", code: "CC-100" }, update: {} });
  await db.costCenter.upsert({ where: { organizationId_name: { organizationId: orgId, name: "Operations" } }, create: { organizationId: orgId, name: "Operations", code: "CC-200" }, update: {} });
  const tagClient = await db.tag.upsert({ where: { organizationId_name: { organizationId: orgId, name: "client-facing" } }, create: { organizationId: orgId, name: "client-facing", color: "#635BFF" }, update: {} });
  const tagTrip = await db.tag.upsert({ where: { organizationId_name: { organizationId: orgId, name: "business-trip" } }, create: { organizationId: orgId, name: "business-trip", color: "#F59E0B" }, update: {} });
  const pms = await db.paymentMethod.findMany({ where: { organizationId: orgId } });
  const pmPersonal = pms.find((p) => p.label === "Personal card")?.id ?? null;
  const pmCompany = pms.find((p) => p.label === "Company card")?.id ?? null;
  await db.paymentMethod.updateMany({ where: { id: pmCompany ?? "" }, data: { last4: "4821" } });

  const merchantIds = new Map<string, string>();
  for (const s of [...SUPPLIERS, ...SUBSCRIPTIONS]) {
    const normalizedName = normalizeMerchant(s.name) || s.name.toLowerCase();
    const m = await db.merchant.upsert({
      where: { organizationId_normalizedName: { organizationId: orgId, normalizedName } },
      create: { organizationId: orgId, name: s.name, normalizedName, country: s.country, defaultCategoryId: catId(s.cat) },
      update: { country: s.country },
    });
    merchantIds.set(s.name, m.id);
  }
  await db.merchantAlias.upsert({ where: { merchantId_normalized: { merchantId: merchantIds.get("Uber")!, normalized: "uber hk" } }, create: { merchantId: merchantIds.get("Uber")!, alias: "UBER *TRIP HK", normalized: "uber hk" }, update: {} });

  const maxNum = (await db.expense.aggregate({ where: { organizationId: orgId }, _max: { number: true } }))._max.number ?? 0;
  let number = maxNum;
  const rates = new Map<string, { base: string; date: Date; rate: Decimal }>();

  type Plan = {
    sup: { name: string; cat: string; sub?: string; cur: string; country: string; desc: string; doc?: string };
    date: Date; time: string; total: Decimal; subtotal: Decimal; service: Decimal | null; lines: { d: string; q: number; unit: Decimal; a: Decimal }[];
    pay: string; ownerId: string; personal: boolean; company: boolean; projectId: string | null; subscription?: string;
  };
  const plans: Plan[] = [];

  // Subscriptions: monthly for 12 months
  for (const s of SUBSCRIPTIONS) {
    for (let m = 0; m < 12; m++) {
      const d = new Date(Date.UTC(TODAY.getUTCFullYear(), TODAY.getUTCMonth() - m, s.day));
      if (d > TODAY) continue;
      const amt = money(s.amount * (s.jitter ? between(1 - s.jitter, 1 + s.jitter * 1.5) : m >= 9 && s.name === "Notion" ? 0.8 : 1), s.cur);
      plans.push({ sup: { ...s, doc: "subscription_invoice" }, date: d, time: "00:0" + (m % 9), total: amt, subtotal: amt, service: null, lines: [{ d: s.desc, q: 1, unit: amt, a: amt }], pay: "credit_card", ownerId: owner.id, personal: false, company: true, projectId: null, subscription: s.name });
    }
  }
  // One-off expenses
  const owners = [owner.id, owner.id, owner.id, employee.id, employee.id, finance.id, approver.id];
  const tokyoStart = 250, tokyoEnd = 243; // a trip ~8 months ago
  const target = 135;
  for (let i = 0; i < target; i++) {
    let sup = pick(SUPPLIERS);
    let age = Math.floor(between(0, 365));
    // Tokyo roadshow cluster
    if (i < 10) { sup = pick(SUPPLIERS.filter((s) => s.cur === "JPY" || s.name === "Cathay Pacific")); age = Math.floor(between(tokyoEnd, tokyoStart)); }
    // Paris/London trip cluster
    else if (i < 18) { sup = pick(SUPPLIERS.filter((s) => ["EUR", "GBP"].includes(s.cur))); age = Math.floor(between(120, 128)); }
    // Shenzhen visits
    else if (i < 24) { sup = pick(SUPPLIERS.filter((s) => s.cur === "CNY")); age = Math.floor(between(40, 75)); }
    // day-to-day spend is mostly local (HKD)
    else if (rnd() < 0.7) sup = pick(SUPPLIERS.filter((s) => s.cur === "HKD"));
    const date = daysAgo(age);
    let lines: Plan["lines"] = [];
    let subtotal: Decimal;
    if (sup.items && sup.items.some(([, p]) => p > 0) && rnd() < 0.85) {
      const n = Math.min(sup.items.length, 1 + Math.floor(rnd() * sup.items.length));
      const chosen = [...sup.items].sort(() => rnd() - 0.5).slice(0, n);
      lines = chosen.map(([d, p]) => { const q = p > 300 ? 1 : 1 + Math.floor(rnd() * 3); const unit = money(p * between(0.95, 1.1), sup.cur); return { d, q, unit, a: money(unit.mul(q), sup.cur) }; });
      subtotal = lines.reduce((s, l) => s.plus(l.a), D(0));
      if (subtotal.lt(sup.min)) { const scale = D(sup.min).div(subtotal).ceil().toNumber(); lines = lines.map((l) => ({ ...l, q: l.q * scale, a: money(l.unit.mul(l.q * scale), sup.cur) })); subtotal = lines.reduce((s, l) => s.plus(l.a), D(0)); }
    } else {
      subtotal = money(between(sup.min, sup.max), sup.cur);
      if (sup.cur === "HKD" && subtotal.gt(100)) subtotal = subtotal.toDecimalPlaces(0);
      lines = [{ d: sup.desc, q: 1, unit: subtotal, a: subtotal }];
    }
    const service = sup.service ? money(subtotal.mul(0.1), sup.cur) : null;
    const total = subtotal.plus(service ?? 0);
    const personal = rnd() < (sup.personalChance ?? 0.04);
    const project = i < 10 ? projects["Tokyo Roadshow"] : sup.cat === "Marketing" ? projects["Website Revamp"] : sup.cat.startsWith("Meals") && rnd() < 0.25 ? projects["Client Alpha"] : null;
    plans.push({ sup, date, time: `${String(8 + Math.floor(rnd() * 13)).padStart(2, "0")}:${String(Math.floor(rnd() * 60)).padStart(2, "0")}`, total, subtotal, service, lines, pay: pick(sup.pay), ownerId: i < 10 ? owner.id : pick(owners), personal, company: !!sup.company, projectId: personal ? null : project });
  }
  plans.sort((a, b) => a.date.getTime() - b.date.getTime());

  // ── create expenses ──
  const created: { id: string; plan: Plan; status: AnalysisStatus; reimb: ReimbursementStatus; number: number }[] = [];
  let receiptsMade = 0;
  for (const [idx, p] of plans.entries()) {
    number++;
    const age = (TODAY.getTime() - p.date.getTime()) / 86400_000;
    const status: AnalysisStatus = age > 45 ? (rnd() < 0.96 ? "VALIDATED" : "READY") : rnd() < 0.35 ? "NEEDS_REVIEW" : rnd() < 0.5 ? "READY" : "VALIDATED";
    let rate: Decimal | null = null, rateDate: Date | null = null;
    if (p.sup.cur !== "HKD") {
      rateDate = fixingDate(p.date);
      rate = fxRate(p.sup.cur, rateDate);
      rates.set(`${p.sup.cur}|${ymd(rateDate)}`, { base: p.sup.cur, date: rateDate, rate });
    }
    const base = rate ? money(p.total.mul(rate), "HKD") : p.total;
    const reimbursable = !p.personal && !p.company;
    const reimb: ReimbursementStatus = !reimbursable ? "NOT_REIMBURSABLE" : "PENDING";
    const catName = p.personal ? "Personal" : p.sup.cat;
    const searchText = [p.sup.name, p.sup.desc, p.sup.cur, p.total.toFixed(2), ...p.lines.map((l) => l.d)].join(" ").toLowerCase();
    const e = await db.expense.create({
      data: {
        number, organizationId: orgId, ownerId: p.ownerId, status, documentType: p.sup.doc ?? "receipt",
        merchantId: merchantIds.get(p.sup.name), merchantName: p.sup.name, description: p.sup.desc,
        invoiceNumber: p.sup.doc?.includes("invoice") ? `INV-${p.date.getUTCFullYear()}${String(1000 + idx)}` : null,
        receiptNumber: `R${String(Math.floor(rnd() * 900000) + 100000)}`,
        transactionDate: p.date, transactionTime: p.time, country: p.sup.country, language: p.sup.country === "FR" ? "fr" : p.sup.country === "JP" ? "ja" : p.sup.country === "CN" ? "zh-Hans" : "en",
        currency: p.sup.cur, subtotal: p.subtotal.toString(), serviceCharge: p.service?.toString() ?? null, taxTotal: p.sup.cur === "EUR" || p.sup.cur === "GBP" ? money(p.total.div(6), p.sup.cur).toString() : null,
        tip: null, discount: null, total: p.total.toString(),
        baseCurrency: "HKD", baseAmount: base.toString(), fxRate: rate?.toString() ?? "1", fxRateDate: rateDate ?? p.date, fxSource: rate ? SOURCE : "identity",
        conversionMode: rate ? "AUTO_HISTORICAL" : "SAME_CURRENCY", fxLocked: status === "VALIDATED",
        paymentMethodId: p.company ? pmCompany : p.pay === "credit_card" ? pmPersonal : null, paymentType: p.pay, cardLast4: p.pay === "credit_card" ? (p.company ? "4821" : "1093") : null,
        categoryId: catId(catName), subcategoryId: p.personal ? null : p.sup.sub ? catId(p.sup.cat, p.sup.sub) : null,
        classificationSource: pick(["ai", "ai", "ai", "rule", "learned"]), projectId: p.projectId, costCenterId: p.sup.cat.startsWith("Meals") ? cc.id : null, accountCode: acct(catName),
        isPersonal: p.personal, isCompanyPaid: p.company, reimbursementStatus: reimb,
        validatedAt: status === "VALIDATED" ? new Date(p.date.getTime() + 2 * 86400_000) : null, validatedById: status === "VALIDATED" ? p.ownerId : null,
        searchText, isDemo: true, createdAt: new Date(p.date.getTime() + 3600_000 * 10), subscriptionId: null,
        lineItems: { create: p.lines.map((l, i) => ({ position: i, description: l.d, quantity: String(l.q), unitPrice: l.unit.toString(), amount: l.a.toString() })) },
        tags: p.projectId === projects["Tokyo Roadshow"] ? { create: [{ tagId: tagTrip.id }] } : p.sup.sub === "Client Dinner" ? { create: [{ tagId: tagClient.id }] } : undefined,
        revisions: { create: { source: "ai", changes: { created: { from: null, to: "AI extraction (demo)" } }, createdAt: p.date } },
      },
    });
    created.push({ id: e.id, plan: p, status, reimb, number });

    // Receipt images for ~45 expenses (+ all recent ones under review)
    const wantImage = (receiptsMade < 48 && (rnd() < 0.3 || age < 30)) || status === "NEEDS_REVIEW";
    if (wantImage) {
      receiptsMade++;
      const svg = receiptSvg({
        merchant: p.sup.name, address: p.sup.country === "HK" ? "Central, Hong Kong" : p.sup.country === "JP" ? "Chiyoda-ku, Tokyo" : p.sup.country === "FR" ? "75008 Paris" : p.sup.country === "GB" ? "Strand, London WC2R" : p.sup.country === "CN" ? "Futian, Shenzhen" : "Online",
        date: ymd(p.date), time: p.time, no: `${number}`, currency: p.sup.cur,
        lines: p.lines.map((l) => ({ d: l.d, q: l.q, a: l.a.toFixed(DEC[p.sup.cur] ?? 2) })), subtotal: p.subtotal.toFixed(DEC[p.sup.cur] ?? 2),
        service: p.service?.toFixed(2), total: p.total.toFixed(DEC[p.sup.cur] ?? 2), pay: p.pay, tilt: between(-3, 3),
      });
      const jpg = await sharp(svg).jpeg({ quality: 82 }).toBuffer();
      const sha = createHash("sha256").update(jpg).digest("hex");
      const ym = `${p.date.getUTCFullYear()}/${String(p.date.getUTCMonth() + 1).padStart(2, "0")}`;
      const oKey = `${orgId}/originals/${ym}/${randomUUID()}.jpg`, dKey = `${orgId}/derived/${ym}/${randomUUID()}.jpg`, tKey = `${orgId}/thumbs/${ym}/${randomUUID()}.webp`;
      const opt = await optimize(jpg);
      await store.put(oKey, jpg, "image/jpeg");
      await store.put(dKey, opt, "image/jpeg");
      await store.put(tKey, await thumbnail(opt), "image/webp");
      const info = await analyze(opt);
      const conf = status === "NEEDS_REVIEW" ? between(0.62, 0.84) : between(0.9, 0.99);
      await db.document.create({
        data: {
          organizationId: orgId, uploadedById: p.ownerId, expenseId: e.id, source: "DEMO", originalFilename: `receipt-${ymd(p.date)}-${normalizeMerchant(p.sup.name).replace(/\s+/g, "-")}.jpg`,
          mimeType: "image/jpeg", sizeBytes: jpg.length, sha256: sha, perceptualHash: info.dHash, storageKey: oKey, optimizedKey: dKey, thumbnailKey: tKey,
          width: info.width, height: info.height, blurScore: info.blurScore, status, createdAt: new Date(p.date.getTime() + 3600_000 * 10),
          events: { create: [{ type: "received", message: "Received from demo seed" }, { type: "analysis_done", message: "Analysed (demo data)" }] },
          extractions: {
            create: {
              provider: "demo", model: "claude-opus-5-5", promptVersion: "extract-v3", overallConfidence: conf.toFixed(3), reviewRequired: status === "NEEDS_REVIEW",
              warnings: status === "NEEDS_REVIEW" ? ["Currency symbol '$' is ambiguous"] : [],
              checks: [{ id: "total", ok: true, message: "Total found", severity: "info" }, { id: "arithmetic", ok: true, message: "Amounts add up", severity: "info" }, ...(status === "NEEDS_REVIEW" ? [{ id: "confidence", ok: false, message: `Low confidence (${Math.round(conf * 100)}%)`, severity: "warning" }] : [])] as unknown as Prisma.InputJsonValue,
              rawJson: {
                is_expense_document: true, document_type: p.sup.doc ?? "receipt", language: "en",
                merchant: { name: p.sup.name, legal_name: null, address: null, country: p.sup.country, phone: null, tax_id: null },
                transaction: { date: ymd(p.date), time: p.time, issue_date: null, due_date: null, invoice_number: null, receipt_number: String(number), currency: p.sup.cur, currency_evidence: `${p.sup.cur} printed next to total`, subtotal: p.subtotal.toFixed(2), tax_total: null, service_charge: p.service?.toFixed(2) ?? null, tip: null, discount: null, total: p.total.toFixed(2), payment_method: p.pay, card_last_four: null },
                tax_breakdown: [], line_items: p.lines.map((l) => ({ description: l.d, quantity: String(l.q), unit_price: l.unit.toFixed(2), amount: l.a.toFixed(2) })),
                classification: { category: p.sup.cat, subcategory: p.sup.sub ?? null, description: p.sup.desc },
                confidence: { overall: conf, merchant: 0.98, date: 0.97, currency: status === "NEEDS_REVIEW" ? 0.55 : 0.99, total: 0.98 }, review_required: status === "NEEDS_REVIEW", warnings: [],
              },
              createdAt: new Date(p.date.getTime() + 3600_000 * 10),
            },
          },
        },
      });
    }
  }

  // FX rows actually used
  await db.exchangeRate.createMany({ data: [...rates.values()].map((r) => ({ base: r.base, quote: "HKD", rate: r.rate.toString(), rateDate: r.date, source: SOURCE })), skipDuplicates: true });
  // plus a daily series for the last 60 days for the rate browser
  const series: Prisma.ExchangeRateCreateManyInput[] = [];
  for (const cur of Object.keys(FX_BASE)) for (let i = 0; i < 60; i++) { const d = daysAgo(i); if (d.getUTCDay() % 6 === 0) continue; series.push({ base: cur, quote: "HKD", rate: fxRate(cur, d).toString(), rateDate: d, source: SOURCE }); }
  await db.exchangeRate.createMany({ data: series, skipDuplicates: true });

  // ── duplicates: 3 suspected duplicate pairs ──
  const dupSources = created.filter((c) => c.plan.sup.cur === "HKD" && !c.plan.subscription && (TODAY.getTime() - c.plan.date.getTime()) / 86400_000 < 60).slice(-3);
  let dupPairs = 0;
  for (const src of dupSources) {
    number++;
    const orig = await db.expense.findUniqueOrThrow({ where: { id: src.id } });
    const { id: _id, number: _n, createdAt: _c, updatedAt: _u, taxBreakdown, reviewIssues: _ri, ...rest } = orig;
    const copy = await db.expense.create({ data: { ...rest, taxBreakdown: taxBreakdown ?? undefined, number, status: "DUPLICATE_SUSPECTED", validationStatus: "REVIEW_REQUIRED", fxLocked: false, validatedAt: null, validatedById: null, reimbursementStatus: rest.isPersonal || rest.isCompanyPaid ? "NOT_REIMBURSABLE" : "PENDING", createdAt: new Date(), revisions: { create: { source: "ai", changes: { created: { from: null, to: "AI extraction (demo)" } } } } } });
    const [a, b] = [src.id, copy.id].sort();
    await db.duplicateCandidate.create({ data: { organizationId: orgId, expenseAId: a!, expenseBId: b!, kind: "PROBABLE", score: "0.850", reasons: ["Same merchant", "Same amount", "Same date"] } });
    created.push({ id: copy.id, plan: src.plan, status: "DUPLICATE_SUSPECTED", reimb: "PENDING", number });
    dupPairs++;
  }

  // ── error documents in the inbox ──
  const errorDocs = [
    { name: "IMG_4471.HEIC", msg: "Could not decode this image for analysis. The original is stored; please upload a JPEG/PNG copy.", status: "ERROR" as const },
    { name: "scan-blurry.jpg", msg: "Image looks blurry — consider retaking the photo", status: "ERROR" as const },
    { name: "newsletter-promo.pdf", msg: "Not recognised as an expense document", status: "NEEDS_REVIEW" as const },
  ];
  for (const [i, ed] of errorDocs.entries()) {
    const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800"><rect width="100%" height="100%" fill="#d8d3cb"/><text x="300" y="400" font-size="40" text-anchor="middle" fill="#9a948b" font-family="sans-serif">${i === 2 ? "SALE -50%" : "???"}</text></svg>`);
    const img = await sharp(svg).blur(i === 1 ? 12 : 0.3).jpeg().toBuffer();
    const oKey = `${orgId}/originals/demo/${randomUUID()}.jpg`, tKey = `${orgId}/thumbs/demo/${randomUUID()}.webp`;
    await store.put(oKey, img, "image/jpeg");
    await store.put(tKey, await thumbnail(img), "image/webp");
    await db.document.create({ data: { organizationId: orgId, uploadedById: employee.id, source: "DEMO", originalFilename: ed.name, mimeType: "image/jpeg", sizeBytes: img.length, sha256: createHash("sha256").update(img).digest("hex"), storageKey: oKey, optimizedKey: i === 0 ? null : oKey, thumbnailKey: tKey, status: ed.status, errorMessage: ed.msg, createdAt: daysAgo(i + 1), events: { create: [{ type: "received", message: "Received from demo seed" }, { type: "analysis_error", message: ed.msg }] } } });
  }

  // ── expense reports ──
  const reportDefs: { title: string; ownerId: string; status: ReportStatus; from: number; to: number; project?: string; paid?: "full" | "partial"; reason?: string }[] = [
    { title: "Tokyo Roadshow", ownerId: owner.id, status: "PAID", from: 255, to: 240, project: "Tokyo Roadshow", paid: "full" },
    { title: "Paris & London trip", ownerId: owner.id, status: "APPROVED", from: 130, to: 118, paid: "partial" },
    { title: "Client Alpha — Q3 entertainment", ownerId: employee.id, status: "PAID", from: 200, to: 100, paid: "full" },
    { title: "Shenzhen supplier visits", ownerId: owner.id, status: "SUBMITTED", from: 80, to: 38 },
    { title: "October expenses", ownerId: employee.id, status: "REJECTED", from: 62, to: 32, reason: "Missing receipts for two taxi rides; please attach them and resubmit." },
    { title: "November expenses", ownerId: owner.id, status: "DRAFT", from: 33, to: 0 },
  ];
  const used = new Set<string>();
  let reportNo = (await db.expenseReport.aggregate({ where: { organizationId: orgId }, _max: { number: true } }))._max.number ?? 0;
  let reportsCreated = 0, reimbursementsCreated = 0;
  for (const r of reportDefs) {
    const items = created.filter((c) => !used.has(c.id) && c.reimb === "PENDING" && c.status !== "DUPLICATE_SUSPECTED" && c.plan.ownerId === r.ownerId && (TODAY.getTime() - c.plan.date.getTime()) / 86400_000 <= r.from && (TODAY.getTime() - c.plan.date.getTime()) / 86400_000 >= r.to && (!r.project || c.plan.projectId === projects[r.project])).slice(0, 14);
    if (!items.length) continue;
    items.forEach((i) => used.add(i.id));
    const rows = await db.expense.findMany({ where: { id: { in: items.map((i) => i.id) } } });
    const total = rows.reduce((s, e) => s.plus(D(e.baseAmount.toString())), D(0));
    const paidAmount = r.paid === "full" ? total : r.paid === "partial" ? money(total.mul(0.5), "HKD") : D(0);
    const end = daysAgo(r.to), start = daysAgo(r.from);
    const submittedAt = r.status === "DRAFT" ? null : new Date(end.getTime() + 2 * 86400_000);
    const approvedAt = ["APPROVED", "PAID"].includes(r.status) ? new Date(end.getTime() + 5 * 86400_000) : null;
    const paidAt = r.paid ? new Date(end.getTime() + 9 * 86400_000) : null;
    reportNo++;
    const rep = await db.expenseReport.create({
      data: {
        number: reportNo, organizationId: orgId, ownerId: r.ownerId, approverId: r.status === "DRAFT" ? null : approver.id, projectId: r.project ? projects[r.project] : null,
        title: r.title, periodStart: start, periodEnd: end, currency: "HKD", total: total.toString(), reimbursable: total.toString(), paidAmount: paidAmount.toString(),
        status: r.status, rejectionReason: r.reason ?? null, submittedAt, approvedAt, paidAt: r.paid === "full" ? paidAt : null, isDemo: true,
        items: { create: items.map((i) => ({ expenseId: i.id })) },
        history: {
          create: [
            { userId: r.ownerId, toStatus: "DRAFT", note: "Report created", createdAt: start },
            ...(submittedAt ? [{ userId: r.ownerId, fromStatus: "DRAFT" as const, toStatus: "SUBMITTED" as const, createdAt: submittedAt }] : []),
            ...(r.status === "REJECTED" ? [{ userId: approver.id, fromStatus: "SUBMITTED" as const, toStatus: "REJECTED" as const, note: r.reason, createdAt: new Date(end.getTime() + 4 * 86400_000) }] : []),
            ...(approvedAt ? [{ userId: approver.id, fromStatus: "SUBMITTED" as const, toStatus: "APPROVED" as const, createdAt: approvedAt }] : []),
            ...(r.paid === "full" ? [{ userId: finance.id, fromStatus: "APPROVED" as const, toStatus: "PAID" as const, note: "Paid by bank transfer", createdAt: paidAt! }] : []),
          ],
        },
      },
    });
    reportsCreated++;
    if (r.paid) {
      await db.reimbursement.create({ data: { organizationId: orgId, reportId: rep.id, amount: paidAmount.toString(), currency: "HKD", paidAt: paidAt!, reference: `FPS-${reportNo}${String(Math.floor(rnd() * 9000) + 1000)}`, recordedById: finance.id } });
      reimbursementsCreated++;
    }
    const status: ReimbursementStatus = r.status === "PAID" ? "PAID" : r.status === "APPROVED" ? (r.paid === "partial" ? "PARTIALLY_PAID" : "APPROVED") : r.status === "REJECTED" ? "REJECTED" : "IN_REPORT";
    for (const e of rows) {
      const share = r.paid === "full" ? e.baseAmount.toString() : r.paid === "partial" ? money(D(e.baseAmount.toString()).mul(0.5), "HKD").toString() : "0";
      await db.expense.update({ where: { id: e.id }, data: { reimbursementStatus: status, reimbursedAmount: share } });
    }
  }
  // Older reimbursable expenses outside reports: mark most as reimbursed (paid out-of-band)
  await db.expense.updateMany({ where: { organizationId: orgId, isDemo: true, reimbursementStatus: "PENDING", transactionDate: { lt: daysAgo(150) }, id: { notIn: [...used] } }, data: { reimbursementStatus: "PAID" } });
  await db.$executeRaw`UPDATE "Expense" SET "reimbursedAmount" = "baseAmount" WHERE "organizationId" = ${orgId} AND "isDemo" = true AND "reimbursementStatus" = 'PAID' AND "reimbursedAmount" = 0`;

  // ── subscriptions ──
  for (const s of SUBSCRIPTIONS) {
    const exps = created.filter((c) => c.plan.subscription === s.name).sort((a, b) => a.plan.date.getTime() - b.plan.date.getTime());
    const last = exps.at(-1)!;
    const lastRate = s.cur === "HKD" ? D(1) : fxRate(s.cur, TODAY);
    const history = exps.map((e) => ({ date: ymd(e.plan.date), amount: e.plan.total.toFixed(2) }));
    const sub = await db.subscription.create({
      data: {
        organizationId: orgId, merchantId: merchantIds.get(s.name)!, frequency: "monthly", currency: s.cur, lastAmount: last.plan.total.toString(), monthlyBase: money(last.plan.total.mul(lastRate), "HKD").toString(),
        nextExpectedAt: new Date(Date.UTC(TODAY.getUTCFullYear(), TODAY.getUTCMonth() + (TODAY.getUTCDate() >= s.day ? 1 : 0), s.day)),
        status: s.name === "Figma" ? "DETECTED" : "CONFIRMED", priceHistory: history,
      },
    });
    await db.expense.updateMany({ where: { id: { in: exps.map((e) => e.id) } }, data: { subscriptionId: sub.id } });
  }

  // ── budgets ──
  await db.budget.createMany({
    data: [
      { organizationId: orgId, name: "Travel — monthly", categoryId: catId("Travel"), period: "monthly", amount: "20000", currency: "HKD" },
      { organizationId: orgId, name: "Meals — monthly", categoryId: catId("Meals & Entertainment"), period: "monthly", amount: "8000", currency: "HKD", alertAtPercent: 85 },
      { organizationId: orgId, name: "Software — monthly", categoryId: catId("Software & SaaS"), period: "monthly", amount: "3000", currency: "HKD" },
      { organizationId: orgId, name: "Tokyo Roadshow", projectId: projects["Tokyo Roadshow"], period: "yearly", amount: "60000", currency: "HKD" },
    ],
  });

  // ── notifications ──
  const review = created.filter((c) => c.status === "NEEDS_REVIEW").slice(-2);
  const dup = created.filter((c) => c.status === "DUPLICATE_SUSPECTED").at(-1);
  const notes = [
    ...review.map((c) => ({ userId: c.plan.ownerId, type: "needs_review", title: `Please review: ${c.plan.sup.name}`, body: "Currency could not be determined with certainty.", href: `/expenses/${c.id}` })),
    ...(dup ? [{ userId: owner.id, type: "duplicate", title: `Possible duplicate: ${dup.plan.sup.name}`, body: "Same merchant, amount and date as an existing expense.", href: `/expenses/${dup.id}` }] : []),
    { userId: owner.id, type: "analysis_error", title: "Analysis failed", body: "IMG_4471.HEIC could not be decoded.", href: "/inbox" },
    { userId: owner.id, type: "budget", title: "Meals budget at 87%", body: "Meals & Entertainment is close to its monthly budget.", href: "/analytics" },
    { userId: owner.id, type: "subscription", title: "New recurring payment detected: Figma", body: "Confirm whether Figma is an active subscription.", href: "/suppliers" },
    { userId: employee.id, type: "report_rejected", title: "Report rejected: October expenses", body: "Missing receipts for two taxi rides.", href: "/reports" },
  ];
  await db.notification.createMany({ data: notes.map((n, i) => ({ organizationId: orgId, ...n, createdAt: new Date(Date.now() - i * 3600_000 * 5) })) });

  const counts = {
    expenses: await db.expense.count({ where: { organizationId: orgId, isDemo: true } }),
    suppliers: new Set(created.map((c) => c.plan.sup.name)).size,
    documents: await db.document.count({ where: { organizationId: orgId, source: "DEMO" } }),
    byCurrency: await db.expense.groupBy({ by: ["currency"], where: { organizationId: orgId, isDemo: true }, _count: true }),
    byStatus: await db.expense.groupBy({ by: ["status"], where: { organizationId: orgId, isDemo: true }, _count: true }),
    reports: reportsCreated, reimbursements: reimbursementsCreated, duplicatePairs: dupPairs, subscriptions: SUBSCRIPTIONS.length,
    fxRates: await db.exchangeRate.count({ where: { source: SOURCE } }),
  };
  console.log(JSON.stringify({ org: ORG_NAME, users: ["owner@demo.test", "finance@demo.test", "approver@demo.test", "employee@demo.test"], password: "see scripts/seed-demo.ts", ...counts, byCurrency: Object.fromEntries(counts.byCurrency.map((c) => [c.currency, c._count])), byStatus: Object.fromEntries(counts.byStatus.map((c) => [c.status, c._count])), seconds: (Date.now() - t0) / 1000 }, null, 2));
}

main()
  .then(() => db.$disconnect())
  .then(() => process.exit(0))
  .catch(async (e) => {
    console.error(e);
    await db.$disconnect();
    process.exit(1);
  });
