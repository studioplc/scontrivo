import { cn } from "@/lib/utils";
import { usageLevel } from "@/server/billing/rules";

/** Quota bar: neutral < 80 %, warning ≥ 80 %, danger at 100 %. `limit` 0 = not included. */
export function UsageMeter({ label, used, limit, unit, hint, format, compact }: { label: string; used: number; limit: number; unit?: string; hint?: React.ReactNode; format?: (n: number) => string; compact?: boolean }) {
  const level = usageLevel(used, limit);
  const pct = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  const f = format ?? ((n: number) => n.toLocaleString("fr-FR"));
  return (
    <div className={cn(!compact && "rounded-xl border border-border bg-surface p-4", level === "exhausted" && !compact && "border-danger/40", level === "warning" && !compact && "border-warning/40")}>
      <div className="flex items-baseline justify-between gap-2">
        <span className={cn("text-xs", compact ? "text-muted" : "text-muted")}>{label}</span>
        {limit > 0 ? (
          <span className="tabular text-xs text-muted" aria-hidden>{pct} %</span>
        ) : (
          <span className="text-xs text-subtle">Non inclus</span>
        )}
      </div>
      {limit > 0 && (
        <>
          {!compact && (
            <div className="tabular mt-1 text-xl font-semibold tracking-tight">
              {f(used)} <span className="text-sm font-normal text-muted">/ {f(limit)}{unit ? ` ${unit}` : ""}</span>
            </div>
          )}
          <div
            className={cn("mt-2 h-1.5 overflow-hidden rounded-full bg-surface-2", compact && "mt-1")}
            role="progressbar"
            aria-label={label}
            aria-valuemin={0}
            aria-valuemax={limit}
            aria-valuenow={Math.min(used, limit)}
            aria-valuetext={`${f(used)} sur ${f(limit)}${unit ? ` ${unit}` : ""}`}
          >
            <div className={cn("h-full rounded-full transition-all", level === "exhausted" ? "bg-danger" : level === "warning" ? "bg-warning" : "bg-brand")} style={{ width: `${Math.max(pct, used > 0 ? 3 : 0)}%` }} />
          </div>
          {compact && <div className="tabular mt-1 text-[11px] text-subtle">{f(used)} / {f(limit)}{unit ? ` ${unit}` : ""}</div>}
        </>
      )}
      {hint && <div className={cn("mt-1.5 text-xs", level === "exhausted" ? "text-danger" : level === "warning" ? "text-warning" : "text-subtle")}>{hint}</div>}
    </div>
  );
}
