"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, NativeSelect } from "@/components/ui/input";
import { setSupplierCategory } from "../actions";

export function SupplierRuleForm({ merchantId, categories, current }: { merchantId: string; categories: { id: string; name: string }[]; current: string | null }) {
  const router = useRouter();
  const [cat, setCat] = useState(current ?? "");
  const [apply, setApply] = useState(true);
  const [pending, start] = useTransition();
  return (
    <div className="space-y-2.5">
      <Field label="Toujours classer en" hint="Crée une règle explicite, prioritaire sur les suggestions de l’IA.">
        <NativeSelect value={cat} onChange={(e) => setCat(e.target.value)}>
          <option value="">— Aucune par défaut —</option>
          {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </NativeSelect>
      </Field>
      <label className="flex items-center gap-2 text-xs text-muted"><input type="checkbox" checked={apply} onChange={(e) => setApply(e.target.checked)} className="accent-[var(--brand)]" />Appliquer aux dépenses existantes non validées (les corrections manuelles sont conservées)</label>
      <Button size="sm" disabled={pending || cat === (current ?? "")} onClick={() => start(async () => {
        const r = await setSupplierCategory(merchantId, cat || null, apply);
        if (r.ok) { toast.success(r.data?.updated ? `${r.message} · ${r.data.updated} dépense${r.data.updated > 1 ? "s" : ""} mise${r.data.updated > 1 ? "s" : ""} à jour` : r.message); router.refresh(); } else toast.error(r.error);
      })}>Enregistrer la règle</Button>
    </div>
  );
}
