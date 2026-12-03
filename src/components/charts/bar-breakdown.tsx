"use client";
import Link from "next/link";
import { formatMoney } from "@/lib/money";
import { colorAt } from "./shared";

export type BreakdownItem = { key: string; label: string; value: number; secondary?: string; color?: string | null; href?: string; share?: number };

/** Ranked horizontal bars as an accessible list (each row is a drill-down link). */
export function BarBreakdown({ items, currency, max = 8, emptyLabel = "Aucune donnée pour cette période" }: { items: BreakdownItem[]; currency: string; max?: number; emptyLabel?: string }) {
  const shown = items.slice(0, max);
  const top = Math.max(...shown.map((i) => i.value), 1);
  if (!shown.length) return <p className="py-8 text-center text-sm text-muted">{emptyLabel}</p>;
  return (
    <ul className="space-y-2.5">
      {shown.map((it, i) => {
        const Row = (
          <>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="min-w-0 truncate"><span className="font-medium">{it.label}</span>{it.secondary && <span className="ml-2 text-xs text-muted">{it.secondary}</span>}</span>
              <span className="tabular shrink-0 font-medium">{formatMoney(it.value, currency)}</span>
            </div>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-2">
              <div className="h-full rounded-full transition-[width] duration-500" style={{ width: `${Math.max(2, (it.value / top) * 100)}%`, background: colorAt(i, it.color) }} />
            </div>
          </>
        );
        return (
          <li key={it.key}>
            {it.href ? <Link href={it.href} className="-mx-2 block rounded-lg px-2 py-1 hover:bg-surface-2">{Row}</Link> : <div className="py-1">{Row}</div>}
          </li>
        );
      })}
    </ul>
  );
}
