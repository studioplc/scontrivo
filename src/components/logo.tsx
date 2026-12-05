import { useId } from "react";
import { cn } from "@/lib/utils";

/**
 * Impekko mark: a lowercase "i" whose stem is a perfectly aligned stack of three receipts, topped by the emerald dot.
 * `tone="brand"` = white stack on the violet gradient tile (app icon); `tone="plain"` = violet stack, no tile.
 * Keep in sync with scripts/brand-assets.mjs (icons, favicons, SVG lockups).
 */
export const MARK_SLABS = [12.6, 17.8, 23].map((y) => ({ x: 12.5, y, width: 7, height: 4, rx: 1.2 }));
export const MARK_DOT = { cx: 16, cy: 7.6, r: 3.2 };
export const LOGO_DOT = "#10B981";

export function LogoMark({ className, tone = "brand" }: { className?: string; tone?: "brand" | "plain" }) {
  const id = useId();
  const ink = tone === "brand" ? "#fff" : "var(--brand)";
  return (
    <svg viewBox="0 0 32 32" className={cn("size-8 shrink-0", className)} aria-hidden fill="none">
      {tone === "brand" && (
        <>
          <defs>
            <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#7A6CFF" />
              <stop offset="1" stopColor="#5544E8" />
            </linearGradient>
          </defs>
          <rect width="32" height="32" rx="9" fill={`url(#${id})`} />
        </>
      )}
      {MARK_SLABS.map((s) => <rect key={s.y} {...s} fill={ink} />)}
      <circle {...MARK_DOT} fill={LOGO_DOT} />
    </svg>
  );
}

/** "Impekko●": semibold name, then the drawn emerald dot (stays visible on dark backgrounds). */
export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-baseline text-[22px] leading-none tracking-[-0.03em]", className)} aria-label="Impekko">
      <span className="font-semibold">Impekko</span>
      <span aria-hidden className="ml-[0.08em] inline-block size-[0.26em] shrink-0 rounded-full" style={{ background: LOGO_DOT }} />
    </span>
  );
}

export function Logo({ className, collapsed }: { className?: string; collapsed?: boolean }) {
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <LogoMark className="size-9" />
      {!collapsed && <Wordmark />}
    </div>
  );
}
