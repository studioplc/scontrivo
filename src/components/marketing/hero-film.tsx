"use client";
import { useEffect, useRef, useState } from "react";
import { AtSign, Camera, Check, CloudUpload, FileText, Mail, Pause, Play, ShieldCheck, Sparkles, TriangleAlert, Utensils, Car, TrainFront, WifiOff } from "lucide-react";
import { LogoMark, Wordmark } from "@/components/logo";
import { cn } from "@/lib/utils";
import { brand } from "./brand";

/** Every string the film shows, already formatted for the visitor's locale (prepared by the server in hero.tsx). */
export type FilmData = {
  label: string;
  pause: string;
  play: string;
  demoBadge: string;
  tagline: string;
  steps: string[];
  detected: string;
  enhanced: string;
  sent: string;
  offline: string;
  scanning: string;
  score: string;
  checks: string[];
  auto: string;
  fwdFrom: string;
  fwdTo: string;
  fwdSubject: string;
  inbox: string;
  imported: string;
  drive: string;
  receipt: { merchant: string; address: string; lines: { label: string; amount: string }[]; totalLabel: string; total: string; when: string };
  card: { kind: string; total: string; dateLabel: string; date: string; categoryLabel: string; categoryValue: string; validated: string; aiRead: string };
  rows: { name: string; cat: string; amount: string }[];
  newRow: { name: string; cat: string; amount: string };
  mail: { from: string; subject: string; intro: string; items: { title: string; detail: string }[]; validated: string; toCheck: string; button: string };
  dash: { title: string; total: string; cats: { name: string; share: number }[] };
};

/** Design canvas: everything is laid out on 560×520 and scaled to the available width. */
const W = 560;
const H = 520;
const SCENES = 6;
const d = (s: number) => ({ "--d": `${s}s` }) as React.CSSProperties;

/**
 * Hero "film": a 30-second loop (6 scenes × 5 s) presenting Impekko. Pure CSS animations; a scene's animations
 * restart because it is remounted when it becomes active, and the next scene starts when the progress bar of the
 * current one ends — so pausing (button) freezes everything consistently. With reduced motion nothing moves:
 * each scene shows its final state and the steps below can be clicked.
 */
