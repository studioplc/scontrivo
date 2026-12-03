import { Check, Minus } from "lucide-react";
import { formatPrice, PAGES_PER_SCAN, PLAN_IDS, PLANS, UPLOAD_LIMITS, USAGE_ALERT_THRESHOLDS, yearlyMonthlyEquivalent, type PlanId, type PlanVersion } from "@/lib/plans";
import { fmt, formatNumber, formatStorage, type Locale } from "@/marketing/locale";
import type { MarketingDictionary } from "@/marketing/types";
import { cn } from "@/lib/utils";
import { Container } from "./ui";

type Cell = string | boolean;
type Row = { label: string; cell: (p: PlanVersion, id: PlanId) => Cell };

/** Full plan comparison (§5.1 rows + limits), derived entirely from src/lib/plans.ts. */
export function ComparisonTable({ t, pricing, common, locale }: { t: MarketingDictionary["table"]; pricing: MarketingDictionary["pricing"]; common: MarketingDictionary["common"]; locale: Locale }) {
  const r = t.rows;
  const n = (v: number) => formatNumber(locale, v);
  const groups: { title: string; rows: Row[] }[] = [
    {
      title: t.groups.price,
      rows: [
        { label: r.monthly, cell: (p) => formatPrice(p.price.month, locale) },
        { label: r.yearly, cell: (p) => formatPrice(p.price.year, locale) },
        { label: r.yearlyEq, cell: (_p, id) => formatPrice(yearlyMonthlyEquivalent(id), locale) },
      ],
    },
    {
      title: t.groups.usage,
      rows: [
        { label: r.scans, cell: (p) => n(p.scansPerMonth) },
        { label: r.users, cell: (p) => n(p.maxUsers) },
        { label: r.storage, cell: (p) => formatStorage(locale, p.storageMb) },
        { label: r.fileSize, cell: () => fmt(t.values.mb, { n: n(UPLOAD_LIMITS.maxFileMb) }) },
        { label: r.pdfPages, cell: () => fmt(t.values.pages, { n: n(UPLOAD_LIMITS.maxPdfPages) }) },
      ],
    },
    {
      title: t.groups.features,
      rows: [
        { label: r.mobileCapture, cell: (p) => p.features.mobileCapture },
        { label: r.manualEntry, cell: (p) => p.features.manualEntry },
        { label: r.multiCurrency, cell: (p) => p.features.multiCurrency },
        { label: r.duplicateDetection, cell: (p) => p.features.duplicateDetection },
        { label: r.reports, cell: (p) => (p.features.reports === "full" ? true : t.values.basic) },
        { label: r.xlsx, cell: (p) => p.features.xlsxAdvancedAnalytics },
        { label: r.assistant, cell: (p) => (p.assistantPerMonth > 0 ? fmt(t.values.requests, { n: n(p.assistantPerMonth) }) : false) },
        { label: r.approvals, cell: (p) => p.features.approvalsAdvancedRoles },
      ],
    },
    { title: t.groups.support, rows: [{ label: r.support, cell: (p) => pricing.bullets.support[p.support] }] },
  ];

  const render = (c: Cell) =>
    c === true ? (
      <><Check className="mx-auto size-4 text-success" aria-hidden /><span className="sr-only">{common.included}</span></>
    ) : c === false ? (
      <><Minus className="mx-auto size-4 text-subtle" aria-hidden /><span className="sr-only">{common.notIncluded}</span></>
    ) : (
      c
    );

  const alerts = USAGE_ALERT_THRESHOLDS.map((x) => `${x}%`).join(" / ");

  return (
    <section id="compare" aria-labelledby="compare-title" className="scroll-mt-20 py-16 sm:py-24">
      <Container>
        <h2 id="compare-title" className="text-balance text-center text-[clamp(1.75rem,1.2rem+2vw,2.5rem)] font-semibold tracking-[-0.03em] text-fg">{t.title}</h2>
        <div className="relative mt-10 overflow-x-auto rounded-3xl bg-surface shadow-card ring-1 ring-border" tabIndex={0} role="region" aria-labelledby="compare-title">
          <table className="w-full min-w-[720px] border-collapse text-[14px]">
            <caption className="sr-only">{t.caption}</caption>
            <thead>
              <tr className="border-b border-border">
                <th scope="col" className="sticky left-0 z-10 bg-surface px-4 py-4 text-left font-medium text-muted sm:px-6">{t.feature}</th>
                {PLAN_IDS.map((id) => (
                  <th key={id} scope="col" className={cn("px-3 py-4 text-center text-[15px] font-semibold text-fg", PLANS[id].highlighted && "bg-brand-soft/60")}>
                    {pricing.plans[id].name}
                  </th>
                ))}
              </tr>
            </thead>
            {groups.map((g) => (
              <tbody key={g.title}>
                <tr>
                  <th scope="colgroup" colSpan={PLAN_IDS.length + 1} className="sticky left-0 bg-surface-2 px-4 py-2 text-left text-[12px] font-semibold uppercase tracking-[0.1em] text-muted sm:px-6">
                    {g.title}
                  </th>
                </tr>
                {g.rows.map((row) => (
                  <tr key={row.label} className="border-t border-border">
                    <th scope="row" className="sticky left-0 z-10 bg-surface px-4 py-3 text-left font-normal text-fg sm:px-6">{row.label}</th>
                    {PLAN_IDS.map((id) => (
                      <td key={id} className={cn("tabular px-3 py-3 text-center text-fg", PLANS[id].highlighted && "bg-brand-soft/40")}>
                        {render(row.cell(PLANS[id], id))}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
        </div>

        <div className="mt-8 grid gap-4 lg:grid-cols-[1.4fr_1fr]">
          <div className="rounded-3xl bg-surface p-6 ring-1 ring-border">
            <h3 className="text-[17px] font-semibold text-fg">{t.scanRule.title}</h3>
            <ul className="mt-3 list-disc space-y-2 pl-5 text-[14.5px] leading-relaxed text-muted marker:text-subtle">
              {t.scanRule.items.map((i) => (
                <li key={i}>{fmt(i, { pages: PAGES_PER_SCAN, alerts })}</li>
              ))}
            </ul>
          </div>
          <div className="rounded-3xl border border-dashed border-border-strong p-6">
            <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[11px] font-semibold text-muted ring-1 ring-border">{common.comingLater}</span>
            <p className="mt-3 text-[14.5px] leading-relaxed text-muted">{t.packs}</p>
            <p className="mt-3 text-[13px] text-muted">{pricing.notes[0]}</p>
          </div>
        </div>
      </Container>
    </section>
  );
}
