/** Presets offered in the period menus (plus "Période au choix": custom ?from=&to=). */
export const PERIODS = [
  { id: "this-month", label: "Ce mois-ci" },
  { id: "this-quarter", label: "Ce trimestre" },
  { id: "ytd", label: "Cette année" },
  { id: "all", label: "Depuis le début" },
] as const;
/** Older presets: no longer offered, still understood in links and bookmarks. */
const LEGACY_PERIODS = [
  { id: "last-month", label: "Mois dernier" },
  { id: "last-30", label: "30 derniers jours" },
  { id: "last-12m", label: "12 derniers mois" },
  { id: "last-year", label: "Année dernière" },
] as const;
const ALL_PERIODS = [...PERIODS, ...LEGACY_PERIODS];
export type PeriodId = (typeof ALL_PERIODS)[number]["id"];

/** Returns [from, to) in UTC dates. */
export function periodRange(id: string | undefined | null, now = new Date()): { from: Date; to: Date; label: string; id: PeriodId } {
  const y = now.getUTCFullYear(), m = now.getUTCMonth();
  const d = (yy: number, mm: number, dd = 1) => new Date(Date.UTC(yy, mm, dd));
  const tomorrow = d(y, m, now.getUTCDate() + 1);
  const p = ALL_PERIODS.find((x) => x.id === id) ?? PERIODS[0];
  switch (p.id) {
    case "last-month": return { from: d(y, m - 1), to: d(y, m), label: p.label, id: p.id };
    case "last-30": return { from: d(y, m, now.getUTCDate() - 29), to: tomorrow, label: p.label, id: p.id };
    case "this-quarter": return { from: d(y, Math.floor(m / 3) * 3), to: tomorrow, label: p.label, id: p.id };
    case "ytd": return { from: d(y, 0), to: tomorrow, label: p.label, id: p.id };
    case "last-12m": return { from: d(y, m - 11), to: tomorrow, label: p.label, id: p.id };
    case "last-year": return { from: d(y - 1, 0), to: d(y, 0), label: p.label, id: p.id };
    case "all": return { from: d(2000, 0), to: tomorrow, label: p.label, id: p.id };
    default: return { from: d(y, m), to: tomorrow, label: p.label, id: "this-month" };
  }
}

/** Previous comparable period. */
export function previousRange(r: { from: Date; to: Date }) {
  const span = r.to.getTime() - r.from.getTime();
  return { from: new Date(r.from.getTime() - span), to: r.from };
}

export type DateRange = { from: Date; to: Date; label: string; id: PeriodId | "custom" };

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const parseDay = (s: unknown) => {
  if (typeof s !== "string" || !ISO.test(s)) return null;
  const d = new Date(`${s}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? null : d;
};
const fmtDay = (d: Date, withYear: boolean) =>
  new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", ...(withYear ? { year: "numeric" } : {}), timeZone: "UTC" }).format(d);

/** "3 janv. – 12 févr. 2026" for an inclusive [from, to] pair of days. */
export function customRangeLabel(from: Date | null, to: Date | null) {
  if (from && to) return from.getTime() === to.getTime() ? fmtDay(from, true) : `${fmtDay(from, from.getUTCFullYear() !== to.getUTCFullYear())} – ${fmtDay(to, true)}`;
  if (from) return `Depuis le ${fmtDay(from, true)}`;
  if (to) return `Jusqu’au ${fmtDay(to, true)}`;
  return "Période au choix";
}

/**
 * Range from the URL: a custom ?from=YYYY-MM-DD&to=YYYY-MM-DD (both inclusive, either optional) wins over ?period=.
 * Returns [from, to) like periodRange.
 */
export function resolveRange(sp: { period?: unknown; from?: unknown; to?: unknown }, fallback: PeriodId, now = new Date()): DateRange {
  const one = (v: unknown) => (Array.isArray(v) ? v[0] : v);
  let from = parseDay(one(sp.from)), to = parseDay(one(sp.to));
  if (from || to) {
    if (from && to && from > to) [from, to] = [to, from];
    const end = to ? new Date(to.getTime() + 86_400_000) : periodRange("all", now).to;
    return { from: from ?? new Date(Date.UTC(2000, 0, 1)), to: end, label: customRangeLabel(from, to), id: "custom" };
  }
  const p = one(sp.period);
  return periodRange(typeof p === "string" ? p : fallback, now);
}

/** Query string that reproduces a range in a link: "period=ytd" or "from=…&to=…". */
export function rangeQuery(r: DateRange) {
  if (r.id !== "custom") return `period=${r.id}`;
  const ymd = (d: Date) => d.toISOString().slice(0, 10);
  return `from=${ymd(r.from)}&to=${ymd(new Date(r.to.getTime() - 86_400_000))}`;
}
