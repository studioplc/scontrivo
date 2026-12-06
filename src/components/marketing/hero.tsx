import { ArrowRight } from "lucide-react";
import { PLANS } from "@/lib/plans";
import { demoFor } from "@/marketing/demo-data";
import { fmt, formatAmount, formatDay, formatMoney, type Locale } from "@/marketing/locale";
import type { MarketingDictionary } from "@/marketing/types";
import { cn } from "@/lib/utils";
import { btn, Container, Eyebrow, Glow } from "./ui";
import { HeroFilm, type FilmData } from "./hero-film";
import "./marketing.css";
import { brand } from "./brand";

const delay = (s: number) => ({ "--sv-delay": `${s}s` }) as React.CSSProperties;

export function Hero({ t, locale, signupHref = "/signup" }: { t: MarketingDictionary; locale: Locale; signupHref?: string }) {
  const h = t.hero;
  return (
    <section aria-labelledby="hero-title" className="relative isolate overflow-clip bg-ink pb-20 pt-28 sm:pb-28 sm:pt-36">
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
            <span className="bg-gradient-to-r from-[#B4ABFF] via-[#8C80FF] to-[#6EE7B7] bg-clip-text text-transparent">{brand(h.titleB)}</span>
          </h1>
          <p className="sv-reveal mt-6 max-w-lg text-pretty text-[18px] leading-relaxed text-white/75" style={delay(0.12)}>
            {brand(h.subtitle)}
          </p>
          <div className="sv-reveal mt-8 flex flex-col gap-3 sm:flex-row" style={delay(0.18)}>
            <a href={signupHref} className={cn(btn.primary, "min-h-12 px-6 text-base")}>
              {h.ctaPrimary}
              <ArrowRight className="size-4" aria-hidden />
            </a>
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
  const fl = t.hero.film;
  const set = demoFor(locale);
  const r = set.examples[0];
  const eur = (n: number) => formatMoney(locale, set.base.symbol, n);
  const cat = (k: string) => m.categories[k as keyof typeof m.categories];
  const [a1, a2, a3] = set.hero.amounts;
  const f: FilmData = {
    label: t.hero.visualLabel,
    pause: fl.pause,
    play: fl.play,
    demoBadge: t.common.demoBadge,
    tagline: t.hero.titleB,
    steps: fl.steps,
    detected: fl.detected,
    enhanced: fl.enhanced,
    sent: fl.sent,
    offline: fl.offline,
    scanning: m.scanning,
    score: fl.score,
    checks: fl.checks,
    auto: fl.auto,
    fwdFrom: fl.fwdFrom,
    fwdTo: fl.fwdTo,
    fwdSubject: fl.fwdSubject,
    inbox: fl.inbox,
    imported: fl.imported,
    drive: fl.drive,
    receipt: {
      merchant: r.merchant,
      address: r.address,
      lines: r.lines.map((l) => ({ label: l.label, amount: formatAmount(locale, l.amount) })),
      totalLabel: t.demo.receiptWords.total,
      total: formatMoney(locale, r.symbol, r.total),
      when: `${formatDay(locale, r.date)} · 12:41`,
    },
    card: { kind: m.kind, total: formatMoney(locale, r.symbol, r.total), dateLabel: m.date, date: formatDay(locale, r.date), categoryLabel: m.category, categoryValue: m.categoryValue, validated: m.validated, aiRead: m.aiRead },
    rows: [
      { name: set.hero.rows[0][0], cat: cat(set.hero.rows[0][1]), amount: eur(a1) },
      { name: set.hero.rows[1][0], cat: cat(set.hero.rows[1][1]), amount: eur(a2) },
    ],
    newRow: { name: set.hero.newRow, cat: m.categories.transport, amount: eur(a3) },
    mail: t.inbound.mail,
    dash: {
      title: `${m.expenses} · ${m.thisMonth}`,
      total: eur(set.hero.dashTotal),
      cats: [
        { name: m.categories.transport, share: 34 },
        { name: m.categories.meals, share: 27 },
        { name: m.categories.software, share: 24 },
        { name: m.categories.office, share: 15 },
      ],
    },
  };
  return <HeroFilm f={f} />;
}
