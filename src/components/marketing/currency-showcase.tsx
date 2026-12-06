import { Info } from "lucide-react";
import { demoFor, toBase } from "@/marketing/demo-data";
import { fmt, formatAmount, formatMoney, type Locale } from "@/marketing/locale";
import type { MarketingDictionary } from "@/marketing/types";
import { Container, DemoBadge, Glow, SectionHeading } from "./ui";

export function CurrencyShowcase({ t, common, locale }: { t: MarketingDictionary["currency"]; common: MarketingDictionary["common"]; locale: Locale }) {
  const { base, showcase } = demoFor(locale);
  const BASE_SYMBOL = base.symbol;
  const rows = showcase.map((c, i) => ({ ...c, ...t.rows[i], base: toBase(c.amount, c.rate) }));
  const total = Math.round(rows.reduce((s, r) => s + r.base, 0) * 100) / 100;
  return (
    <section aria-labelledby="currency-title" className="relative isolate overflow-hidden bg-ink py-20 sm:py-28">
      <Glow />
      <Container className="grid items-center gap-12 lg:grid-cols-2 lg:gap-16">
        <div>
          <SectionHeading id="currency-title" eyebrow={t.eyebrow} title={t.title} body={t.body} dark align="left" />
          <p className="mt-6 flex max-w-lg gap-2 text-[14px] leading-relaxed text-white/70">
            <Info className="mt-0.5 size-4 shrink-0 text-[#B4ABFF]" aria-hidden />
            {fmt(t.note, { base: base.code })}
          </p>
        </div>
        <div className="rounded-3xl bg-white/[0.04] p-2 ring-1 ring-white/10 backdrop-blur">
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 pb-2 pt-3">
            <DemoBadge dark>{common.demoBadge}</DemoBadge>
            <span className="text-[12px] font-medium text-white/70">{common.exampleRates}</span>
          </div>
          <table className="w-full text-left">
            <caption className="sr-only">{t.title} — {common.demoBadge}. {common.exampleRates}.</caption>
            <thead>
              <tr className="text-[12px] text-white/70">
                <th scope="col" className="px-4 py-2 font-medium"><span className="sr-only">{t.rows[0]?.merchant}</span></th>
                <th scope="col" className="px-4 py-2 text-right font-medium">{t.original}</th>
                <th scope="col" className="px-4 py-2 text-right font-medium">{fmt(t.base, { base: base.code })}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.currency} className="border-t border-white/10">
                  <th scope="row" className="px-4 py-4 font-normal">
                    <span className="block text-[15px] font-medium text-white">{r.city}</span>
                    <span className="block text-[12.5px] text-white/65">{r.merchant} · {r.category}</span>
                  </th>
                  <td className="tabular px-4 py-4 text-right align-top">
                    <span className="block text-[15px] font-medium text-white">{formatMoney(locale, r.symbol, r.amount, r.digits)}</span>
                    <span className="block text-[11.5px] text-white/60">{common.exampleRate}: {formatAmount(locale, r.rate, r.rate < 1 ? 3 : 2)}</span>
                  </td>
                  <td className="tabular px-4 py-4 text-right align-top text-[15px] font-semibold text-white">{formatMoney(locale, BASE_SYMBOL, r.base)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-white/15">
                <th scope="row" colSpan={2} className="px-4 py-4 text-[14px] font-medium text-white/80">{fmt(t.total, { base: base.code })}</th>
                <td className="tabular px-4 py-4 text-right text-[20px] font-semibold tracking-tight text-white">{formatMoney(locale, BASE_SYMBOL, total)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </Container>
    </section>
  );
}
