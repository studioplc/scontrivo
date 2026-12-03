"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { formatMoney } from "@/lib/money";
import { ChartTooltip, colorAt } from "./shared";
import type { BreakdownItem } from "./bar-breakdown";

export function DonutBreakdown({ items, currency, height = 200, centerLabel = "Total", maxLegend = 6, ariaLabel = "Répartition" }: { items: BreakdownItem[]; currency: string; height?: number; centerLabel?: string; maxLegend?: number; ariaLabel?: string }) {
  const router = useRouter();
  const total = items.reduce((a, b) => a + b.value, 0);
  // Fold the long tail into "Other" for legibility.
  const head = items.slice(0, maxLegend);
  const tail = items.slice(maxLegend);
  const data = tail.length ? [...head, { key: "_other", label: "Autres", value: tail.reduce((a, b) => a + b.value, 0), color: "var(--chart-8)" }] : head;
  if (!total) return <p className="py-8 text-center text-sm text-muted">Aucune donnée pour cette période</p>;
  return (
    <div className="@container"><div className="flex flex-col items-center gap-4 @lg:flex-row">
      <div className="relative shrink-0" style={{ width: height, height }} role="img" aria-label={ariaLabel}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={data} dataKey="value" nameKey="label" innerRadius="68%" outerRadius="100%" paddingAngle={1.5} stroke="none" onClick={(d) => { const h = (d as { payload?: BreakdownItem }).payload?.href; if (h) router.push(h); }}>
              {data.map((d, i) => <Cell key={d.key} fill={colorAt(i, d.color)} style={{ cursor: (d as BreakdownItem).href ? "pointer" : undefined }} />)}
            </Pie>
            <Tooltip content={<ChartTooltip currency={currency} />} />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-[11px] text-muted">{centerLabel}</span>
          <span className="tabular text-sm font-semibold">{formatMoney(total, currency, undefined, { compact: true })}</span>
        </div>
      </div>
      <ul className="w-full min-w-0 flex-1 space-y-1.5">
        {data.map((d, i) => {
          const pct = Math.round((d.value / total) * 100);
          const inner = (
            <span className="flex items-center gap-2 text-sm">
              <span className="size-2.5 shrink-0 rounded-sm" style={{ background: colorAt(i, d.color) }} />
              <span className="min-w-0 flex-1 truncate">{d.label}</span>
              <span className="tabular text-xs text-muted">{pct}\u00a0%</span>
              <span className="tabular shrink-0 text-right text-[13px]">{formatMoney(d.value, currency, undefined, { compact: true })}</span>
            </span>
          );
          return <li key={d.key}>{(d as BreakdownItem).href ? <Link href={(d as BreakdownItem).href!} className="-mx-1.5 block rounded-md px-1.5 py-0.5 hover:bg-surface-2">{inner}</Link> : inner}</li>;
        })}
      </ul>
    </div></div>
  );
}
