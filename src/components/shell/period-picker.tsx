"use client";
import { useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CalendarDays, Check, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dropdown, DropdownContent, DropdownItem, DropdownLabel, DropdownSeparator, DropdownTrigger } from "@/components/ui/dropdown";
import { PERIODS, customRangeLabel, periodRange } from "./period";

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const day = (s: string | null) => (s && ISO.test(s) ? new Date(`${s}T00:00:00Z`) : null);
const ymd = (d: Date) => d.toISOString().slice(0, 10);

/** Top-bar period selector: presets, or a custom start / end date (?from=&to=, both inclusive). */
export function PeriodPicker({ defaultPeriod }: { defaultPeriod: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const urlFrom = params.get("from"), urlTo = params.get("to");
  const custom = !!(day(urlFrom) || day(urlTo));
  const period = params.get("period") ?? defaultPeriod;
  const label = custom ? customRangeLabel(day(urlFrom), day(urlTo)) : PERIODS.find((p) => p.id === period)?.label ?? "Ce mois-ci";

  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const onOpenChange = (o: boolean) => {
    if (o) {
      // prefill with the custom range, or with the dates of the preset currently shown
      const r = periodRange(period);
      setFrom(custom ? urlFrom ?? "" : period === "all" ? "" : ymd(r.from));
      setTo(custom ? urlTo ?? "" : ymd(new Date(r.to.getTime() - 86_400_000)));
    }
    setOpen(o);
  };

  const go = (patch: Record<string, string | null>) => {
    const sp = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(patch)) if (v) sp.set(k, v); else sp.delete(k);
    sp.delete("page");
    router.push(`${pathname}?${sp.toString()}`);
  };
  const invalid = !!(from && to && from > to);
  const apply = (e: React.FormEvent) => {
    e.preventDefault();
    if (invalid || (!from && !to)) return;
    go({ from: from || null, to: to || null, period: null });
    setOpen(false);
  };

  return (
    <Dropdown open={open} onOpenChange={onOpenChange}>
      <DropdownTrigger asChild>
        <Button variant="secondary" size="sm" className="hidden md:inline-flex"><CalendarDays /><span className="max-w-56 truncate">{label}</span><ChevronDown className="text-muted" /></Button>
      </DropdownTrigger>
      <DropdownContent className="w-72">
        {PERIODS.map((p) => (
          <DropdownItem key={p.id} onSelect={() => go({ period: p.id, from: null, to: null })}>{!custom && p.id === period ? <Check /> : <span className="size-4" />}{p.label}</DropdownItem>
        ))}
        <DropdownSeparator />
        <DropdownLabel className="flex items-center gap-1.5">{custom && <Check className="size-3.5" />}Dates personnalisées</DropdownLabel>
        {/* keys typed in the date fields must not reach the menu's type-ahead / arrow navigation */}
        <form onSubmit={apply} onKeyDown={(e) => e.key !== "Escape" && e.stopPropagation()} className="space-y-2 px-2.5 pb-2">
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1 text-xs text-muted">Du<Input type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} className="h-8 text-[13px]" aria-label="Date de début" /></label>
            <label className="space-y-1 text-xs text-muted">Au<Input type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} className="h-8 text-[13px]" aria-label="Date de fin" /></label>
          </div>
          {invalid && <p className="text-xs text-danger">La date de fin doit suivre la date de début.</p>}
          <Button type="submit" size="sm" className="w-full" disabled={invalid || (!from && !to)}>Appliquer</Button>
        </form>
      </DropdownContent>
    </Dropdown>
  );
}
