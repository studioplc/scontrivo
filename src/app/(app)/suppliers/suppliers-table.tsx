"use client";
import Link from "next/link";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { ChevronLeft, ChevronRight, Merge, Search } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { formatMoney } from "@/lib/money";
import { formatDate } from "@/lib/utils";
import { SupplierAvatar } from "./avatar";
import { mergeSuppliers } from "./actions";

export type SupplierListRow = { id: string; name: string; country: string | null; logoUrl: string | null; total: string; count: number; average: string; last: string | null; category: string | null; categoryColor: string | null; subscription: string | null };

export function SuppliersTable({ rows, currency, canManage, q, sort, page, hasNext }: { rows: SupplierListRow[]; currency: string; canManage: boolean; q: string; sort: string; page: number; hasNext: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const [selected, setSelected] = useState<string[]>([]);
  const [mergeOpen, setMergeOpen] = useState(false);
  const [target, setTarget] = useState<string>("");
  const [pending, start] = useTransition();
  const nav = (k: string, v: string | null) => {
    const n = new URLSearchParams(sp.toString());
    if (v) n.set(k, v); else n.delete(k);
    if (k !== "page") n.delete("page");
    router.push(`${pathname}?${n}`);
  };
  const toggle = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const chosen = rows.filter((r) => selected.includes(r.id));

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <form className="relative flex-1 sm:max-w-xs" onSubmit={(e) => { e.preventDefault(); nav("q", String(new FormData(e.currentTarget).get("q") ?? "") || null); }}>
          <Search className="absolute left-3 top-2.5 size-4 text-subtle" />
          <Input name="q" defaultValue={q} placeholder="Rechercher un fournisseur…" className="pl-9" />
        </form>
        <NativeSelect aria-label="Trier" value={sort} onChange={(e) => nav("sort", e.target.value)} className="h-9 w-auto">
          <option value="total">Montant le plus élevé</option><option value="count">Plus de transactions</option><option value="recent">Plus récent</option><option value="name">Nom</option>
        </NativeSelect>
        {canManage && selected.length >= 2 && <Button size="sm" onClick={() => { setTarget(selected[0]); setMergeOpen(true); }}><Merge />Fusionner ({selected.length})</Button>}
      </div>
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-border bg-surface-2/50 text-left text-xs text-muted">
              <tr>
                {canManage && <th className="w-10 px-4 py-2.5"><span className="sr-only">Sélectionner</span></th>}
                <th className="px-4 py-2.5 font-medium">Fournisseur</th>
                <th className="hidden px-4 py-2.5 font-medium md:table-cell">Catégorie principale</th>
                <th className="px-4 py-2.5 text-right font-medium">Transactions</th>
                <th className="px-4 py-2.5 text-right font-medium">Total</th>
                <th className="hidden px-4 py-2.5 text-right font-medium sm:table-cell">Moyenne</th>
                <th className="hidden px-4 py-2.5 text-right font-medium lg:table-cell">Dernière</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-b border-border last:border-0 hover:bg-surface-2/60">
                  {canManage && <td className="px-4 py-3"><input type="checkbox" aria-label={`Sélectionner ${r.name}`} checked={selected.includes(r.id)} onChange={() => toggle(r.id)} className="size-4 accent-[var(--brand)]" /></td>}
                  <td className="px-4 py-3">
                    <Link href={`/suppliers/${r.id}`} className="flex items-center gap-3">
                      <SupplierAvatar name={r.name} logoUrl={r.logoUrl} />
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{r.name}</span>
                        <span className="flex items-center gap-1.5 text-xs text-muted">{r.country ?? "—"}{r.subscription && r.subscription !== "DISMISSED" && <Badge tone="brand" className="py-0">récurrent</Badge>}</span>
                      </span>
                    </Link>
                  </td>
                  <td className="hidden px-4 py-3 md:table-cell">{r.category ? <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full" style={{ background: r.categoryColor ?? "var(--fg-subtle)" }} />{r.category}</span> : <span className="text-subtle">—</span>}</td>
                  <td className="tabular px-4 py-3 text-right">{r.count}</td>
                  <td className="tabular px-4 py-3 text-right font-medium">{formatMoney(r.total, currency)}</td>
                  <td className="tabular hidden px-4 py-3 text-right text-muted sm:table-cell">{formatMoney(r.average, currency)}</td>
                  <td className="hidden px-4 py-3 text-right text-muted lg:table-cell">{r.last ? formatDate(r.last) : "—"}</td>
                </tr>
              ))}
              {rows.length === 0 && <tr><td colSpan={7} className="px-4 py-10 text-center text-muted">Aucun fournisseur ne correspond à « {q} ».</td></tr>}
            </tbody>
          </table>
        </div>
      </Card>
      <div className="mt-3 flex items-center justify-end gap-2">
        <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => nav("page", String(page - 1))}><ChevronLeft />Précédent</Button>
        <span className="tabular text-xs text-muted">Page {page}</span>
        <Button variant="secondary" size="sm" disabled={!hasNext} onClick={() => nav("page", String(page + 1))}>Suivant<ChevronRight /></Button>
      </div>

      <Dialog open={mergeOpen} onOpenChange={setMergeOpen}>
        <DialogContent title="Fusionner des fournisseurs" description="Toutes les dépenses sont rattachées au fournisseur conservé. Les autres noms deviennent des alias, pour que les futurs justificatifs soient reconnus automatiquement.">
          <fieldset className="space-y-2">
            <legend className="mb-2 text-sm font-medium">Conserver ce nom</legend>
            {chosen.map((c) => (
              <label key={c.id} className="flex cursor-pointer items-center gap-3 rounded-lg border border-border p-2.5 has-[:checked]:border-brand has-[:checked]:bg-brand-soft/40">
                <input type="radio" name="target" checked={target === c.id} onChange={() => setTarget(c.id)} className="accent-[var(--brand)]" />
                <SupplierAvatar name={c.name} logoUrl={c.logoUrl} size={28} />
                <span className="flex-1 text-sm font-medium">{c.name}</span>
                <span className="tabular text-xs text-muted">{c.count} trans.</span>
              </label>
            ))}
          </fieldset>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setMergeOpen(false)}>Annuler</Button>
            <Button disabled={pending || !target} onClick={() => start(async () => {
              const r = await mergeSuppliers(target, selected.filter((x) => x !== target));
              if (r.ok) { toast.success(r.message); setMergeOpen(false); setSelected([]); router.refresh(); } else toast.error(r.error);
            })}>Fusionner</Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
