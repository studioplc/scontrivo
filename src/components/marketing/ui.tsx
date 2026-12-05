import { cn } from "@/lib/utils";
import { brand } from "./brand";

/** Shared marketing styles. Electric (#6558F5) + white text = 4.9:1; Lavender on Midnight = 5.4:1. */
export const focusDark = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white";
export const focusLight = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand)]";

const btnBase =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-5 text-[15px] font-medium tracking-[-0.01em] transition-[background-color,box-shadow,transform] duration-200 motion-safe:active:scale-[0.98]";

export const btn = {
  /** Electric CTA, for any background (fixed colours so it never flips with the theme). */
  primary: cn(btnBase, "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#8C80FF] bg-[#6558F5] text-white shadow-[0_10px_30px_-10px_rgba(101,88,245,0.9)] hover:bg-[#5548e8]"),
  ghostDark: cn(btnBase, "bg-white/[0.07] text-white ring-1 ring-inset ring-white/15 hover:bg-white/[0.12]", focusDark),
  ghostLight: cn(btnBase, "bg-surface text-fg ring-1 ring-inset ring-border-strong hover:bg-surface-2", focusLight),
};

export function Eyebrow({ children, dark, className }: { children: React.ReactNode; dark?: boolean; className?: string }) {
  return (
    <p className={cn("text-[13px] font-semibold uppercase tracking-[0.14em]", dark ? "text-[#B4ABFF]" : "text-brand", className)}>
      {children}
    </p>
  );
}

export function SectionHeading({
  eyebrow,
  title,
  body,
  dark,
  align = "center",
  id,
}: {
  eyebrow?: string;
  title: string;
  body?: string;
  dark?: boolean;
  align?: "center" | "left";
  id?: string;
}) {
  return (
    <div className={cn("max-w-3xl", align === "center" && "mx-auto text-center")}>
      {eyebrow && <Eyebrow dark={dark}>{eyebrow}</Eyebrow>}
      <h2
        id={id}
        className={cn(
          "mt-3 text-balance text-[clamp(1.875rem,1.2rem+2.6vw,3.25rem)] font-semibold leading-[1.05] tracking-[-0.035em]",
          dark ? "text-white" : "text-fg",
        )}
      >
        {brand(title)}
      </h2>
      {body && <p className={cn("mt-4 text-pretty text-[17px] leading-relaxed", dark ? "text-white/75" : "text-muted")}>{brand(body)}</p>}
    </div>
  );
}

export function Container({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn("mx-auto w-full max-w-[1200px] px-4 sm:px-6 lg:px-8", className)}>{children}</div>;
}

/** Small pill used to flag fictional data. */
export function DemoBadge({ children, dark, className }: { children: React.ReactNode; dark?: boolean; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium",
        dark ? "bg-white/10 text-white/80 ring-1 ring-inset ring-white/15" : "bg-warning-soft text-[#8a5a00] ring-1 ring-inset ring-warning/30 dark:text-warning",
        className,
      )}
    >
      <span aria-hidden className="size-1.5 rounded-full bg-warning" />
      {children}
    </span>
  );
}

/** Dark page header band used by every public page (keeps the header text white everywhere). */
export function PageHero({ eyebrow, title, body, children }: { eyebrow: string; title: string; body?: string; children?: React.ReactNode }) {
  return (
    <section className="relative isolate overflow-hidden bg-ink pb-16 pt-32 sm:pb-20 sm:pt-40">
      <Glow />
      <Container>
        <div className="max-w-3xl">
          <Eyebrow dark>{eyebrow}</Eyebrow>
          <h1 className="mt-4 text-balance text-[clamp(2.25rem,1.4rem+3.6vw,4rem)] font-semibold leading-[1.02] tracking-[-0.04em] text-white">{title}</h1>
          {body && <p className="mt-5 max-w-2xl text-pretty text-lg leading-relaxed text-white/75">{body}</p>}
          {children}
        </div>
      </Container>
    </section>
  );
}

/** Decorative Lavender/Electric glow for Midnight backgrounds. */
export function Glow({ className }: { className?: string }) {
  return (
    <div aria-hidden className={cn("pointer-events-none absolute inset-0 -z-10", className)}>
      <div className="absolute -top-40 left-1/2 h-[520px] w-[900px] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,rgba(101,88,245,0.55),transparent)] blur-2xl" />
      <div className="absolute -right-40 top-20 h-[420px] w-[520px] rounded-full bg-[radial-gradient(closest-side,rgba(140,128,255,0.35),transparent)] blur-2xl" />
      <div className="absolute inset-0 bg-[linear-gradient(to_right,rgba(255,255,255,0.04)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.04)_1px,transparent_1px)] bg-[size:56px_56px] [mask-image:radial-gradient(ellipse_at_top,black_20%,transparent_70%)]" />
    </div>
  );
}