export function HeroFilm({ f }: { f: FilmData }) {
  const [active, setActive] = useState(0);
  const [keys, setKeys] = useState<number[]>(() => Array(SCENES).fill(0));
  const [paused, setPaused] = useState(false);
  const [scale, setScale] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setScale(Math.min(1.15, e.contentRect.width / W)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const go = (n: number) => {
    const next = ((n % SCENES) + SCENES) % SCENES;
    setKeys((k) => k.map((v, j) => (j === next ? v + 1 : v)));
    setActive(next);
  };

  const scenes = [ScenePhoto, SceneRead, SceneCheck, SceneForward, SceneSummary, SceneDashboard];

  return (
    <figure className="relative mx-auto w-full max-w-[600px]" aria-label={f.label}>
      <div ref={box} className="relative w-full overflow-hidden rounded-[30px] shadow-[0_50px_140px_-40px_rgba(101,88,245,0.65)]" style={{ aspectRatio: `${W} / ${H}` }}>
        <div
          data-paused={paused}
          className="hf-stage absolute left-0 top-0 origin-top-left overflow-hidden rounded-[30px] bg-[linear-gradient(160deg,#141b2e_0%,#0b1020_55%,#090d18_100%)] ring-1 ring-white/10"
          style={{ width: W, height: H, transform: `scale(${scale ?? 1})`, visibility: scale == null ? "hidden" : undefined }}
        >
          <div aria-hidden className="pointer-events-none absolute -right-24 -top-24 size-72 rounded-full bg-[radial-gradient(closest-side,rgba(140,128,255,0.35),transparent)] blur-2xl" />
          <div aria-hidden className="pointer-events-none absolute -bottom-28 -left-16 size-72 rounded-full bg-[radial-gradient(closest-side,rgba(52,211,153,0.16),transparent)] blur-2xl" />
          <div aria-hidden>
            {scenes.map((Scene, n) => (
              <div key={`${n}-${keys[n]}`} data-active={n === active} className="hf-scene absolute inset-0">
                <p className="absolute left-8 top-7 font-mono text-[12px] font-medium tracking-[0.18em] text-[#B4ABFF]">
                  {String(n + 1).padStart(2, "0")} <span className="text-white/30">/ 0{SCENES}</span>
                </p>
                <p className="hf-in absolute left-8 right-8 top-[50px] text-[27px] font-semibold leading-tight tracking-[-0.03em] text-white" style={d(0.15)}>{brand(f.steps[n])}</p>
                <Scene f={f} />
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="mt-4 flex items-center gap-3">
        <button
          type="button"
          onClick={() => setPaused((p) => !p)}
          aria-label={paused ? f.play : f.pause}
          className="grid size-8 shrink-0 place-items-center rounded-full bg-white/10 text-white/80 ring-1 ring-inset ring-white/15 transition hover:bg-white/15 hover:text-white"
        >
          {paused ? <Play className="size-3.5" /> : <Pause className="size-3.5" />}
        </button>
        <ol className="flex flex-1 gap-1.5" data-paused={paused}>
          {f.steps.map((s, n) => (
            <li key={n} className="flex-1">
              <button type="button" onClick={() => go(n)} aria-label={`${n + 1}. ${s}`} aria-current={n === active ? "step" : undefined} className="group block w-full py-2">
                <span className="block h-1 overflow-hidden rounded-full bg-white/15 transition group-hover:bg-white/25">
                  {n < active && <span className="block h-full w-full bg-white/60" />}
                  {n === active && <span key={keys[n]} className="hf-progress block h-full w-full origin-left bg-[#B4ABFF]" onAnimationEnd={() => go(n + 1)} />}
                </span>
              </button>
            </li>
          ))}
        </ol>
        <span className="hidden shrink-0 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-medium text-white/70 ring-1 ring-inset ring-white/15 sm:inline-flex">{f.demoBadge}</span>
      </div>
    </figure>
  );
}

type SceneProps = { f: FilmData };

function Chip({ icon: Icon, children, tone = "violet", className, style }: { icon: React.ElementType; children: React.ReactNode; tone?: "violet" | "green" | "amber" | "glass"; className?: string; style?: React.CSSProperties }) {
  const tones = {
    violet: "bg-[#EFEDFF] text-[#4338CA]",
    green: "bg-[#E7F8F1] text-[#047857]",
    amber: "bg-[#FFF4DB] text-[#8a5a00]",
    glass: "bg-white/10 text-white ring-1 ring-inset ring-white/15 backdrop-blur",
  };
  return (
    <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 text-[12.5px] font-semibold shadow-lg", tones[tone], className)} style={style}>
      <Icon className="size-3.5" strokeWidth={2.6} /> {children}
    </span>
  );
}

function Receipt({ f, className, children }: SceneProps & { className?: string; children?: React.ReactNode }) {
  const r = f.receipt;
  return (
    <div className={cn("relative bg-[#fbfaf7] px-4 pb-6 pt-4 text-[#1f2937] shadow-2xl [clip-path:polygon(0_0,100%_0,100%_calc(100%-7px),92%_100%,84%_calc(100%-7px),76%_100%,68%_calc(100%-7px),60%_100%,52%_calc(100%-7px),44%_100%,36%_calc(100%-7px),28%_100%,20%_calc(100%-7px),12%_100%,4%_calc(100%-7px),0_100%)]", className)}>
      <p data-part="merchant" className="text-center text-[11px] font-bold uppercase tracking-wider">{r.merchant}</p>
      <p className="mt-0.5 text-center text-[8px] text-[#6b7280]">{r.address}</p>
      <div className="my-2.5 border-t border-dashed border-[#d1d5db]" />
      {r.lines.map((l) => (
        <div key={l.label} className="flex justify-between text-[9px] leading-[1.8]">
          <span>{l.label}</span>
          <span className="tabular">{l.amount}</span>
        </div>
      ))}
      <div className="my-2 border-t border-dashed border-[#d1d5db]" />
      <div className="flex justify-between text-[11.5px] font-bold">
        <span>{r.totalLabel}</span>
        <span className="tabular">{r.total}</span>
      </div>
      <p className="mt-2.5 text-center text-[8px] text-[#6b7280]">{r.when}</p>
      {children}
    </div>
  );
}

/* 1 — Snap the receipt */
function ScenePhoto({ f }: SceneProps) {
  return (
    <>
      <div className="hf-rise absolute left-[64px] top-[112px] w-[196px]" style={d(0)}>
        <div className="rounded-[38px] bg-[#05070d] p-2 shadow-[0_40px_80px_-20px_rgba(0,0,0,0.85)] ring-1 ring-white/15">
          <div className="relative h-[352px] overflow-hidden rounded-[31px] bg-[radial-gradient(circle_at_50%_40%,#2a2f3d,#0b0e15_75%)]">
            <div className="absolute left-1/2 top-2 h-5 w-[72px] -translate-x-1/2 rounded-full bg-black" />
            <Receipt f={f} className="absolute left-1/2 top-11 w-[148px] -translate-x-1/2 rotate-[-3deg] scale-[0.92] px-3" />
            <svg className="hf-corners absolute left-1/2 top-8 h-[232px] w-[172px] -translate-x-1/2" viewBox="0 0 172 232" fill="none" style={d(0.4)}>
              <g stroke="#B4ABFF" strokeWidth="3" strokeLinecap="round">
                <path d="M4 26V10a6 6 0 0 1 6-6h16M146 4h16a6 6 0 0 1 6 6v16M168 206v16a6 6 0 0 1-6 6h-16M26 228H10a6 6 0 0 1-6-6v-16" />
              </g>
            </svg>
            <div className="hf-scan absolute left-[20%] right-[20%] h-0.5 rounded-full bg-[#8C80FF] shadow-[0_0_16px_4px_rgba(140,128,255,0.7)]" style={d(0.5)} />
            <div className="hf-status absolute inset-x-0 top-[272px] flex justify-center" style={d(0.4)}>
              <span className="rounded-full bg-black/60 px-3 py-1 text-[10.5px] font-medium text-white backdrop-blur">{f.scanning}</span>
            </div>
            <div className="hf-flash absolute inset-0 bg-white" style={d(2.5)} />
            <div className="absolute inset-x-0 bottom-4 flex items-center justify-center">
              <span className="grid size-[52px] place-items-center rounded-full ring-[3px] ring-white/80">
                <span className="hf-press size-10 rounded-full bg-white" style={d(2.35)} />
              </span>
            </div>
          </div>
        </div>
      </div>
      <div className="absolute left-[292px] top-[176px] flex flex-col items-start gap-3">
        <Chip icon={Check} tone="glass" className="hf-left" style={d(1.0)}>{f.detected}</Chip>
        <Chip icon={Sparkles} tone="glass" className="hf-left" style={d(1.6)}>{f.enhanced}</Chip>
        <Chip icon={Camera} tone="green" className="hf-pop" style={d(2.9)}>{f.sent}</Chip>
        <div className="hf-in mt-3 flex max-w-[230px] items-start gap-2.5 rounded-2xl bg-white/[0.06] p-3.5 text-[12.5px] leading-snug text-white/75 ring-1 ring-inset ring-white/10" style={d(3.5)}>
          <WifiOff className="mt-0.5 size-4 shrink-0 text-[#B4ABFF]" /> {f.offline}
        </div>
      </div>
    </>
  );
}

/* 2 — AI reads everything */
function SceneRead({ f }: SceneProps) {
  const c = f.card;
  return (
    <>
      <div className="hf-rise absolute left-[36px] top-[132px] w-[208px] rotate-[-4deg]" style={d(0)}>
        <Receipt f={f}>
          <span className="hf-hl absolute inset-x-2 top-3 h-[18px] rounded-md bg-[#8C80FF]/25 ring-1 ring-[#6558F5]" style={d(0.6)} />
          <span className="hf-hl absolute inset-x-2 bottom-[34px] h-[20px] rounded-md bg-[#8C80FF]/25 ring-1 ring-[#6558F5]" style={d(1.1)} />
          <span className="hf-hl absolute inset-x-8 bottom-[10px] h-[16px] rounded-md bg-[#8C80FF]/25 ring-1 ring-[#6558F5]" style={d(1.6)} />
        </Receipt>
      </div>
      <svg className="absolute left-[230px] top-[190px] h-[150px] w-[90px]" viewBox="0 0 90 150" fill="none">
        <path className="hf-draw" pathLength={1} d="M4 12 C 50 12, 40 60, 86 56" stroke="#8C80FF" strokeWidth="1.6" strokeDasharray="1" style={d(0.9)} />
        <path className="hf-draw" pathLength={1} d="M4 120 C 50 120, 40 90, 86 92" stroke="#8C80FF" strokeWidth="1.6" strokeDasharray="1" style={d(1.4)} />
      </svg>
      <div className="hf-rise absolute left-[304px] top-[150px] w-[224px] rounded-2xl bg-white p-4 text-[#111827] shadow-[0_30px_80px_-20px_rgba(0,0,0,0.7)]" style={d(0.5)}>
        <div className="flex items-center gap-3">
          <span className="grid size-9 place-items-center rounded-xl bg-[#EFEDFF] text-[#6558F5]"><Utensils className="size-4" /></span>
          <div className="min-w-0">
            <p className="hf-in truncate text-[13px] font-semibold" style={d(0.9)}>{f.receipt.merchant}</p>
            <p className="text-[11.5px] text-[#475569]">{c.kind}</p>
          </div>
        </div>
        <p className="hf-in tabular mt-3 text-[28px] font-semibold tracking-[-0.03em]" style={d(1.4)}>{c.total}</p>
        <dl className="mt-2 grid gap-1.5 text-[12px]">
          <div className="hf-in flex justify-between gap-3" style={d(1.9)}><dt className="text-[#475569]">{c.dateLabel}</dt><dd className="tabular font-medium">{c.date}</dd></div>
          <div className="hf-in flex justify-between gap-3" style={d(2.3)}><dt className="text-[#475569]">{c.categoryLabel}</dt><dd className="truncate font-medium">{c.categoryValue}</dd></div>
        </dl>
        <div className="mt-3 flex flex-wrap gap-1.5">
          <Chip icon={Sparkles} className="hf-pop px-2 py-1 text-[11px] shadow-none" style={d(2.9)}>{c.aiRead}</Chip>
        </div>
      </div>
    </>
  );
}

/* 3 — It checks every amount */
function SceneCheck({ f }: SceneProps) {
  const R = 62;
  const C = 2 * Math.PI * R;
  return (
    <>
      <div className="hf-rise absolute left-[48px] top-[150px] grid w-[200px] justify-items-center" style={d(0)}>
        <div className="relative size-[160px]">
          <svg viewBox="0 0 160 160" className="size-full -rotate-90">
            <circle cx="80" cy="80" r={R} stroke="rgba(255,255,255,0.08)" strokeWidth="12" fill="none" />
            <circle className="hf-ring" cx="80" cy="80" r={R} stroke="url(#hf-ring-g)" strokeWidth="12" strokeLinecap="round" fill="none" strokeDasharray={C} strokeDashoffset={C * 0.02} style={{ ...d(0.4), "--c": C } as React.CSSProperties} />
            <defs>
              <linearGradient id="hf-ring-g" x1="0" x2="1" y1="0" y2="1">
                <stop stopColor="#8C80FF" />
                <stop offset="1" stopColor="#34D399" />
              </linearGradient>
            </defs>
          </svg>
          <div className="absolute inset-0 grid place-content-center text-center">
            <p className="tabular text-[40px] font-semibold leading-none tracking-[-0.04em] text-white">98</p>
            <p className="mt-1 text-[11px] font-medium uppercase tracking-[0.14em] text-white/55">{f.score}</p>
          </div>
        </div>
        <Chip icon={ShieldCheck} tone="green" className="hf-pop mt-5" style={d(2.8)}>{f.auto}</Chip>
      </div>
      <ul className="absolute left-[282px] top-[156px] grid w-[248px] gap-2.5">
        {f.checks.map((c, i) => (
          <li key={c} className="hf-left flex items-center gap-3 rounded-2xl bg-white/[0.06] px-3.5 py-3 text-[13px] font-medium text-white/90 ring-1 ring-inset ring-white/10" style={d(0.4 + i * 0.5)}>
            <span className="hf-pop grid size-6 shrink-0 place-items-center rounded-full bg-[#34D399] text-[#052e1f]" style={d(0.7 + i * 0.5)}><Check className="size-3.5" strokeWidth={3.2} /></span>
            {c}
          </li>
        ))}
      </ul>
    </>
  );
}

/* 4 — Or forward invoices by e-mail */
function SceneForward({ f }: SceneProps) {
  return (
    <>
      <div className="hf-fly absolute left-[36px] top-[166px] w-[232px] rounded-2xl bg-white p-4 text-[#111827] shadow-[0_30px_80px_-20px_rgba(0,0,0,0.7)]" style={d(0.1)}>
        <div className="flex items-center gap-2.5 border-b border-[#e5e7eb] pb-3">
          <span className="grid size-8 place-items-center rounded-full bg-[#111827] text-white"><Mail className="size-3.5" /></span>
          <div className="min-w-0 text-[11.5px] leading-snug">
            <p className="truncate font-semibold">{f.fwdFrom}</p>
            <p className="truncate text-[#475569]"><AtSign className="mr-0.5 inline size-3" />{brand(f.fwdTo)}</p>
          </div>
        </div>
        <p className="mt-3 text-[13px] font-semibold">{f.fwdSubject}</p>
        <div className="mt-3 flex items-center gap-2 rounded-xl bg-[#F3F4F6] px-3 py-2 text-[11.5px] font-medium text-[#374151]">
          <FileText className="size-4 text-[#DC2626]" /> facture.pdf <span className="ml-auto text-[#6b7280]">84 Ko</span>
        </div>
      </div>
      <div className="hf-rise absolute left-[300px] top-[140px] w-[228px] rounded-2xl bg-[#0c1322] p-4 ring-1 ring-white/10" style={d(0.3)}>
        <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-white/50">{f.inbox}</p>
        <ul className="mt-3 space-y-1.5">
          <li className="hf-pop flex items-center gap-2.5 rounded-xl bg-[#6558F5]/20 px-2.5 py-2 ring-1 ring-inset ring-[#8C80FF]/40" style={d(1.7)}>
            <span className="grid size-7 place-items-center rounded-lg bg-[#6558F5]/30 text-[#C9C2FF]"><TrainFront className="size-3.5" /></span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[12.5px] font-semibold text-white">{f.newRow.name}</span>
              <span className="block text-[10.5px] font-semibold text-[#34D399]">{f.imported}</span>
            </span>
            <span className="tabular text-[12.5px] font-medium text-white">{f.newRow.amount}</span>
          </li>
          {f.rows.map((r, i) => (
            <li key={r.name} className="flex items-center gap-2.5 rounded-xl px-2.5 py-2">
              <span className="grid size-7 place-items-center rounded-lg bg-white/[0.06] text-white/60">{i === 0 ? <Car className="size-3.5" /> : <FileText className="size-3.5" />}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[12.5px] text-white/85">{r.name}</span>
                <span className="block text-[10.5px] text-white/50">{r.cat}</span>
              </span>
              <span className="tabular text-[12.5px] text-white/80">{r.amount}</span>
            </li>
          ))}
        </ul>
      </div>
      <Chip icon={CloudUpload} tone="glass" className="hf-pop absolute left-[300px] top-[392px]" style={d(2.7)}>{f.drive}</Chip>
    </>
  );
}

/* 5 — You only check the exception */
function SceneSummary({ f }: SceneProps) {
  const m = f.mail;
  return (
    <div className="hf-rise absolute left-[70px] top-[126px] w-[420px] rounded-3xl bg-white p-5 text-[#111827] shadow-[0_40px_100px_-30px_rgba(0,0,0,0.8)]" style={d(0)}>
      <div className="flex items-center gap-3 border-b border-[#e5e7eb] pb-3.5">
        <LogoMark className="size-9" />
        <div className="min-w-0">
          <p className="truncate text-[13px] font-semibold">{brand(m.from)}</p>
          <p className="truncate text-[12px] text-[#475569]">{m.subject}</p>
        </div>
      </div>
      <ul className="mt-2 divide-y divide-[#eef0f3]">
        {m.items.map((it, i) => (
          <li key={it.title} className="hf-in flex items-center justify-between gap-3 py-2.5" style={d(0.6 + i * 0.5)}>
            <div className="min-w-0">
              <p className="truncate text-[13.5px] font-semibold">{it.title}</p>
              <p className="truncate text-[11.5px] text-[#64748b]">{it.detail}</p>
            </div>
            <span className={cn("hf-pop inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold", i === 2 ? "bg-[#FFF4DB] text-[#8a5a00]" : "bg-[#E7F8F1] text-[#047857]")} style={d(0.9 + i * 0.5)}>
              {i === 2 ? <TriangleAlert className="size-3" /> : <Check className="size-3" strokeWidth={3} />}
              {i === 2 ? m.toCheck : m.validated}
            </span>
          </li>
        ))}
      </ul>
      <span className="hf-pop hf-pulse mt-3 inline-flex rounded-xl bg-[#6558F5] px-4 py-2.5 text-[13.5px] font-semibold text-white" style={d(2.4)}>{m.button}</span>
    </div>
  );
}

/* 6 — Everything is ready, then the brand */
function SceneDashboard({ f }: SceneProps) {
  const bars = [38, 52, 44, 66, 58, 72, 61, 80, 70, 88, 76, 94];
  const colors = ["#8C80FF", "#34D399", "#F5B94A", "#60A5FA"];
  return (
    <>
      <div className="hf-rise absolute left-[40px] top-[124px] w-[480px] rounded-3xl bg-[#0c1322] p-5 ring-1 ring-white/10" style={d(0)}>
        <div className="flex items-end justify-between">
          <div>
            <p className="text-[11.5px] text-white/55">{f.dash.title}</p>
            <p className="hf-in tabular mt-1 text-[30px] font-semibold tracking-[-0.03em] text-white" style={d(0.3)}>{f.dash.total}</p>
          </div>
          <div className="flex gap-1.5">
            {["CSV", "PDF", "XLSX"].map((x, i) => (
              <span key={x} className="hf-pop rounded-md bg-white/[0.07] px-2 py-1 text-[10.5px] font-semibold text-white/75 ring-1 ring-inset ring-white/10" style={d(1.2 + i * 0.15)}>{x}</span>
            ))}
          </div>
        </div>
        <div className="mt-5 flex h-[120px] items-end gap-2">
          {bars.map((b, i) => (
            <span key={i} className="hf-bar flex-1 rounded-t-md bg-gradient-to-t from-[#6558F5] to-[#B4ABFF]" style={{ height: `${b}%`, ...d(0.3 + i * 0.06), opacity: i === bars.length - 1 ? 1 : 0.55 + i * 0.03 }} />
          ))}
        </div>
        <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1.5">
          {f.dash.cats.map((c, i) => (
            <span key={c.name} className="hf-in inline-flex items-center gap-1.5 text-[11.5px] text-white/70" style={d(1.1 + i * 0.12)}>
              <span className="size-2 rounded-full" style={{ background: colors[i % colors.length] }} /> {c.name} <span className="tabular text-white/45">{c.share} %</span>
            </span>
          ))}
        </div>
      </div>
      <div className="hf-veil absolute inset-0 grid place-content-center justify-items-center bg-[#090d18]/70 backdrop-blur-md" style={d(2.5)}>
        <div className="hf-pop flex items-center gap-3 text-white" style={d(2.8)}>
          <LogoMark className="size-14" />
          <Wordmark className="text-[56px]" />
        </div>
        <p className="hf-in mt-4 text-[20px] font-medium tracking-[-0.02em] text-white/80" style={d(3.2)}>{brand(f.tagline)}</p>
      </div>
    </>
  );
}
