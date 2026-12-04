import { useId } from "react";
import { cn } from "@/lib/utils";

/**
 * DolceBazar mark: a "D" whose left edge is a torn receipt edge, with the emerald "dolce" dot at its centre.
 * `tone="brand"` = white D on the violet gradient tile (app icon); `tone="plain"` = violet D, no tile.
 * Keep in sync with scripts/brand-assets.mjs (icons, favicons, SVG lockups).
 */
const MARK_D = "M10.4 7H15.6a9 9 0 0 1 0 18H10.4l-1.7-2.25 1.7-2.25-1.7-2.25 1.7-2.25-1.7-2.25 1.7-2.25-1.7-2.25 1.7-2.25z";
export const LOGO_DOT = "#10B981";

export function LogoMark({ className, tone = "brand" }: { className?: string; tone?: "brand" | "plain" }) {
  const id = useId();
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
      <g transform="translate(-0.4 0)">
        <path d={MARK_D} fill={tone === "brand" ? "#fff" : "var(--brand)"} />
        <circle cx="15.6" cy="16" r="3.4" fill={LOGO_DOT} />
      </g>
    </svg>
  );
}

/** "DolceBazar●": "Dolce" medium, "Bazar" bold, then the drawn emerald dot (stays visible on dark backgrounds). */
export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-baseline text-[22px] leading-none tracking-[-0.03em]", className)} aria-label="DolceBazar">
      <span className="font-medium">Dolce</span>
      <span className="font-bold">Bazar</span>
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
