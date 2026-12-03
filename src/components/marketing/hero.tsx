import Link from "next/link";
import { ArrowRight, Check, Sparkles, Utensils, Car, FileText, Printer, Search, LayoutGrid, Receipt, BarChart3, Settings } from "lucide-react";
import { PLANS } from "@/lib/plans";
import { DEMO_EXAMPLES } from "@/marketing/demo-data";
import { fmt, formatDay, formatMoney, type Locale } from "@/marketing/locale";
import type { MarketingDictionary } from "@/marketing/types";
import { cn } from "@/lib/utils";
import { btn, Container, DemoBadge, Eyebrow, Glow } from "./ui";
import "./marketing.css";

const delay = (s: number) => ({ "--sv-delay": `${s}s` }) as React.CSSProperties;

export function Hero({ t, locale, signupHref = "/signup" }: { t: MarketingDictionary; locale: Locale; signupHref?: string }) {
  const h = t.hero;
  return (
    <section aria-labelledby="hero-title" className="relative isolate overflow-hidden bg-ink pb-20 pt-28 sm:pb-28 sm:pt-36">
      <Glow />
      <Container className="grid items-center gap-14 lg:grid-cols-[1.02fr_1fr] lg:gap-8">
        <div className="max-w-xl">
          <Eyebrow dark className="sv-reveal">{h.eyebrow}</Eyebrow>
          <h1
            id="hero-title"
            className="sv-reveal mt-5 text-balance text-[clamp(2.6rem,1.5rem+5vw,5.25rem)] font-semibold leading-[0.98] tracking-[-0.045em] text-white"
            style={delay(0.05)}
          >
            {h.titleA}{" "}
            <span className="bg-gradient-to-r from-[#B4ABFF] via-[#8C80FF] to-[#6EE7B7] bg-clip-text text-transparent">{h.titleB}</span>
          </h1>
          <p className="sv-reveal mt-6 max-w-lg text-pretty text-[18px] leading-relaxed text-white/75" style={delay(0.12)}>
            {h.subtitle}
          </p>
          <div className="sv-reveal mt-8 flex flex-col gap-3 sm:flex-row" style={delay(0.18)}>
            <Link href={signupHref} className={cn(btn.primary, "min-h-12 px-6 text-base")}>
              {h.ctaPrimary}
              <ArrowRight className="size-4" aria-hidden />
            </Link>
            <a href="#how-it-works" className={cn(btn.ghostDark, "min-h-12 px-6 text-base")}>
              {h.ctaSecondary}
            </a>
          </div>
          <p className="sv-reveal mt-4 text-[14px] text-white/70" style={delay(0.24)}>
            {fmt(h.microcopy, { n: PLANS.free.scansPerMonth })}
          </p>
        </div>

        <HeroVisual t={t} locale={locale} />
      </Container>
    </section>
  );
}

