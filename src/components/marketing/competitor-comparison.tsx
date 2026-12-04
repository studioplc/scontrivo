import { ExternalLink } from "lucide-react";
import { benchmarkSavingPct, COMPETITOR_BENCHMARK, formatPrice, PLANS } from "@/lib/plans";
import { fmt, formatDay, formatNumber, type Locale } from "@/marketing/locale";
import type { MarketingDictionary } from "@/marketing/types";
import { Container, SectionHeading } from "./ui";

/** Competitor list prices are in USD (their currency). This section is not rendered while DolceBazar prices are in euros. */
const formatUsd = (cents: number) => `$${(cents / 100).toFixed(2)}`;

/** Price-only comparison at equal digital-scan volume, dated and sourced. No feature checkmarks for the competitor. */
export function CompetitorComparison({ t, pricing, locale }: { t: MarketingDictionary["competitor"]; pricing: MarketingDictionary["pricing"]; locale: Locale }) {
  const b = COMPETITOR_BENCHMARK;
  const pct = (v: number) => `−${formatNumber(locale, v)}${locale === "fr" ? " %" : "%"}`;
  return (
    <section aria-labelledby="competitor-title" className="py-16 sm:py-24">
      <Container>
        <SectionHeading id="competitor-title" eyebrow={t.eyebrow} title={t.title} body={t.subtitle} />
        <div className="relative mx-auto mt-10 max-w-4xl overflow-x-auto rounded-3xl bg-surface shadow-card ring-1 ring-border" tabIndex={0} role="region" aria-labelledby="competitor-title">
          <table className="w-full min-w-[640px] border-collapse text-[14px]">
            <thead>
              <tr className="border-b border-border text-[12.5px] text-muted">
                <th scope="col" rowSpan={2} className="px-5 py-3 text-left font-medium">{t.tier}</th>
                <th scope="colgroup" colSpan={3} className="border-l border-border px-3 pt-3 text-center font-semibold text-fg">{t.monthly}</th>
                <th scope="colgroup" colSpan={3} className="border-l border-border px-3 pt-3 text-center font-semibold text-fg">{t.yearly}</th>
              </tr>
              <tr className="border-b border-border text-[12px] text-muted">
                {[0, 1].map((k) => (
                  <Cols key={k} them={fmt(t.them, { name: b.name })} us={t.us} saving={t.saving} />
                ))}
              </tr>
            </thead>
            <tbody>
              {b.rows.map((row) => (
                <tr key={row.plan} className="border-t border-border">
                  <th scope="row" className="px-5 py-4 text-left font-normal">
                    <span className="block font-semibold text-fg">{pricing.plans[row.plan].name}</span>
                    <span className="tabular block text-[12.5px] text-muted">{fmt(t.scansUsers, { scans: formatNumber(locale, row.scans), users: formatNumber(locale, row.users) })}</span>
                  </th>
                  <td className="tabular border-l border-border px-3 py-4 text-center text-muted">{formatUsd(row.monthly)}</td>
                  <td className="tabular px-3 py-4 text-center font-semibold text-fg">{formatPrice(PLANS[row.plan].price.month, locale)}</td>
                  <td className="tabular px-3 py-4 text-center font-semibold text-[#047857] dark:text-success">{pct(benchmarkSavingPct(row, "month"))}</td>
                  <td className="tabular border-l border-border px-3 py-4 text-center text-muted">{formatUsd(row.yearly)}</td>
                  <td className="tabular px-3 py-4 text-center font-semibold text-fg">{formatPrice(PLANS[row.plan].price.year, locale)}</td>
                  <td className="tabular px-3 py-4 text-center font-semibold text-[#047857] dark:text-success">{pct(benchmarkSavingPct(row, "year"))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mx-auto mt-6 max-w-4xl space-y-2 text-[13px] leading-relaxed text-muted">
          <p>
            {fmt(t.checked, { date: formatDay(locale, b.checkedOn) })}{" "}
            <a href={b.source} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1 font-medium text-fg underline underline-offset-2 hover:text-brand">
              {b.source.replace(/^https?:\/\//, "")}
              <ExternalLink className="size-3" aria-hidden />
            </a>
          </p>
          {t.caveats.map((c) => (
            <p key={c}>{fmt(c, { name: b.name })}</p>
          ))}
          <p>{pricing.notes[0]}</p>
        </div>
      </Container>
    </section>
  );
}

function Cols({ them, us, saving }: { them: string; us: string; saving: string }) {
  return (
    <>
      <th scope="col" className="border-l border-border px-3 pb-3 pt-1 text-center font-medium">{them}</th>
      <th scope="col" className="px-3 pb-3 pt-1 text-center font-medium">{us}</th>
      <th scope="col" className="px-3 pb-3 pt-1 text-center font-medium">{saving}</th>
    </>
  );
}
