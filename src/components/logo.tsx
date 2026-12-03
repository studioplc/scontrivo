import { BRAND } from "@/lib/brand";
import { cn } from "@/lib/utils";

/**
 * Scontrivo mark: four viewfinder corners around a check mark.
 * `tone="brand"` = white mark on an Electric tile (app icon); `tone="plain"` = Electric strokes, no tile.
 */
export function LogoMark({ className, tone = "brand" }: { className?: string; tone?: "brand" | "plain" }) {
  const stroke = tone === "brand" ? "#fff" : "currentColor";
  return (
    <svg viewBox="0 0 32 32" className={cn("size-8 shrink-0", className)} aria-hidden fill="none">
      {tone === "brand" && <rect width="32" height="32" rx="9" fill="var(--brand)" />}
      <g stroke={stroke} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
        <path d="M8 12.5V10a2 2 0 0 1 2-2h2.5M19.5 8H22a2 2 0 0 1 2 2v2.5M24 19.5V22a2 2 0 0 1-2 2h-2.5M12.5 24H10a2 2 0 0 1-2-2v-2.5" />
        <path d="m11.8 16.2 2.9 2.9 5.6-6" />
      </g>
    </svg>
  );
}

/** Lowercase wordmark with the violet dot: "scontrivo." */
export function Wordmark({ className }: { className?: string }) {
  const name = BRAND.name.toLowerCase();
  return (
    <span className={cn("text-[17px] font-semibold tracking-[-0.03em]", className)}>
      {name}
      <span className="text-[var(--brand)]">.</span>
    </span>
  );
}

export function Logo({ className, collapsed }: { className?: string; collapsed?: boolean }) {
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <LogoMark />
      {!collapsed && <Wordmark />}
    </div>
  );
}
