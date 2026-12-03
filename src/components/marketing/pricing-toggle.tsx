"use client";
import { useState } from "react";
import { PLAN_IDS, PLANS, yearlySavingPct, type BillingInterval } from "@/lib/plans";
import { fmt, formatNumber, type Locale } from "@/marketing/locale";
import type { MarketingDictionary } from "@/marketing/types";
import { cn } from "@/lib/utils";
import { PricingCard } from "./pricing-card";

/** Monthly / Yearly switch plus the four plan cards. Prices come from src/lib/plans.ts only. */
export function PricingToggle({ t, locale, initial = "month" }: { t: MarketingDictionary["pricing"]; locale: Locale; initial?: BillingInterval }) {
  const [interval, setBilling] = useState<BillingInterval>(initial);
  const minSaving = Math.floor(Math.min(...PLAN_IDS.filter((id) => PLANS[id].price.month > 0).map(yearlySavingPct)));
  const options: { value: BillingInterval; label: string }[] = [
    { value: "month", label: t.monthly },
    { value: "year", label: t.yearly },
  ];
  return (
    <div>
      <div className="flex justify-center">
        <div role="group" aria-label={t.toggleLabel} className="inline-flex items-center rounded-full bg-surface p-1 shadow-card ring-1 ring-border">
          {options.map((o) => {
            const active = interval === o.value;
            return (
              <button
                key={o.value}
                type="button"
                aria-pressed={active}
                onClick={() => setBilling(o.value)}
                className={cn(
                  "inline-flex min-h-10 items-center gap-2 rounded-full px-4 text-[14px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--brand)]",
                  active ? "bg-ink text-white" : "text-muted hover:text-fg",
                )}
              >
                {o.label}
                {o.value === "year" && (
                  <span className={cn("tabular rounded-full px-1.5 py-0.5 text-[11px] font-semibold", active ? "bg-[#10B981]/25 text-[#6EE7B7]" : "bg-success-soft text-[#047857] dark:text-success")}>
                    {fmt(t.saveBadge, { pct: formatNumber(locale, minSaving) })}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
      <p className="sr-only" aria-live="polite">{interval === "year" ? t.yearly : t.monthly}</p>
      <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4 lg:gap-4">
        {PLAN_IDS.map((id) => (
          <PricingCard key={id} id={id} interval={interval} t={t} locale={locale} />
        ))}
      </div>
    </div>
  );
}
