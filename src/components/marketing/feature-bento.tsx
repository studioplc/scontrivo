import Link from "next/link";
import { ArrowRight, Check, Copy, FileSpreadsheet, FileText, Fingerprint, ImageIcon, Plus, ShieldCheck, Smartphone, TriangleAlert, Utensils } from "lucide-react";
import { formatMoney, type Locale } from "@/marketing/locale";
import type { MarketingDictionary } from "@/marketing/types";
import { cn } from "@/lib/utils";
import { btn, Container, DemoBadge, SectionHeading } from "./ui";

export function FeatureBento({ t, locale, featuresHref, showMoreLink = true }: { t: MarketingDictionary; locale: Locale; featuresHref: string; showMoreLink?: boolean }) {
  const b = t.bento;
  const c = b.cards;
  const m = b.mock;
  return (
    <section id="product" aria-labelledby="bento-title" className="scroll-mt-20 bg-surface-2/60 py-20 sm:py-28">
      <Container>
        <SectionHeading id="bento-title" eyebrow={b.eyebrow} title={b.title} />
        <div className="mt-4 flex justify-center">
          <DemoBadge>{t.common.demoBadge}</DemoBadge>
        </div>
        <div className="mt-12 grid grid-flow-dense gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Card className="sm:col-span-2" title={c.scanner.title} body={c.scanner.body}>
            <ScannerMock m={m} locale={locale} />
          </Card>
          <Card className="lg:row-span-2" title={c.phone.title} body={c.phone.body}>
            <PhoneMock m={m} />
          </Card>
          <Card title={c.global.title} body={c.global.body}>
            <CurrencyMock m={m} />
          </Card>
          <Card title={c.aiChoice.title} body={c.aiChoice.body}>
            <AiChoiceMock m={m} />
          </Card>
          <Card className="sm:col-span-2" title={c.reports.title} body={c.reports.body}>
            <ReportMock m={m} locale={locale} />
          </Card>
          <Card title={c.originals.title} body={c.originals.body}>
            <OriginalsMock m={m} />
          </Card>
          <Card title={c.analytics.title} body={c.analytics.body}>
            <AnalyticsMock m={m} />
          </Card>
          <Card className="sm:col-span-2" title={c.duplicates.title} body={c.duplicates.body}>
            <DuplicateMock m={m} locale={locale} />
          </Card>
        </div>
        {showMoreLink && (
          <div className="mt-10 flex justify-center">
            <Link href={featuresHref} className={btn.ghostLight}>
              {b.seeAll} <ArrowRight className="size-4" aria-hidden />
            </Link>
          </div>
        )}
      </Container>
    </section>
  );
}

function Card({ title, body, badge, className, children }: { title: string; body: string; badge?: string; className?: string; children: React.ReactNode }) {
  return (
    <article className={cn("group flex flex-col overflow-hidden rounded-3xl bg-surface shadow-card ring-1 ring-border", className)}>
      <div aria-hidden className="relative flex min-h-[200px] flex-1 items-center justify-center overflow-hidden bg-[radial-gradient(120%_80%_at_50%_0%,color-mix(in_oklab,var(--brand)_10%,transparent),transparent)] p-5 sm:p-6">
        {children}
      </div>
      <div className="p-6 pt-2">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-[18px] font-semibold tracking-[-0.02em] text-fg">{title}</h3>
          {badge && <span className="rounded-full bg-brand-soft px-2 py-0.5 text-[11px] font-semibold text-fg">{badge}</span>}
        </div>
        <p className="mt-1.5 text-[15px] leading-relaxed text-muted">{body}</p>
      </div>
    </article>
  );
}

const panel = "rounded-2xl bg-surface ring-1 ring-border shadow-card";
type Mock = MarketingDictionary["bento"]["mock"];

