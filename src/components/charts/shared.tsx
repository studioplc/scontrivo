"use client";
import { formatMoney } from "@/lib/money";

export const PALETTE = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)", "var(--chart-6)", "var(--chart-7)", "var(--chart-8)"];
export const colorAt = (i: number, explicit?: string | null) => explicit || PALETTE[i % PALETTE.length];

export function ChartTooltip({ active, payload, label, currency, labelFormatter }: { active?: boolean; payload?: { name?: string; value?: number | string; color?: string; dataKey?: string | number; payload?: Record<string, unknown> }[]; label?: string | number; currency: string; labelFormatter?: (l: string | number | undefined) => string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl border border-border bg-surface px-3 py-2 text-xs shadow-pop">
      {label !== undefined && <div className="mb-1 font-medium text-fg">{labelFormatter ? labelFormatter(label) : label}</div>}
      {payload.map((p, i) => (
        <div key={i} className="flex items-center gap-2 text-muted">
          <span className="size-2 rounded-full" style={{ background: p.color }} />
          <span className="flex-1">{p.name}</span>
          <span className="tabular font-medium text-fg">{formatMoney(Number(p.value ?? 0), currency)}</span>
        </div>
      ))}
    </div>
  );
}

export const axisTick = { fill: "var(--fg-subtle)", fontSize: 11 };
export const compact = (currency: string) => (v: number) => formatMoney(v, currency, undefined, { compact: true }).replace(currency, "").replace(/^[\s\u00a0]+|[\s\u00a0]+$/g, "");
