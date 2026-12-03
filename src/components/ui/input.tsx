import { Children, cloneElement, forwardRef, isValidElement, useId } from "react";
import { cn } from "@/lib/utils";

const base = "w-full rounded-lg border border-border bg-surface px-3 text-sm text-fg placeholder:text-subtle shadow-[inset_0_1px_0_rgb(0_0_0/0.02)] transition focus:border-brand focus:outline-none focus:ring-4 focus:ring-[var(--ring)] disabled:opacity-60";

export const Input = forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(({ className, ...p }, ref) => (
  <input ref={ref} className={cn(base, "h-9", className)} {...p} />
));
Input.displayName = "Input";

export const Textarea = forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(({ className, ...p }, ref) => (
  <textarea ref={ref} className={cn(base, "min-h-20 py-2", className)} {...p} />
));
Textarea.displayName = "Textarea";

export const NativeSelect = forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(({ className, ...p }, ref) => (
  <select ref={ref} className={cn(base, "h-9 appearance-none bg-[length:16px] bg-[right_8px_center] bg-no-repeat pr-8", "bg-[url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%2364748b' stroke-width='2'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")]", className)} {...p} />
));
NativeSelect.displayName = "NativeSelect";

export function Label({ className, ...p }: React.LabelHTMLAttributes<HTMLLabelElement>) {
  return <label className={cn("mb-1.5 block text-[13px] font-medium text-fg", className)} {...p} />;
}

/** Label + control + hint/error. The first child element is wired to the label (htmlFor/id) and the hint (aria-describedby). */
export function Field({ label, hint, error, children, className }: { label: React.ReactNode; hint?: string; error?: string; children: React.ReactNode; className?: string }) {
  const auto = useId();
  const items = Children.toArray(children);
  const first = items[0];
  let controlId: string | undefined;
  if (isValidElement<{ id?: string; "aria-describedby"?: string; "aria-invalid"?: boolean }>(first)) {
    controlId = first.props.id ?? auto;
    items[0] = cloneElement(first, { id: controlId, "aria-describedby": hint || error ? `${controlId}-msg` : undefined, "aria-invalid": error ? true : undefined });
  }
  return (
    <div className={className}>
      <Label htmlFor={controlId}>{label}</Label>
      {items}
      {error ? <p id={controlId && `${controlId}-msg`} className="mt-1 text-xs text-danger" role="alert">{error}</p> : hint ? <p id={controlId && `${controlId}-msg`} className="mt-1 text-xs text-muted">{hint}</p> : null}
    </div>
  );
}
