"use client";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Field, Input, NativeSelect } from "@/components/ui/input";
import { saveBudget, deleteBudget } from "./actions";

type B = { id: string; name: string; period: string; amount: string; alertAtPercent: number; categoryId: string | null; projectId: string | null };

export function BudgetDialog({ budget, categories, projects, currency }: { budget?: B; categories: { id: string; name: string }[]; projects: { id: string; name: string }[]; currency: string }) {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {budget ? <Button variant="ghost" size="icon-sm" aria-label={`Modifier le budget ${budget.name}`}><Pencil /></Button> : <Button variant="secondary" size="sm"><Plus />Budget</Button>}
      </DialogTrigger>
      <DialogContent title={budget ? "Modifier le budget" : "Nouveau budget"} description={`Montants en ${currency}. Les dépenses sont comparées à la période en cours.`}>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            start(async () => {
              const r = await saveBudget({
                id: budget?.id,
                name: String(f.get("name")),
                period: String(f.get("period")) as "monthly",
                amount: String(f.get("amount")).replace(/\s|\u00a0|\u202f/g, "").replace(",", "."),
                alertAtPercent: Number(f.get("alert")),
                categoryId: (f.get("categoryId") as string) || null,
                projectId: (f.get("projectId") as string) || null,
              });
              if (r.ok) { toast.success(r.message); setOpen(false); } else toast.error(r.error);
            });
          }}
        >
          <Field label="Nom"><Input name="name" defaultValue={budget?.name} required placeholder="Déplacements T1" /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Période"><NativeSelect name="period" defaultValue={budget?.period ?? "monthly"}><option value="monthly">Mensuel</option><option value="quarterly">Trimestriel</option><option value="yearly">Annuel</option></NativeSelect></Field>
            <Field label={`Montant (${currency})`}><Input name="amount" inputMode="decimal" defaultValue={budget?.amount} required className="tabular" /></Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Catégorie"><NativeSelect name="categoryId" defaultValue={budget?.categoryId ?? ""}><option value="">Toutes les catégories</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</NativeSelect></Field>
            <Field label="Projet"><NativeSelect name="projectId" defaultValue={budget?.projectId ?? ""}><option value="">Tous les projets</option>{projects.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</NativeSelect></Field>
          </div>
          <Field label="Alerte à (% du budget)"><Input name="alert" type="number" min={1} max={200} defaultValue={budget?.alertAtPercent ?? 80} /></Field>
          <div className="flex justify-between gap-2 pt-2">
            {budget ? (
              <Button type="button" variant="ghost" className="text-danger" disabled={pending} onClick={() => start(async () => { if (!confirm("Supprimer ce budget\u00a0?")) return; const r = await deleteBudget(budget.id); if (r.ok) { toast.success(r.message); setOpen(false); } else toast.error(r.error); })}><Trash2 />Supprimer</Button>
            ) : <span />}
            <Button disabled={pending}>Enregistrer le budget</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