function HeroVisual({ t, locale }: { t: MarketingDictionary; locale: Locale }) {
  const m = t.hero.mock;
  const r = DEMO_EXAMPLES[0];
  const money = (n: number) => formatMoney(locale, r.symbol, n);
  const rows = [
    { icon: Car, name: "Taxi Rive Gauche", cat: m.categories.transport, amount: formatMoney(locale, "€", 24.8) },
    { icon: FileText, name: "Atelier Nord", cat: m.categories.software, amount: formatMoney(locale, "€", 240) },
    { icon: Printer, name: "Cloud Print Co.", cat: m.categories.office, amount: formatMoney(locale, "€", 39) },
    { icon: Utensils, name: "Noodle Lab", cat: m.categories.meals, amount: formatMoney(locale, "€", 18.5) },
  ];

  return (
    <figure className="relative mx-auto h-[520px] w-full max-w-[580px] sm:h-[540px]" aria-label={t.hero.visualLabel}>
      <div aria-hidden className="absolute inset-0">
        {/* App panel, in light perspective */}
        <div className="absolute right-0 top-2 hidden w-[84%] sm:block lg:[transform:perspective(1800px)_rotateY(-12deg)_rotateX(5deg)]">
          <div className="sv-rise overflow-hidden rounded-2xl bg-[#0c1322]/95 shadow-[0_40px_120px_-30px_rgba(101,88,245,0.55)] ring-1 ring-white/10">
            <div className="flex items-center gap-1.5 border-b border-white/10 px-4 py-3">
              <span className="size-2.5 rounded-full bg-white/15" />
              <span className="size-2.5 rounded-full bg-white/15" />
              <span className="size-2.5 rounded-full bg-white/15" />
              <div className="ml-4 flex h-6 flex-1 items-center gap-2 rounded-md bg-white/[0.05] px-2 text-[11px] text-white/55">
                <Search className="size-3" /> {m.search}
              </div>
            </div>
            <div className="flex">
              <div className="flex w-12 flex-col items-center gap-4 border-r border-white/10 py-4 text-white/45">
                <LayoutGrid className="size-4" />
                <Receipt className="size-4 text-[#B4ABFF]" />
                <BarChart3 className="size-4" />
                <Settings className="size-4" />
              </div>
              <div className="flex-1 p-4 sm:p-5">
                <div className="flex items-end justify-between">
                  <div>
                    <p className="text-[11px] text-white/60">{m.expenses} · {m.thisMonth}</p>
                    <p className="tabular mt-1 text-[22px] font-semibold tracking-tight text-white">{formatMoney(locale, "€", 2184.5)}</p>
                  </div>
                  <svg viewBox="0 0 120 36" className="h-9 w-28" fill="none">
                    <path d="M0 30 L15 26 L30 28 L45 18 L60 21 L75 12 L90 15 L105 6 L120 9" stroke="#8C80FF" strokeWidth="2" strokeLinecap="round" />
                    <path d="M0 30 L15 26 L30 28 L45 18 L60 21 L75 12 L90 15 L105 6 L120 9 V36 H0Z" fill="url(#svg-hero-g)" opacity="0.35" />
                    <defs>
                      <linearGradient id="svg-hero-g" x1="0" x2="0" y1="0" y2="1">
                        <stop stopColor="#8C80FF" />
                        <stop offset="1" stopColor="#8C80FF" stopOpacity="0" />
                      </linearGradient>
                    </defs>
                  </svg>
                </div>
                <ul className="mt-4 space-y-1.5">
                  <li className="sv-reveal sv-flash flex items-center gap-3 rounded-lg px-2 py-2 ring-1 ring-inset ring-[#8C80FF]/30" style={delay(4.6)}>
                    <span className="grid size-7 place-items-center rounded-md bg-[#6558F5]/25 text-[#C9C2FF]"><Utensils className="size-3.5" /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[12.5px] font-medium text-white">{r.merchant}</span>
                      <span className="block text-[11px] text-white/55">{m.categories.meals}</span>
                    </span>
                    <span className="tabular text-[12.5px] font-medium text-white">{money(r.total)}</span>
                    <Check className="size-3.5 text-[#34D399]" />
                  </li>
                  {rows.map((row) => (
                    <li key={row.name} className="flex items-center gap-3 rounded-lg px-2 py-2">
                      <span className="grid size-7 place-items-center rounded-md bg-white/[0.06] text-white/60"><row.icon className="size-3.5" /></span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[12.5px] text-white/85">{row.name}</span>
                        <span className="block text-[11px] text-white/50">{row.cat}</span>
                      </span>
                      <span className="tabular text-[12.5px] text-white/80">{row.amount}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </div>

        {/* Phone photographing the receipt */}
        <div className="sv-rise absolute left-1/2 top-0 w-[214px] -translate-x-1/2 sm:bottom-0 sm:-left-2 sm:top-auto sm:translate-x-0" style={delay(0.3)}>
          <div className="rounded-[40px] bg-[#05070d] p-2.5 shadow-[0_40px_80px_-20px_rgba(0,0,0,0.8)] ring-1 ring-white/15">
            <div className="relative h-[420px] overflow-hidden rounded-[32px] bg-[radial-gradient(circle_at_50%_40%,#2a2f3d,#0b0e15_75%)]">
              <div className="absolute left-1/2 top-2 h-5 w-20 -translate-x-1/2 rounded-full bg-black" />
              {/* receipt */}
              <div className="absolute left-1/2 top-12 w-[150px] -translate-x-1/2 rotate-[-3deg] bg-[#fbfaf7] px-3 pb-5 pt-3 text-[#1f2937] shadow-xl [clip-path:polygon(0_0,100%_0,100%_calc(100%-6px),92%_100%,84%_calc(100%-6px),76%_100%,68%_calc(100%-6px),60%_100%,52%_calc(100%-6px),44%_100%,36%_calc(100%-6px),28%_100%,20%_calc(100%-6px),12%_100%,4%_calc(100%-6px),0_100%)]">
                <p className="text-center text-[9px] font-bold uppercase tracking-wider">{r.merchant}</p>
                <p className="mt-0.5 text-center text-[6.5px] text-[#6b7280]">{r.address}</p>
                <div className="my-2 border-t border-dashed border-[#d1d5db]" />
                {r.lines.map((l) => (
                  <div key={l.label} className="flex justify-between text-[7px] leading-[1.7]">
                    <span>{l.label}</span>
                    <span className="tabular">{l.amount.toFixed(2)}</span>
                  </div>
                ))}
                {r.service > 0 && (
                  <div className="flex justify-between text-[7px] leading-[1.7] text-[#6b7280]">
                    <span>{t.demo.receiptWords.service}</span>
                    <span className="tabular">{r.service.toFixed(2)}</span>
                  </div>
                )}
                <div className="my-1.5 border-t border-dashed border-[#d1d5db]" />
                <div className="flex justify-between text-[9px] font-bold">
                  <span>{t.demo.receiptWords.total}</span>
                  <span className="tabular">{money(r.total)}</span>
                </div>
                <p className="mt-2 text-center text-[6.5px] text-[#6b7280]">{formatDay(locale, r.date)} · 20:41</p>
              </div>
              {/* viewfinder corners (brand mark motif) */}
              <svg className="absolute left-1/2 top-9 h-[230px] w-[180px] -translate-x-1/2" viewBox="0 0 180 230" fill="none">
                <g stroke="#B4ABFF" strokeWidth="3" strokeLinecap="round">
                  <path d="M4 26V10a6 6 0 0 1 6-6h16M154 4h16a6 6 0 0 1 6 6v16M176 204v16a6 6 0 0 1-6 6h-16M26 226H10a6 6 0 0 1-6-6v-16" />
                </g>
              </svg>
              <div className="sv-scanline absolute left-[22%] right-[22%] h-0.5 rounded-full bg-[#8C80FF] shadow-[0_0_16px_4px_rgba(140,128,255,0.7)]" style={delay(0.7)} />
              <div className="sv-status absolute inset-x-0 top-[285px] flex justify-center" style={delay(0.5)}>
                <span className="rounded-full bg-black/60 px-3 py-1 text-[10.5px] font-medium text-white backdrop-blur">{m.scanning}</span>
              </div>
              <div className="absolute inset-x-0 bottom-5 flex items-center justify-center">
                <span className="grid size-14 place-items-center rounded-full ring-[3px] ring-white/80">
                  <span className="size-11 rounded-full bg-white" />
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Structured expense card */}
        <div className="sv-rise absolute bottom-6 left-1/2 w-[260px] -translate-x-1/2 sm:bottom-12 sm:left-auto sm:right-2 sm:translate-x-0" style={delay(2.6)}>
          <div className="rounded-2xl bg-white p-4 text-[#111827] shadow-[0_30px_80px_-20px_rgba(17,24,39,0.7)] ring-1 ring-black/5">
            <div className="flex items-center gap-3">
              <span className="grid size-9 place-items-center rounded-xl bg-[#EFEDFF] text-[#6558F5]"><Utensils className="size-4" /></span>
              <div className="min-w-0">
                <p className="truncate text-[13px] font-semibold">{r.merchant}</p>
                <p className="text-[11.5px] text-[#475569]">{m.kind}</p>
              </div>
            </div>
            <p className="tabular sv-reveal mt-3 text-[26px] font-semibold tracking-[-0.03em]" style={delay(2.9)}>{money(r.total)}</p>
            <dl className="mt-2 grid gap-1.5 text-[12px]">
              <div className="sv-reveal flex justify-between gap-3" style={delay(3.1)}>
                <dt className="text-[#475569]">{m.date}</dt>
                <dd className="tabular font-medium">{formatDay(locale, r.date)}</dd>
              </div>
              <div className="sv-reveal flex justify-between gap-3" style={delay(3.3)}>
                <dt className="text-[#475569]">{m.category}</dt>
                <dd className="truncate font-medium">{m.categoryValue}</dd>
              </div>
            </dl>
            <div className="mt-3 flex flex-wrap gap-1.5">
              <span className="sv-pop inline-flex items-center gap-1 rounded-full bg-[#E7F8F1] px-2 py-1 text-[11px] font-semibold text-[#047857]" style={delay(3.8)}>
                <Check className="size-3" strokeWidth={3} /> {m.validated}
              </span>
              <span className="sv-pop inline-flex items-center gap-1 rounded-full bg-[#EFEDFF] px-2 py-1 text-[11px] font-semibold text-[#4338CA]" style={delay(4.3)}>
                <Sparkles className="size-3" strokeWidth={2.5} /> {m.aiRead}
              </span>
            </div>
          </div>
        </div>
      </div>
      <figcaption className="absolute -bottom-12 left-0 right-0 flex justify-center sm:justify-end">
        <DemoBadge dark>{t.common.demoBadge}</DemoBadge>
      </figcaption>
    </figure>
  );
}
