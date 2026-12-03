"use client";
import { useTransition } from "react";
import { toast } from "sonner";
import type { ActionResult } from "@/server/api";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

/** Runs a server action with toast feedback. */
export function useActionRunner() {
  const [pending, start] = useTransition();
  const run = <T,>(fn: () => Promise<ActionResult<T>>, opts?: { onSuccess?: (data: T | undefined) => void; silent?: boolean }) =>
    start(async () => {
      const r = await fn();
      if (!r.ok) toast.error(r.error);
      else {
        if (!opts?.silent && r.message) toast.success(r.message);
        opts?.onSuccess?.(r.data);
      }
    });
  return { pending, run };
}

export function Section({ title, description, children, footer, className, danger }: { title: string; description?: React.ReactNode; children: React.ReactNode; footer?: React.ReactNode; className?: string; danger?: boolean }) {
  return (
    <Card className={cn("overflow-hidden", danger && "border-danger/30", className)}>
      <div className="border-b border-border px-5 py-4 sm:px-6">
        <h2 className="text-[15px] font-semibold tracking-tight">{title}</h2>
        {description && <p className="mt-0.5 text-sm text-muted">{description}</p>}
      </div>
      <div className="px-5 py-5 sm:px-6">{children}</div>
      {footer && <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border bg-surface-2/50 px-5 py-3 sm:px-6">{footer}</div>}
    </Card>
  );
}

export function ToggleRow({ label, description, children }: { label: string; description?: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-6 py-3 first:pt-0 last:pb-0">
      <div>
        <div className="text-sm font-medium">{label}</div>
        {description && <div className="text-xs text-muted">{description}</div>}
      </div>
      {children}
    </div>
  );
}

export function Stat({ label, value, hint }: { label: string; value: React.ReactNode; hint?: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-border bg-surface p-4">
      <div className="text-xs text-muted">{label}</div>
      <div className="tabular mt-1 text-xl font-semibold tracking-tight">{value}</div>
      {hint && <div className="mt-0.5 text-xs text-subtle">{hint}</div>}
    </div>
  );
}
