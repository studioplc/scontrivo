"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Field, Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { createManual } from "@/server/expenses/actions";
import { CURRENCIES } from "@/lib/money";

export function NewExpenseForm({ categories, baseCurrency, favorites }: { categories: { id: string; name: string }[]; baseCurrency: string; favorites: string[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const today = new Date().toISOString().slice(0, 10);
  const [f, setF] = useState({ merchantName: "", transactionDate: today, currency: baseCurrency, total: "", categoryId: "", description: "", isPersonal: false });
  const [err, setErr] = useState<string | null>(null);
  const fav = [...new Set([baseCurrency, ...favorites])];
  const submit = (ev: React.FormEvent) => {
    ev.preventDefault();
    setErr(null);
    const total = f.total.trim().replace(/[\s\u00a0\u202f]/g, "").replace(",", ".");
    if (!/^\d+(\.\d{1,4})?$/.test(total)) return setErr("Saisissez un montant comme 123,45");
    start(async () => {
      const r = await createManual({ ...f, total, categoryId: f.categoryId || null, description: f.description || null });
      if (r.ok) { toast.success("Dépense créée"); router.push(`/expenses/${r.data}`); } else setErr(r.error);
    });
  };
  return (
    <Card className="p-6">
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        <Field label="Fournisseur" className="sm:col-span-2"><Input required autoFocus value={f.merchantName} onChange={(e) => setF({ ...f, merchantName: e.target.value })} placeholder="ex. : Maxim's Catering" /></Field>
        <Field label="Date"><Input type="date" required max={today} value={f.transactionDate} onChange={(e) => setF({ ...f, transactionDate: e.target.value })} /></Field>
        <div className="grid grid-cols-[6.5rem_1fr] gap-2">
          <Field label="Devise"><NativeSelect value={f.currency} onChange={(e) => setF({ ...f, currency: e.target.value })}>
            <optgroup label="Favorites">{fav.map((c) => <option key={c}>{c}</option>)}</optgroup>
            <optgroup label="Toutes">{CURRENCIES.filter((c) => !fav.includes(c.code)).map((c) => <option key={c.code}>{c.code}</option>)}</optgroup>
          </NativeSelect></Field>
          <Field label="Total" error={err ?? undefined}><Input required inputMode="decimal" className="tabular font-semibold" value={f.total} onChange={(e) => setF({ ...f, total: e.target.value })} placeholder="0,00" /></Field>
        </div>
        <Field label="Catégorie"><NativeSelect value={f.categoryId} onChange={(e) => setF({ ...f, categoryId: e.target.value })}><option value="">Automatique (règles)</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</NativeSelect></Field>
        <label className="flex items-center justify-between gap-3 self-end rounded-xl border border-border px-3 py-2.5 text-sm"><span>Dépense personnelle</span><Switch checked={f.isPersonal} onCheckedChange={(v) => setF({ ...f, isPersonal: v })} /></label>
        <Field label="Description" className="sm:col-span-2"><Textarea value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
        <div className="flex justify-end gap-2 sm:col-span-2"><Button type="button" variant="ghost" onClick={() => router.back()}>Annuler</Button><Button disabled={pending}>{pending && <Loader2 className="animate-spin" />}Créer la dépense</Button></div>
      </form>
    </Card>
  );
}
