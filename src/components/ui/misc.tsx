import { cn } from "@/lib/utils";
import { formatMoney, type MoneyLike } from "@/lib/money";
import type { LucideIcon } from "lucide-react";

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("skeleton h-4", className)} />;
}

export function PageHeader({ title, description, actions, className }: { title: string; description?: React.ReactNode; actions?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between", className)}>
      <div>
        <h1 className="text-[22px] font-semibold tracking-tight sm:text-2xl">{title}</h1>
        {description && <p className="mt-1 text-sm text-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function EmptyState({ icon: Icon, title, description, action, className }: { icon: LucideIcon; title: string; description?: string; action?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col items-center justify-center px-6 py-14 text-center", className)}>
      <div className="relative mb-4">
        <div className="absolute inset-0 -z-10 scale-150 rounded-full bg-brand-soft blur-2xl" />
        <div className="grid size-14 place-items-center rounded-2xl border border-border bg-surface shadow-card">
          <Icon className="size-6 text-brand" strokeWidth={1.75} />
        </div>
      </div>
      <h3 className="text-[15px] font-semibold">{title}</h3>
      {description && <p className="mt-1 max-w-sm text-sm text-muted">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

/** Amount with tabular figures. Shows original + converted when currencies differ. */
export function Money({ value, currency, className, compact, base, baseCurrency, align = "right" }: { value: MoneyLike; currency: string; className?: string; compact?: boolean; base?: MoneyLike; baseCurrency?: string; align?: "left" | "right" }) {
  const showBase = base != null && baseCurrency && baseCurrency !== currency;
  return (
    <span className={cn("inline-flex flex-col tabular", align === "right" ? "items-end" : "items-start", className)}>
      <span className="font-medium">{formatMoney(value, currency, undefined, { compact })}</span>
      {showBase && <span className="text-xs text-muted">≈ {formatMoney(base, baseCurrency!, undefined, { compact })}</span>}
    </span>
  );
}

export function Kbd({ children }: { children: React.ReactNode }) {
  return <kbd className="rounded border border-border bg-surface-2 px-1.5 py-0.5 font-mono text-[10.5px] text-muted">{children}</kbd>;
}
