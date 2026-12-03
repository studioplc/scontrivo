export const PERIODS = [
  { id: "this-month", label: "Ce mois-ci" },
  { id: "last-month", label: "Mois dernier" },
  { id: "last-30", label: "30 derniers jours" },
  { id: "this-quarter", label: "Ce trimestre" },
  { id: "ytd", label: "Depuis le 1er janvier" },
  { id: "last-12m", label: "12 derniers mois" },
  { id: "last-year", label: "Année dernière" },
  { id: "all", label: "Depuis le début" },
] as const;
export type PeriodId = (typeof PERIODS)[number]["id"];

/** Returns [from, to) in UTC dates. */
export function periodRange(id: string | undefined | null, now = new Date()): { from: Date; to: Date; label: string; id: PeriodId } {
  const y = now.getUTCFullYear(), m = now.getUTCMonth();
  const d = (yy: number, mm: number, dd = 1) => new Date(Date.UTC(yy, mm, dd));
  const tomorrow = d(y, m, now.getUTCDate() + 1);
  const p = (PERIODS.find((x) => x.id === id) ?? PERIODS[0]);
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