function ScannerMock({ m, locale }: { m: Mock; locale: Locale }) {
  return (
    <div className="flex w-full max-w-[520px] items-center gap-4">
      <div className="relative hidden w-[150px] shrink-0 rotate-[-2deg] bg-white p-3 shadow-pop sm:block">
        <div className="mx-auto h-2 w-20 rounded bg-[#1f2937]" />
        <div className="mx-auto mt-1.5 h-1 w-24 rounded bg-[#cbd5e1]" />
        {[70, 55, 62].map((w, i) => (
          <div key={i} className="mt-2.5 flex justify-between">
            <div className="h-1.5 rounded bg-[#cbd5e1]" style={{ width: `${w}%` }} />
            <div className="h-1.5 w-6 rounded bg-[#cbd5e1]" />
          </div>
        ))}
        <div className="mt-3 flex justify-between">
          <div className="h-2 w-10 rounded bg-[#1f2937]" />
          <div className="h-2 w-12 rounded bg-[#1f2937]" />
        </div>
        <div className="absolute inset-x-1.5 top-1.5 h-6 rounded border-2 border-[#6558F5]/70 bg-[#6558F5]/10" />
        <div className="absolute bottom-1.5 right-1.5 h-5 w-[58px] rounded border-2 border-[#6558F5]/70 bg-[#6558F5]/10" />
      </div>
      <div className={cn(panel, "flex-1 divide-y divide-border text-[12.5px]")}>
        {[
          { k: "Lotus Garden Kitchen", ok: true },
          { k: formatMoney(locale, "HK$", 495), ok: true, num: true },
          { k: formatMoney(locale, "HK$", 45), ok: false, num: true },
        ].map((r) => (
          <div key={r.k} className="flex items-center justify-between gap-3 px-3 py-2.5">
            <span className={cn("truncate font-medium text-fg", r.num && "tabular")}>{r.k}</span>
            {r.ok ? (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-success-soft px-2 py-0.5 text-[11px] font-semibold text-[#047857] dark:text-success"><Check className="size-3" strokeWidth={3} />{m.confident}</span>
            ) : (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-warning-soft px-2 py-0.5 text-[11px] font-semibold text-[#8a5a00] dark:text-warning"><TriangleAlert className="size-3" />{m.needsReview}</span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function PhoneMock({ m }: { m: Mock }) {
  return (
    <div className="relative">
      <div className="h-[300px] w-[160px] rounded-[30px] bg-ink p-2 shadow-pop">
        <div className="relative flex h-full flex-col items-center justify-end overflow-hidden rounded-[24px] bg-[radial-gradient(circle_at_50%_35%,#30364a,#0b0e15_75%)] pb-5">
          <div className="absolute left-1/2 top-12 h-[120px] w-[90px] -translate-x-1/2 rotate-[4deg] bg-white/95" />
          <svg className="absolute left-1/2 top-9 h-[150px] w-[120px] -translate-x-1/2" viewBox="0 0 120 150" fill="none">
            <path d="M3 20V8a5 5 0 0 1 5-5h12M100 3h12a5 5 0 0 1 5 5v12M117 130v12a5 5 0 0 1-5 5h-12M20 147H8a5 5 0 0 1-5-5v-12" stroke="#B4ABFF" strokeWidth="2.5" strokeLinecap="round" />
          </svg>
          <span className="mb-3 rounded-full bg-black/60 px-2.5 py-1 text-[10px] font-medium text-white">{m.capture}</span>
          <span className="grid size-11 place-items-center rounded-full ring-2 ring-white/80"><span className="size-8 rounded-full bg-white" /></span>
        </div>
      </div>
      <div className={cn(panel, "absolute -right-14 top-10 flex items-center gap-2 px-3 py-2 text-[11.5px] font-medium text-fg")}>
        <span className="grid size-6 place-items-center rounded-md bg-brand-soft"><Plus className="size-3.5 text-brand" /></span>
        {m.addToHome}
      </div>
      <div className={cn(panel, "absolute -left-10 bottom-16 flex items-center gap-2 px-3 py-2 text-[11.5px] font-medium text-fg")}>
        <Smartphone className="size-3.5 text-brand" /> PWA
      </div>
    </div>
  );
}

function CurrencyMock({ m }: { m: Mock }) {
  const codes = ["HKD", "EUR", "USD", "JPY", "GBP", "SGD"];
  return (
    <div className="w-full max-w-[300px]">
      <div className="flex flex-wrap justify-center gap-1.5">
        {codes.map((c, i) => (
          <span key={c} className={cn("tabular rounded-full px-2.5 py-1 text-[12px] font-semibold ring-1", i === 0 ? "bg-ink text-white ring-ink" : "bg-surface text-fg ring-border")}>{c}</span>
        ))}
      </div>
      <p className="mt-4 text-center text-[11.5px] text-muted">{m.historicalRate}</p>
    </div>
  );
}

function AiChoiceMock({ m }: { m: Mock }) {
  return (
    <div className={cn(panel, "w-full max-w-[290px] p-3")}>
      <p className="px-1 pb-2 text-[11.5px] font-semibold text-muted">{m.aiProvider}</p>
      <div className="flex items-center gap-2.5 rounded-xl bg-brand-soft px-3 py-2 text-[12px] ring-1 ring-brand/40">
        <span className="size-2 shrink-0 rounded-full bg-success" />
        <span className="min-w-0 flex-1 truncate font-semibold text-fg">Mistral Large <span className="font-normal text-muted">· Mistral AI</span></span>
        <span className="shrink-0 text-[11px] font-semibold text-brand">{m.selected}</span>
      </div>
      <p className="mt-1.5 flex items-center gap-2 rounded-xl px-3 py-2 text-[12px] text-fg ring-1 ring-border">
        <FileText className="size-3.5 shrink-0 text-muted" />
        <span className="min-w-0 flex-1 truncate">{m.aiOcr}</span>
        <Check className="size-3.5 shrink-0 text-success" />
      </p>
      <p className="mt-2 flex items-center gap-1.5 px-1 text-[11px] text-muted">
        <ShieldCheck className="size-3 shrink-0" />
        <span className="truncate">{m.aiConfiguredBy}</span>
      </p>
    </div>
  );
}

function OriginalsMock({ m }: { m: Mock }) {
  return (
    <div className={cn(panel, "w-full max-w-[290px] p-3 text-[12px]")}>
      <p className="flex items-center gap-2 font-medium text-fg">
        <ImageIcon className="size-4 shrink-0 text-brand" />
        <span className="min-w-0 flex-1 truncate">{m.originalFile}</span>
      </p>
      <p className="mt-2.5 flex items-center gap-2 rounded-lg bg-surface-2 px-2.5 py-1.5 font-mono text-[11px] text-muted">
        <Fingerprint className="size-3.5 shrink-0" />
        <span className="truncate">SHA-256 · 9f2c4b…e41a07</span>
      </p>
      <span className="mt-2.5 inline-flex items-center gap-1 rounded-full bg-success-soft px-2 py-0.5 text-[11px] font-semibold text-[#047857] dark:text-success">
        <ShieldCheck className="size-3" />{m.unchanged}
      </span>
    </div>
  );
}

function ReportMock({ m, locale }: { m: Mock; locale: Locale }) {
  return (
    <div className={cn(panel, "w-full max-w-[520px] p-4")}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[13px] font-semibold text-fg">{m.reportName}</p>
          <p className="tabular mt-0.5 text-[12px] text-muted">12 · {formatMoney(locale, "HK$", 9862.4)}</p>
        </div>
        <div className="flex gap-1.5">
          {[
            { l: "CSV", i: FileText },
            { l: "PDF", i: FileText },
            { l: "XLSX", i: FileSpreadsheet },
          ].map((x) => (
            <span key={x.l} className="inline-flex items-center gap-1 rounded-md bg-surface-2 px-2 py-1 text-[11px] font-semibold text-fg ring-1 ring-border"><x.i className="size-3" />{x.l}</span>
          ))}
        </div>
      </div>
      <ol className="mt-4 grid grid-cols-3 gap-2">
        {m.reportStatus.map((s, i) => (
          <li key={s} className="text-[11.5px]">
            <div className={cn("h-1.5 rounded-full", i < 2 ? "bg-brand" : "bg-brand/25")} />
            <p className={cn("mt-1.5 font-medium", i < 2 ? "text-fg" : "text-muted")}>{s}</p>
          </li>
        ))}
      </ol>
    </div>
  );
}

function AnalyticsMock({ m }: { m: Mock }) {
  const values = [86, 64, 42, 28, 14];
  return (
    <div className={cn(panel, "w-full max-w-[290px] p-4")}>
      <p className="text-[11.5px] font-semibold text-muted">{m.byCategory}</p>
      <div className="mt-3 space-y-2">
        {m.cats.map((c, i) => (
          <div key={c} className="grid grid-cols-[64px_1fr] items-center gap-2 text-[11px]">
            <span className="truncate text-fg">{c}</span>
            <div className="h-2.5 rounded-full bg-surface-2">
              <div className="h-full rounded-full" style={{ width: `${values[i] ?? 10}%`, background: `var(--chart-${i + 1})` }} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function DuplicateMock({ m, locale }: { m: Mock; locale: Locale }) {
  return (
    <div className="w-full max-w-[520px] space-y-2">
      {[0, 1].map((i) => (
        <div key={i} className={cn(panel, "flex items-center gap-3 px-3 py-2.5", i === 1 && "ring-2 ring-warning/60")}>
          <span className="grid size-8 place-items-center rounded-lg bg-surface-2 text-muted"><Utensils className="size-4" /></span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[12.5px] font-medium text-fg">Noodle Lab</p>
            <p className="text-[11px] text-muted">{i === 0 ? "IMG_2041.jpg" : "noodle-lab.pdf"}</p>
          </div>
          <span className="tabular text-[12.5px] font-semibold text-fg">{formatMoney(locale, "HK$", 168.5)}</span>
          {i === 1 && (
            <span className="hidden items-center gap-1 rounded-full bg-warning-soft px-2 py-0.5 text-[11px] font-semibold text-[#8a5a00] dark:text-warning sm:inline-flex">
              <Copy className="size-3" />{m.likelyDuplicate}
            </span>
          )}
        </div>
      ))}
      <p className="flex items-center gap-1.5 pl-1 text-[11.5px] text-muted">
        <TriangleAlert className="size-3.5 text-warning" /> <span className="sm:hidden">{m.likelyDuplicate} · </span>{m.sameAmountDate}
      </p>
    </div>
  );
}
