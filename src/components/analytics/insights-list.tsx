import Link from "next/link";
import { AlertTriangle, ArrowRight, Copy, FileWarning, Lightbulb, Repeat, TrendingUp, Zap } from "lucide-react";
import type { Insight } from "@/server/analytics/insights";
import { cn } from "@/lib/utils";

const ICON = { unusual_expense: Zap, category_increase: TrendingUp, unused_subscription: Repeat, recurring_supplier: Repeat, duplicate: Copy, missing_receipt: FileWarning, trend: TrendingUp } as const;

/** "AI Insights" list — deterministic heuristics, always labelled as suggestions to verify. */
export function InsightsList({ insights, className }: { insights: Insight[]; className?: string }) {
  if (!insights.length)
    return (
      <div className={cn("flex items-center gap-3 rounded-xl bg-surface-2 px-4 py-6 text-sm text-muted", className)}>
        <Lightbulb className="size-4 text-brand" /> Rien d’inhabituel détecté. Les suggestions apparaîtront à mesure que votre historique s’étoffe.
      </div>
    );
  return (
    <ul className={cn("space-y-1.5", className)}>
      {insights.map((i) => {
        const Icon = i.severity === "warning" && i.kind !== "duplicate" ? AlertTriangle : ICON[i.kind];
        const body = (
          <span className="flex gap-3">
            <span className={cn("mt-0.5 grid size-7 shrink-0 place-items-center rounded-lg", i.severity === "warning" ? "bg-warning-soft text-warning" : "bg-brand-soft text-brand")}>
              <Icon className="size-3.5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium">{i.title}</span>
              <span className="block text-xs text-muted">{i.detail}</span>
              <span className="mt-0.5 block text-[10.5px] uppercase tracking-wide text-subtle">{i.disclaimer}</span>
            </span>
            {i.href && <ArrowRight className="mt-1 size-4 shrink-0 text-subtle transition group-hover:translate-x-0.5 group-hover:text-fg" />}
          </span>
        );
        return <li key={i.id}>{i.href ? <Link href={i.href} className="group -mx-2 block rounded-xl px-2 py-2 hover:bg-surface-2">{body}</Link> : <div className="py-2">{body}</div>}</li>;
      })}
    </ul>
  );
}
