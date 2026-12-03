"use client";
import { useRouter } from "next/navigation";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChartTooltip, axisTick, colorAt, compact } from "./shared";

export type Series = { key: string; name: string; color?: string };
export type StackedRow = { label: string; href?: string } & Record<string, number | string | undefined>;

/** Grouped or stacked bars per period (e.g. claimed vs reimbursed, this year vs last). */
export function StackedMonthly({ data, series, currency, height = 260, stacked = false, ariaLabel = "Comparaison mensuelle" }: { data: StackedRow[]; series: Series[]; currency: string; height?: number; stacked?: boolean; ariaLabel?: string }) {
  const router = useRouter();
  return (
    <div role="img" aria-label={ariaLabel} style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={data}
          margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
          barGap={2}
          onClick={(s) => {
            const i = Number(s?.activeTooltipIndex);
            const h = Number.isFinite(i) ? data[i]?.href : undefined;
            if (typeof h === "string") router.push(h);
          }}
        >
          <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 3" />
          <XAxis dataKey="label" tick={axisTick} tickLine={false} axisLine={false} />
          <YAxis tick={axisTick} tickLine={false} axisLine={false} width={48} tickFormatter={compact(currency)} />
          <Tooltip content={<ChartTooltip currency={currency} />} cursor={{ fill: "var(--surface-2)" }} />
          {series.length > 1 && <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12, color: "var(--fg-muted)" }} />}
          {series.map((s, i) => (
            <Bar key={s.key} dataKey={s.key} name={s.name} stackId={stacked ? "a" : undefined} fill={colorAt(i, s.color)} radius={stacked && i < series.length - 1 ? 0 : [4, 4, 0, 0]} maxBarSize={28} />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
