import { useId } from "react";
import { cn } from "@/lib/utils";


/**
 * Impekko mark: a white receipt (slanted top, torn scalloped bottom) with a check mark, on the violet gradient tile.
 * `tone="brand"` = app icon (tile); `tone="plain"` = violet receipt, no tile.
 * Keep in sync with scripts/brand-assets.mjs (icons, favicons, SVG lockups) and src/app/opengraph-image.tsx.
 */
export const MARK_RECEIPT = "M10.6 8.2L20.9 6.8L22.5 23.2C22.35 26.60 19.35 26.75 19.2 23.35C19.05 26.75 16.05 26.90 15.9 23.5C15.75 26.90 12.75 27.05 12.6 23.65C12.45 27.05 9.45 27.20 9.3 23.8Z";
export const MARK_CHECK = "M12.7 15.6L15.3 18.2L19.7 12.9";
export const MARK_GRADIENT = ["#8B7DF2", "#5343D6"] as const;
export const MARK_INK = "#362A86";
export const LOGO_DOT = "#10B981";

export function LogoMark({ className, tone = "brand" }: { className?: string; tone?: "brand" | "plain" }) {
  const id = useId();
  const paper = tone === "brand" ? "#fff" : "var(--brand)";
  const ink = tone === "brand" ? MARK_INK : "#fff";
  return (
    <svg viewBox="0 0 32 32" className={cn("size-8 shrink-0", className)} aria-hidden fill="none">
      {tone === "brand" && (
        <>
          <defs>
            <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor={MARK_GRADIENT[0]} />
              <stop offset="1" stopColor={MARK_GRADIENT[1]} />
            </linearGradient>
          </defs>
          <rect width="32" height="32" rx="9" fill={`url(#${id})`} />
        </>
      )}
      <path d={MARK_RECEIPT} fill={paper} stroke={paper} strokeWidth={1.4} strokeLinejoin="round" />
      <path d={MARK_CHECK} stroke={ink} strokeWidth={2.7} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** "impekko●" (lowercase, Fredoka semibold — geometric and rounded; font loaded in src/app/layout.tsx as --font-wordmark), then the drawn emerald dot (stays visible on dark backgrounds). */
export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn("font-[family-name:var(--font-wordmark)] inline-flex items-baseline text-[23px] leading-none tracking-[-0.01em]", className)} aria-label="Impekko">
      <span className="font-semibold">impekko</span>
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
