"use client";
import { useRouter } from "next/navigation";
import { Area, AreaChart, CartesianGrid, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChartTooltip, axisTick, compact } from "./shared";

export type TrendPoint = { label: string; value: number; compare?: number; forecast?: number; href?: string };

/** Time series with optional comparison series (previous year/period) and indicative forecast. */
export function AreaTrend({ data, currency, height = 260, valueName = "Dépenses", compareName = "Année précédente", ariaLabel = "Évolution des dépenses" }: { data: TrendPoint[]; currency: string; height?: number; valueName?: string; compareName?: string; ariaLabel?: string }) {
  const router = useRouter();
  const hasCompare = data.some((d) => d.compare != null && d.compare > 0);
  const hasForecast = data.some((d) => d.forecast != null);
  return (
    <div role="img" aria-label={ariaLabel} style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart
          data={data}
          margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
          onClick={(s) => {
            const i = typeof s?.activeTooltipIndex === "number" ? s.activeTooltipIndex : Number(s?.activeTooltipIndex);
            const href = Number.isFinite(i) ? data[i]?.href : undefined;
            if (href) router.push(href);
          }}
          style={{ cursor: data.some((d) => d.href) ? "pointer" : undefined }}
        >
          <defs>
            <linearGradient id="trendFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--brand)" stopOpacity={0.28} />
              <stop offset="100%" stopColor="var(--brand)" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 3" />
          <XAxis dataKey="label" tick={axisTick} tickLine={false} axisLine={false} interval="preserveStartEnd" />
          <YAxis tick={axisTick} tickLine={false} axisLine={false} width={48} tickFormatter={compact(currency)} />
          <Tooltip content={<ChartTooltip currency={currency} />} cursor={{ stroke: "var(--border-strong)" }} />
          {hasCompare && <Line type="monotone" dataKey="compare" name={compareName} stroke="var(--fg-subtle)" strokeDasharray="4 4" dot={false} strokeWidth={1.5} />}
          <Area type="monotone" dataKey="value" name={valueName} stroke="var(--brand)" strokeWidth={2.2} fill="url(#trendFill)" activeDot={{ r: 4 }} connectNulls />
          {hasForecast && <Line type="monotone" dataKey="forecast" name="Prévision (indicative)" stroke="var(--brand)" strokeDasharray="2 4" strokeWidth={2} dot={false} connectNulls />}
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
