import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";
import { formatPrice, isPaidPlan, PLANS, yearlyMonthlyEquivalent, yearlySavingPct, type BillingInterval, type PlanId } from "@/lib/plans";
import { fmt, formatNumber, formatStorage, type Locale } from "@/marketing/locale";
import type { MarketingDictionary } from "@/marketing/types";
import { cn } from "@/lib/utils";
import { btn } from "./ui";

/** Where each plan's CTA goes: Free → sign-up, paid → checkout with plan + interval. */
export function planHref(id: PlanId, interval: BillingInterval) {
  return isPaidPlan(id) ? `/checkout?plan=${id}&interval=${interval}` : "/signup";
}

export function planBullets(id: PlanId, t: MarketingDictionary["pricing"], locale: Locale) {
  const p = PLANS[id];
  const b = t.bullets;
  const n = (v: number) => formatNumber(locale, v);
  return [
    fmt(b.scans, { n: n(p.scansPerMonth) }),
    fmt(p.maxUsers === 1 ? b.user : b.users, { n: n(p.maxUsers) }),
    fmt(b.storage, { size: formatStorage(locale, p.storageMb) }),
    b.core,
    p.features.reports === "full" ? b.reportsFull : b.reportsBasic,
    p.features.xlsxAdvancedAnalytics && b.xlsx,
    p.assistantPerMonth > 0 && fmt(b.assistant, { n: n(p.assistantPerMonth) }),
    p.features.approvalsAdvancedRoles && b.approvals,
    b.support[p.support],
  ].filter((x): x is string => typeof x === "string");
}

export function PricingCard({ id, interval, t, locale }: { id: PlanId; interval: BillingInterval; t: MarketingDictionary["pricing"]; locale: Locale }) {
  const p = PLANS[id];
  const paid = isPaidPlan(id);
  const highlighted = !!p.highlighted;
  const yearly = interval === "year";
  const plan = t.plans[id];
  return (
    <article
      aria-labelledby={`plan-${id}`}
      className={cn(
        "relative flex flex-col rounded-3xl p-6 ring-1",
        highlighted ? "bg-ink text-white shadow-[0_30px_80px_-30px_rgba(101,88,245,0.8)] ring-[#6558F5]/60" : "bg-surface text-fg shadow-card ring-border",
      )}
    >
      {highlighted && (
        <span className="absolute -top-3 left-6 rounded-full bg-[#6558F5] px-3 py-1 text-[11.5px] font-semibold text-white">{t.popular}</span>
      )}
      <h3 id={`plan-${id}`} className="text-[18px] font-semibold tracking-[-0.02em]">{plan.name}</h3>
      <p className={cn("mt-1 min-h-[2.75rem] text-[14px] leading-snug", highlighted ? "text-white/75" : "text-muted")}>{plan.tagline}</p>

      <div className="mt-5 flex items-baseline gap-1">
        <span className="tabular text-[40px] font-semibold leading-none tracking-[-0.04em]">{formatPrice(yearly ? p.price.year : p.price.month, locale)}</span>
        {paid && <span className={cn("text-[15px]", highlighted ? "text-white/70" : "text-muted")}>{yearly ? t.perYear : t.perMonth}</span>}
      </div>
      <p className={cn("tabular mt-2 min-h-[1.25rem] text-[13px]", highlighted ? "text-white/75" : "text-muted")}>
        {!paid ? t.freeForever : yearly ? fmt(t.billedYearly, { total: formatPrice(p.price.year, locale), monthly: formatPrice(yearlyMonthlyEquivalent(id), locale) }) : t.billedMonthly}
      </p>
      <p className="mt-1 min-h-[1.5rem]">
        {paid && yearly && (
          <span className={cn("tabular inline-block rounded-full px-2 py-0.5 text-[11.5px] font-semibold", highlighted ? "bg-[#10B981]/20 text-[#6EE7B7]" : "bg-success-soft text-[#047857] dark:text-success")}>
            {fmt(t.saveBadge, { pct: formatNumber(locale, yearlySavingPct(id)) })}
          </span>
        )}
      </p>

      <Link
        href={planHref(id, interval)}
        className={cn("mt-5 w-full px-3 text-[14px]", highlighted ? btn.primary : btn.ghostLight)}
        aria-label={paid ? `${fmt(t.ctaPaid, { plan: plan.name })} — ${yearly ? t.yearly : t.monthly}` : undefined}
      >
        {paid ? fmt(t.ctaPaid, { plan: plan.name }) : t.ctaFree}
        <ArrowRight className="size-4" aria-hidden />
      </Link>

      <ul className="mt-6 space-y-2.5 text-[14px]">
        {planBullets(id, t, locale).map((b) => (
          <li key={b} className="flex gap-2.5">
            <Check className={cn("mt-0.5 size-4 shrink-0", highlighted ? "text-[#6EE7B7]" : "text-success")} aria-hidden />
            <span className={highlighted ? "text-white/90" : "text-fg"}>{b}</span>
          </li>
        ))}
      </ul>
    </article>
  );
}
