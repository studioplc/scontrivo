"use client";
import { useMemo, useState } from "react";
import { Search, ImageOff } from "lucide-react";
import { Input } from "@/components/ui/input";
import { formatMoney, dec, Decimal } from "@/lib/money";
import { cn, formatDate } from "@/lib/utils";

export type PickableExpense = {
  id: string;
  date: string;
  merchant: string | null;
  description: string | null;
  category: string | null;
  categoryColor: string | null;
  project: string | null;
  projectId: string | null;
  currency: string;
  total: string;
  baseAmount: string;
  reimbursable: boolean;
  docId: string | null;
  hasThumb: boolean;
};

export function ExpensePicker({ expenses, selected, onChange, baseCurrency }: { expenses: PickableExpense[]; selected: Set<string>; onChange: (s: Set<string>) => void; baseCurrency: string }) {
  const [q, setQ] = useState("");
  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s ? expenses.filter((e) => [e.merchant, e.description, e.category, e.project, e.total].some((v) => v?.toLowerCase().includes(s))) : expenses;
  }, [q, expenses]);
  const total = useMemo(() => expenses.filter((e) => selected.has(e.id)).reduce((s, e) => s.plus(dec(e.baseAmount)), new Decimal(0)), [expenses, selected]);
  const allSelected = filtered.length > 0 && filtered.every((e) => selected.has(e.id));
  const toggle = (id: string) => {
    const n = new Set(selected);
    if (n.has(id)) n.delete(id); else n.add(id);
    onChange(n);
  };
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative min-w-48 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-subtle" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filtrer les dépenses…" className="pl-9" />
        </div>
        <button
          type="button"
          className="text-[13px] font-medium text-brand"
          onClick={() => {
            const n = new Set(selected);
            filtered.forEach((e) => (allSelected ? n.delete(e.id) : n.add(e.id)));
            onChange(n);
          }}
        >
          {allSelected ? "Tout désélectionner" : `Tout sélectionner (${filtered.length})`}
        </button>
      </div>
      <div className="max-h-[420px] overflow-y-auto rounded-xl border border-border">
        {filtered.length === 0 && <p className="p-8 text-center text-sm text-muted">Aucune dépense disponible. Les dépenses déjà incluses dans une note de frais active sont masquées.</p>}
        <ul className="divide-y divide-border">
          {filtered.map((e) => {
            const on = selected.has(e.id);
            return (
              <li key={e.id}>
                <label className={cn("flex cursor-pointer items-center gap-3 px-3 py-2.5 transition hover:bg-surface-2/60", on && "bg-brand-soft/50")}>
                  <input type="checkbox" checked={on} onChange={() => toggle(e.id)} className="size-4 accent-[var(--brand)]" />
                  <div className="grid size-10 shrink-0 place-items-center overflow-hidden rounded-lg border border-border bg-surface-2">
                    {e.docId && e.hasThumb ? <img src={`/api/documents/${e.docId}/file?variant=thumb`} alt="" loading="lazy" className="size-full object-cover" /> : <ImageOff className="size-4 text-subtle" />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">{e.merchant ?? "Fournisseur inconnu"}</div>
                    <div className="truncate text-xs text-muted">
                      {formatDate(e.date)}
                      {e.category && <> · <span style={{ color: e.categoryColor ?? undefined }}>●</span> {e.category}</>}
                      {e.project && <> · {e.project}</>}
                      {!e.reimbursable && <> · <span className="text-subtle">non remboursable</span></>}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="tabular text-sm font-medium">{formatMoney(e.total, e.currency)}</div>
                    {e.currency !== baseCurrency && <div className="tabular text-xs text-muted">≈ {formatMoney(e.baseAmount, baseCurrency)}</div>}
                  </div>
                </label>
              </li>
            );
          })}
        </ul>
      </div>
      <div className="mt-2 flex justify-between text-[13px] text-muted">
        <span>{selected.size} sélectionnée{selected.size > 1 ? "s" : ""}</span>
        <span className="tabular">Total <span className="font-semibold text-fg">{formatMoney(total, baseCurrency)}</span></span>
      </div>
    </div>
  );
}
