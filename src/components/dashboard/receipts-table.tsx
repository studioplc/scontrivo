"use client";
import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CheckCheck, Eye, FileText, Loader2, RefreshCw, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DeleteDialog } from "@/components/documents/delete-dialog";
import { analyzeDocuments, deleteDocuments, previewDocumentDeletion, validateDocuments } from "@/server/inbox-actions";
import { formatMoney } from "@/lib/money";
import { cn, formatDate } from "@/lib/utils";

export type ReceiptRow = {
  id: string;
  name: string;
  hasThumb: boolean;
  date: string | null;
  addedAt: string;
  total: string | null;
  currency: string | null;
  category: { name: string; color: string } | null;
  status: "todo" | "check" | "fix" | "duplicate" | "processing" | "error" | "validated" | "auto";
  expenseId: string | null;
};

const STATUS: Record<ReceiptRow["status"], { label: string; tone: "neutral" | "brand" | "success" | "warning" | "danger" }> = {
  todo: { label: "À valider", tone: "brand" },
  check: { label: "À vérifier", tone: "warning" },
  fix: { label: "À corriger", tone: "danger" },
  duplicate: { label: "Doublon ?", tone: "danger" },
  processing: { label: "Analyse en cours", tone: "neutral" },
  error: { label: "Erreur", tone: "danger" },
  validated: { label: "Validée", tone: "success" },
  auto: { label: "Validée par l’IA", tone: "success" },
};
const VALIDATABLE = new Set<ReceiptRow["status"]>(["todo", "check"]);

