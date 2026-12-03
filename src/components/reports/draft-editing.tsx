"use client";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Pencil, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Field, Input, Textarea } from "@/components/ui/input";
import { ExpensePicker, type PickableExpense } from "./expense-picker";
import { addExpensesAction, removeExpenseAction, updateReportAction } from "@/app/(app)/reports/actions";

export function AddExpensesButton({ reportId, expenses, baseCurrency }: { reportId: string; expenses: PickableExpense[]; baseCurrency: string }) {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState(new Set<string>());
  const [pending, start] = useTransition();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button size="sm" variant="secondary"><Plus />Ajouter des dépenses</Button></DialogTrigger>
      <DialogContent title="Ajouter des dépenses" description="Seules vos dépenses qui ne figurent pas dans une autre note de frais active sont listées." wide>
        <ExpensePicker expenses={expenses} selected={selected} onChange={setSelected} baseCurrency={baseCurrency} />
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setOpen(false)}>Annuler</Button>
          <Button
            disabled={pending || selected.size === 0}
            onClick={() =>
              start(async () => {
                const r = await addExpensesAction(reportId, [...selected]);
                if (!r.ok) { toast.error(r.error); return; }
                const added = r.data?.added ?? 0, skipped = r.data?.skipped ?? 0;
                toast.success(`${added} ajoutée${added > 1 ? "s" : ""}${skipped ? `, ${skipped} ignorée${skipped > 1 ? "s" : ""} (déjà dans une autre note de frais)` : ""}`);
                setSelected(new Set());
                setOpen(false);
              })
            }
          >
            Ajouter {selected.size || ""}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function RemoveExpenseButton({ reportId, expenseId }: { reportId: string; expenseId: string }) {
  const [pending, start] = useTransition();
  return (
    <Button
      size="icon-sm"
      variant="ghost"
      aria-label="Retirer de la note de frais"
      disabled={pending}
      onClick={() => start(async () => { const r = await removeExpenseAction(reportId, expenseId); if (!r.ok) toast.error(r.error); })}
    >
      <X />
    </Button>
  );
}

export function EditDetails({ reportId, title, comments }: { reportId: string; title: string; comments: string | null }) {
  const [open, setOpen] = useState(false);
  const [t, setT] = useState(title);
  const [c, setC] = useState(comments ?? "");
  const [pending, start] = useTransition();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><button className="mt-2 inline-flex items-center gap-1 text-[13px] text-brand"><Pencil className="size-3.5" />Modifier les informations</button></DialogTrigger>
      <DialogContent title="Modifier la note de frais">
        <div className="space-y-3">
          <Field label="Titre"><Input value={t} onChange={(e) => setT(e.target.value)} maxLength={160} /></Field>
          <Field label="Commentaires"><Textarea value={c} onChange={(e) => setC(e.target.value)} maxLength={2000} /></Field>
          <div className="flex justify-end">
            <Button disabled={pending || !t.trim()} onClick={() => start(async () => { const r = await updateReportAction(reportId, { title: t, comments: c || null }); if (!r.ok) { toast.error(r.error); return; } setOpen(false); })}>Enregistrer</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
