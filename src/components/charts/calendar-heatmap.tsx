"use client";
import Link from "next/link";
import { formatMoney } from "@/lib/money";

export type HeatCell = { date: string; value: number; count: number };

/** GitHub-style activity calendar (weeks × weekdays). Each cell links to that day's expenses. */
export function CalendarHeatmap({ cells, currency, days = 365, hrefFor }: { cells: HeatCell[]; currency: string; days?: number; hrefFor?: (date: string) => string }) {
  const map = new Map(cells.map((c) => [c.date, c]));
  const end = new Date();
  end.setUTCHours(0, 0, 0, 0);
  const start = new Date(end.getTime() - (days - 1) * 86400_000);
  start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7)); // Monday
  const values = cells.map((c) => c.value).filter((v) => v > 0).sort((a, b) => a - b);
  const q = (p: number) => values[Math.floor((values.length - 1) * p)] ?? 0;
  const thresholds = [q(0.25), q(0.5), q(0.75), q(0.92)];
  const level = (v: number) => (v <= 0 ? 0 : thresholds.filter((t) => v > t).length + 1);
  const OP = [0, 0.18, 0.36, 0.56, 0.78, 1];
  const weeks: Date[][] = [];
  for (let d = new Date(start); d <= end; d = new Date(d.getTime() + 86400_000)) {
    const wi = Math.floor((d.getTime() - start.getTime()) / (7 * 86400_000));
    (weeks[wi] ??= []).push(d);
  }
  const months: { i: number; label: string }[] = [];
  weeks.forEach((w, i) => {
    const first = w[0];
    if (first.getUTCDate() <= 7) months.push({ i, label: new Intl.DateTimeFormat("fr-FR", { month: "short", timeZone: "UTC" }).format(first) });
  });
  return (
    <div className="overflow-x-auto scrollbar-none">
      <div className="inline-block min-w-full">
        <div className="relative mb-1 h-4 text-[10px] text-subtle" style={{ width: weeks.length * 14 }}>
          {months.map((m) => <span key={m.i} className="absolute" style={{ left: m.i * 14 }}>{m.label}</span>)}
        </div>
        <div className="flex gap-[3px]" role="grid" aria-label="Calendrier des dépenses quotidiennes">
          {weeks.map((w, wi) => (
            <div key={wi} className="flex flex-col gap-[3px]" role="row">
              {w.map((d) => {
                const k = d.toISOString().slice(0, 10);
                const c = map.get(k);
                const lv = level(c?.value ?? 0);
                const title = `${new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(d)}\u00a0: ${c ? `${formatMoney(c.value, currency)} · ${c.count} dépense${c.count > 1 ? "s" : ""}` : "aucune dépense"}`;
                const style = { background: lv ? `color-mix(in oklab, var(--brand) ${OP[lv] * 100}%, var(--surface-2))` : "var(--surface-2)" };
                return c && hrefFor ? (
                  <Link key={k} href={hrefFor(k)} title={title} aria-label={title} role="gridcell" className="size-[11px] rounded-[3px] ring-brand hover:ring-1" style={style} />
                ) : (
                  <span key={k} title={title} role="gridcell" aria-label={title} className="size-[11px] rounded-[3px]" style={style} />
                );
              })}
            </div>
          ))}
        </div>
        <div className="mt-2 flex items-center justify-end gap-1 text-[10px] text-subtle">
          Moins {OP.slice(0, 5).map((o, i) => <span key={i} className="size-[10px] rounded-[2px]" style={{ background: i ? `color-mix(in oklab, var(--brand) ${o * 100}%, var(--surface-2))` : "var(--surface-2)" }} />)} Plus
        </div>
      </div>
    </div>
  );
}