/** Single table of receipts on the dashboard: status per row, row actions and bulk actions. */
export function ReceiptsTable({ rows, canDelete }: { rows: ReceiptRow[]; canDelete: boolean }) {
  const router = useRouter();
  const [selected, setSelected] = useState<string[]>([]);
  const [deleting, setDeleting] = useState<string[] | null>(null);
  const [pending, start] = useTransition();
  const processing = rows.some((r) => r.status === "processing");

  useEffect(() => {
    if (!processing) return;
    const t = setInterval(() => router.refresh(), 4000);
    return () => clearInterval(t);
  }, [processing, router]);

  const run = (fn: () => Promise<{ ok: boolean; error?: string; message?: string }>, done?: string) =>
    start(async () => {
      const r = await fn();
      if (r.ok) { toast.success(r.message ?? done ?? "C’est fait"); setSelected([]); router.refresh(); }
      else toast.error(r.error);
    });
  const toggle = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const all = rows.length > 0 && selected.length === rows.length;
  const selValidatable = rows.filter((r) => selected.includes(r.id) && VALIDATABLE.has(r.status) && r.expenseId).map((r) => r.id);
  const href = (r: ReceiptRow) => (r.expenseId ? `/expenses/${r.expenseId}` : r.status === "error" ? "/inbox?tab=errors" : "/inbox");

  if (!rows.length) return <p className="px-4 py-10 text-center text-sm text-muted">Aucun justificatif dans cette vue.</p>;

  return (
    <>
      {selected.length > 0 && (
        <div className="fixed inset-x-4 bottom-24 z-40 mx-auto flex max-w-xl flex-wrap items-center gap-2 rounded-2xl border border-border bg-surface p-2 pl-4 shadow-pop lg:bottom-8">
          <span className="mr-auto text-sm font-medium tabular">{selected.length} sélectionné{selected.length > 1 ? "s" : ""}</span>
          <Button size="sm" disabled={pending || !selValidatable.length} onClick={() => run(() => validateDocuments(selValidatable), `${selValidatable.length} validé${selValidatable.length > 1 ? "s" : ""}`)}><CheckCheck />Valider{selValidatable.length ? ` (${selValidatable.length})` : ""}</Button>
          {canDelete && <Button size="sm" variant="ghost" className="text-danger" disabled={pending} onClick={() => setDeleting(selected)}><Trash2 />Supprimer</Button>}
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] text-sm">
          <thead>
            <tr className="border-b border-border bg-surface-2/60 text-left text-xs font-medium text-muted">
              <th className="w-10 py-2.5 pl-4"><input type="checkbox" aria-label="Tout sélectionner" className="size-4 accent-[var(--brand)]" checked={all} onChange={() => setSelected(all ? [] : rows.map((r) => r.id))} /></th>
              <th className="py-2.5 pr-3">Fournisseur</th>
              <th className="py-2.5 pr-3">Date</th>
              <th className="py-2.5 pr-3 text-right">Total</th>
              <th className="py-2.5 pr-3">Catégorie</th>
              <th className="py-2.5 pr-3">Statut</th>
              <th className="py-2.5 pr-3">Ajouté le</th>
              <th className="py-2.5 pr-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map((r) => {
              const s = STATUS[r.status];
              return (
                <tr key={r.id} className={cn("transition-colors hover:bg-surface-2/50", selected.includes(r.id) && "bg-brand-soft/40")}>
                  <td className="py-2 pl-4"><input type="checkbox" aria-label={`Sélectionner ${r.name}`} className="size-4 accent-[var(--brand)]" checked={selected.includes(r.id)} onChange={() => toggle(r.id)} /></td>
                  <td className="max-w-[260px] py-2 pr-3">
                    <Link href={href(r)} className="flex items-center gap-3">
                      <span className="size-9 shrink-0 overflow-hidden rounded-md bg-surface-2">
                        {r.hasThumb ? <img src={`/api/documents/${r.id}/file?variant=thumb`} alt="" loading="lazy" className="size-full object-cover" /> : <span className="grid size-full place-items-center"><FileText className="size-4 text-muted" /></span>}
                      </span>
                      <span className="truncate font-medium hover:underline">{r.name}</span>
                    </Link>
                  </td>
                  <td className="whitespace-nowrap py-2 pr-3 tabular text-muted">{r.date ? formatDate(r.date) : "—"}</td>
                  <td className="whitespace-nowrap py-2 pr-3 text-right font-medium tabular">{r.total && r.currency ? formatMoney(r.total, r.currency) : "—"}</td>
                  <td className="py-2 pr-3">{r.category ? <span className="inline-flex max-w-[180px] items-center gap-1.5 whitespace-nowrap rounded-md border border-border px-2 py-0.5 text-xs"><span className="sr-only">Catégorie : </span><span className="size-1.5 shrink-0 rounded-full" style={{ background: r.category.color }} /><span className="truncate">{r.category.name}</span></span> : <span className="text-muted">—</span>}</td>
                  <td className="whitespace-nowrap py-2 pr-3"><Badge tone={s.tone} dot>{r.status === "processing" && <Loader2 className="size-3 animate-spin" />}{s.label}</Badge></td>
                  <td className="whitespace-nowrap py-2 pr-3 tabular text-muted">{formatDate(r.addedAt)}</td>
                  <td className="py-2 pr-4">
                    <div className="flex items-center justify-end gap-1">
                      {VALIDATABLE.has(r.status) && r.expenseId && (
                        <button disabled={pending} onClick={() => run(() => validateDocuments([r.id]), "Dépense validée")} className="inline-flex h-7 items-center gap-1 rounded-md bg-brand px-2 text-xs font-medium text-white hover:bg-brand/90 disabled:opacity-50"><CheckCheck className="size-3.5" />Valider</button>
                      )}
                      {r.status === "error" && (
                        <button disabled={pending} onClick={() => run(() => analyzeDocuments([r.id], true), "Analyse relancée")} title="Relancer l’analyse" aria-label="Relancer l’analyse" className="grid size-7 place-items-center rounded-md text-muted hover:bg-surface-2 hover:text-fg"><RefreshCw className="size-4" /></button>
                      )}
                      <Link href={href(r)} title="Consulter" aria-label={`Consulter ${r.name}`} className="grid size-7 place-items-center rounded-md text-muted hover:bg-surface-2 hover:text-fg"><Eye className="size-4" /></Link>
                      {canDelete && <button disabled={pending} onClick={() => setDeleting([r.id])} title="Supprimer" aria-label={`Supprimer ${r.name}`} className="grid size-7 place-items-center rounded-md text-muted hover:bg-danger-soft hover:text-danger"><Trash2 className="size-4" /></button>}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <DeleteDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={`Supprimer ${deleting?.length ?? 0} justificatif${(deleting?.length ?? 0) > 1 ? "s" : ""} ?`}
        load={() => previewDocumentDeletion(deleting ?? [])}
        pending={pending}
        onConfirm={(ack) => { const ids = deleting ?? []; setDeleting(null); run(() => deleteDocuments(ids, ack), "Supprimé"); }}
      />
    </>
  );
}
