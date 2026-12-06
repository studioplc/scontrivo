"use client";
import { useRef, useState } from "react";
import { ArrowRight, Car, Check, Fingerprint, FileText, Utensils, Sparkles, ShieldCheck } from "lucide-react";
import { demoFor, toBase, type DemoExample, type DemoId } from "@/marketing/demo-data";
import { fmt, formatAmount, formatDay, formatMoney, type Locale } from "@/marketing/locale";
import type { MarketingDictionary } from "@/marketing/types";
import { cn } from "@/lib/utils";
import { btn, DemoBadge } from "./ui";
import "./marketing.css";

const ICONS: Record<DemoId, typeof Utensils> = { restaurant: Utensils, invoice: FileText, taxi: Car };
const d = (s: number) => ({ "--sv-delay": `${s}s` }) as React.CSSProperties;

/** Fully client-side demo on fictional documents: no upload, no network call. */
export function ReceiptDemo({ t, common, locale, signupHref }: { t: MarketingDictionary["demo"]; common: MarketingDictionary["common"]; locale: Locale; signupHref: string }) {
  const [active, setActive] = useState<DemoId>("restaurant");
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const { base, examples: DEMO_EXAMPLES } = demoFor(locale);
  const ex = DEMO_EXAMPLES.find((e) => e.id === active)!;

  const onKey = (e: React.KeyboardEvent, i: number) => {
    const n = DEMO_EXAMPLES.length;
    const next = e.key === "ArrowRight" ? (i + 1) % n : e.key === "ArrowLeft" ? (i - 1 + n) % n : e.key === "Home" ? 0 : e.key === "End" ? n - 1 : -1;
    if (next < 0) return;
    e.preventDefault();
    setActive(DEMO_EXAMPLES[next].id);
    tabs.current[next]?.focus();
  };

  return (
    <div>
      <div className="flex flex-col items-center gap-4">
        <div role="tablist" aria-label={t.tablist} className="flex max-w-full gap-1 overflow-x-auto rounded-full bg-surface-2 p-1 ring-1 ring-inset ring-border scrollbar-none">
          {DEMO_EXAMPLES.map((e, i) => {
            const Icon = ICONS[e.id];
            const selected = e.id === active;
            return (
              <button
                key={e.id}
                ref={(el) => { tabs.current[i] = el; }}
                role="tab"
                type="button"
                id={`demo-tab-${e.id}`}
                aria-selected={selected}
                aria-controls={`demo-panel-${e.id}`}
                tabIndex={selected ? 0 : -1}
                onClick={() => setActive(e.id)}
                onKeyDown={(ev) => onKey(ev, i)}
                className={cn(
                  "inline-flex min-h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-full px-3.5 text-[13.5px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--brand)] sm:px-4",
                  selected ? "bg-surface text-fg shadow-card ring-1 ring-border" : "text-muted hover:text-fg",
                )}
              >
                <Icon className="size-4" aria-hidden />
                {t.tabs[e.id]} · {e.currency}
              </button>
            );
          })}
        </div>
        <DemoBadge>{common.demoBadge}</DemoBadge>
      </div>

      <div
        role="tabpanel"
        id={`demo-panel-${ex.id}`}
        aria-labelledby={`demo-tab-${ex.id}`}
        tabIndex={0}
        className="mt-8 rounded-[28px] bg-surface p-3 shadow-pop ring-1 ring-border focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--brand)] sm:p-4"
      >
        <div key={ex.id} className="grid gap-3 sm:gap-4 lg:grid-cols-[0.9fr_1.1fr]">
          <div className="rounded-[20px] bg-[linear-gradient(135deg,#eceaf9,#f6f5fb)] p-5 dark:bg-[linear-gradient(135deg,#1b1d33,#141a28)] sm:p-8">
            <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-muted">{t.document} · {t.docTypes[ex.id]}</p>
            <DemoDocument ex={ex} t={t} locale={locale} />
          </div>
          <div className="flex flex-col p-2 sm:p-4">
            <div className="flex items-center justify-between gap-3">
              <p className="inline-flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-[0.12em] text-muted">
                <Sparkles className="size-3.5 text-brand" aria-hidden /> {t.extracted}
              </p>
            </div>
            <dl className="mt-4 divide-y divide-border rounded-2xl ring-1 ring-border">
              <Field label={t.fields.merchant} value={ex.merchant} delay={0.05} />
              <Field label={t.fields.date} value={formatDay(locale, ex.date)} delay={0.12} tabular />
              <Field label={t.fields.category} value={t.categories[ex.id]} delay={0.19} />
              <Field label={t.fields.payment} value={t.payment[ex.id]} delay={0.26} />
              {ex.tax > 0 && <Field label={t.fields.tax} value={formatMoney(locale, ex.symbol, ex.tax)} delay={0.3} tabular />}
              <Field label={t.fields.total} value={formatMoney(locale, ex.symbol, ex.total)} delay={0.34} tabular strong />
            </dl>

            <div className="sv-reveal mt-4 rounded-2xl bg-brand-soft p-4" style={d(0.45)}>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="text-[13px] font-medium text-fg">{fmt(t.fields.converted, { base: base.code })}</span>
                <span className="tabular text-[22px] font-semibold tracking-tight text-fg">{formatMoney(locale, base.symbol, toBase(ex.total, ex.rate))}</span>
              </div>
              <p className="mt-1 text-[12.5px] text-muted">
                {ex.currency === base.code ? (
                  t.sameCurrency
                ) : (
                  <>
                    <span className="font-semibold text-fg">{common.exampleRate}</span> · {fmt(t.rateLine, { from: ex.currency, rate: formatAmount(locale, ex.rate), base: base.code })}
                  </>
                )}
              </p>
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              <span className="sv-pop inline-flex items-center gap-1.5 rounded-full bg-success-soft px-3 py-1.5 text-[12.5px] font-semibold text-[#047857] dark:text-success" style={d(0.6)}>
                <Check className="size-3.5" strokeWidth={3} aria-hidden /> {t.validated}
              </span>
              <span className="sv-pop inline-flex items-center gap-1.5 rounded-full bg-surface-2 px-3 py-1.5 text-[12.5px] font-medium text-fg ring-1 ring-border" style={d(0.75)}>
                <Fingerprint className="size-3.5 text-brand" aria-hidden /> {t.original} · <span className="text-muted">{t.originalDetail}</span>
              </span>
            </div>
            <p className="mt-3 inline-flex items-center gap-1.5 text-[12.5px] text-muted">
              <ShieldCheck className="size-3.5" aria-hidden /> {t.review}
            </p>

            <div className="mt-6 lg:mt-auto lg:pt-6">
              <a href={signupHref} className={btn.primary}>
                {t.cta} <ArrowRight className="size-4" aria-hidden />
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function Field({ label, value, delay, tabular, strong }: { label: string; value: string; delay: number; tabular?: boolean; strong?: boolean }) {
  return (
    <div className="sv-reveal flex items-center justify-between gap-4 px-4 py-3" style={d(delay)}>
      <dt className="text-[13px] text-muted">{label}</dt>
      <dd className={cn("text-right text-[14px] text-fg", tabular && "tabular", strong ? "text-[16px] font-semibold" : "font-medium")}>{value}</dd>
    </div>
  );
}

function DemoDocument({ ex, t, locale }: { ex: DemoExample; t: MarketingDictionary["demo"]; locale: Locale }) {
  const w = t.receiptWords;
  const amt = (n: number) => formatAmount(locale, n);
  const isInvoice = ex.id === "invoice";
  return (
    <div
      className={cn(
        "mx-auto mt-5 bg-white text-[#1f2937] shadow-[0_20px_50px_-20px_rgba(17,24,39,0.45)]",
        isInvoice ? "max-w-[340px] rounded-md p-6" : "max-w-[260px] rotate-[-1.5deg] px-5 pb-7 pt-5 [clip-path:polygon(0_0,100%_0,100%_calc(100%-8px),94%_100%,88%_calc(100%-8px),82%_100%,76%_calc(100%-8px),70%_100%,64%_calc(100%-8px),58%_100%,52%_calc(100%-8px),46%_100%,40%_calc(100%-8px),34%_100%,28%_calc(100%-8px),22%_100%,16%_calc(100%-8px),10%_100%,4%_calc(100%-8px),0_100%)]",
      )}
    >
      {isInvoice ? (
        <>
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[14px] font-bold tracking-tight">{ex.merchant}</p>
              <p className="mt-0.5 text-[10.5px] text-[#475569]">{ex.address}</p>
            </div>
            <p className="text-right text-[10.5px] font-semibold uppercase tracking-wider text-[#6558F5]">{w.invoice}<br /><span className="tabular font-normal text-[#475569]">#2026-0417</span></p>
          </div>
          <p className="mt-4 text-[10.5px] text-[#475569]">{formatDay(locale, ex.date)} · {w.due} 30d</p>
          <div className="mt-3 grid grid-cols-[1fr_auto_auto] gap-x-4 border-y border-[#e5e7eb] py-2 text-[11px]">
            <span />
            <span className="font-semibold">{w.qty}</span>
            <span className="text-right font-semibold">{ex.currency}</span>
            {ex.lines.map((l) => (
              <span key={l.label} className="contents">
                <span>{l.label}</span>
                <span className="tabular">1</span>
                <span className="tabular text-right">{amt(l.amount)}</span>
              </span>
            ))}
          </div>
          <div className="ml-auto mt-2 w-40 text-[11px]">
            <p className="flex justify-between"><span className="text-[#475569]">{w.subtotal}</span><span className="tabular">{amt(ex.total - ex.tax)}</span></p>
            <p className="flex justify-between"><span className="text-[#475569]">VAT 20%</span><span className="tabular">{amt(ex.tax)}</span></p>
            <p className="mt-1 flex justify-between border-t border-[#e5e7eb] pt-1 text-[12.5px] font-bold"><span>{w.total}</span><span className="tabular">{ex.symbol}&nbsp;{amt(ex.total)}</span></p>
          </div>
        </>
      ) : (
        <>
          <p className="text-center text-[12.5px] font-bold uppercase tracking-wider">{ex.merchant}</p>
          <p className="mt-0.5 text-center text-[10px] text-[#475569]">{ex.address}</p>
          <p className="mt-1 text-center text-[10px] text-[#475569]">{formatDay(locale, ex.date)}</p>
          <div className="my-3 border-t border-dashed border-[#cbd5e1]" />
          {ex.lines.map((l) => (
            <p key={l.label} className="flex justify-between text-[11px] leading-[1.8]">
              <span>{ex.id === "taxi" ? w.fare : l.label}</span>
              <span className="tabular">{amt(l.amount)}</span>
            </p>
          ))}
          {ex.service > 0 && (
            <p className="flex justify-between text-[11px] leading-[1.8] text-[#475569]">
              <span>{ex.id === "taxi" ? w.tip : w.service}</span>
              <span className="tabular">{amt(ex.service)}</span>
            </p>
          )}
          <div className="my-2 border-t border-dashed border-[#cbd5e1]" />
          <p className="flex justify-between text-[13px] font-bold">
            <span>{w.total}</span>
            <span className="tabular">{formatMoney(locale, ex.symbol, ex.total)}</span>
          </p>
          <p className="mt-4 text-center text-[10px] text-[#475569]">{w.thanks}</p>
        </>
      )}
    </div>
  );
}
