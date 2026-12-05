"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { X } from "lucide-react";
import { NativeSelect } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { PERIODS } from "@/components/shell/period";

export type FilterOptions = {
  categories: { id: string; name: string; parentId: string | null }[];
  suppliers: { id: string; name: string }[];
  projects: { id: string; name: string }[];
  users: { id: string; name: string }[];
  costCenters: { id: string; name: string }[];
  countries: string[];
  currencies: string[];
  payments: { id: string; name: string }[];
};

const KEYS = ["category", "supplier", "project", "user", "country", "currency", "payment", "reimbursement", "costCenter"] as const;
const REIMB = [["PENDING", "À rembourser"], ["IN_REPORT", "Dans une note de frais"], ["APPROVED", "Approuvé"], ["PARTIALLY_PAID", "Partiellement payé"], ["PAID", "Remboursé"], ["NOT_REIMBURSABLE", "Non remboursable"], ["REJECTED", "Refusé"]];

export function FiltersBar({ options, showUsers }: { options: FilterOptions; showUsers: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const set = (k: string, v: string) => {
    const n = new URLSearchParams(sp.toString());
    if (v) n.set(k, v); else n.delete(k);
    if (k === "period") { n.delete("from"); n.delete("to"); }
    router.push(`${pathname}?${n.toString()}`, { scroll: false });
  };
  const active = KEYS.filter((k) => sp.get(k));
  const sel = (k: string, label: string, opts: [string, string][]) => (
    <NativeSelect aria-label={label} value={sp.get(k) ?? ""} onChange={(e) => set(k, e.target.value)} className="h-8 w-auto min-w-0 max-w-44 text-[13px]">
      <option value="">{label}</option>
      {opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </NativeSelect>
  );
  const parents = options.categories.filter((c) => !c.parentId);
  return (
    <div className="mb-6 flex flex-wrap items-center gap-2">
      {sp.get("from") || sp.get("to")
        ? <NativeSelect aria-label="Période" value="custom" onChange={(e) => set("period", e.target.value)} className="h-8 w-auto min-w-0 max-w-44 text-[13px]"><option value="custom">Dates personnalisées</option>{PERIODS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</NativeSelect>
        : sel("period", "Période", PERIODS.map((p) => [p.id, p.label]))}
      {sel("category", "Toutes les catégories", parents.flatMap((p) => [[p.id, p.name] as [string, string], ...options.categories.filter((c) => c.parentId === p.id).map((c) => [c.id, `  ↳ ${c.name}`] as [string, string])]))}
      {sel("supplier", "Tous les fournisseurs", options.suppliers.map((s) => [s.id, s.name]))}
      {options.projects.length > 0 && sel("project", "Tous les projets", options.projects.map((p) => [p.id, p.name]))}
      {showUsers && options.users.length > 1 && sel("user", "Toutes les personnes", options.users.map((u) => [u.id, u.name]))}
      {options.countries.length > 0 && sel("country", "Tous les pays", options.countries.map((c) => [c, c]))}
      {sel("currency", "Toutes les devises", options.currencies.map((c) => [c, c]))}
      {options.payments.length > 1 && sel("payment", "Tous les moyens de paiement", options.payments.map((p) => [p.id, p.name]))}
      {sel("reimbursement", "Tous les remboursements", REIMB as [string, string][])}
      {options.costCenters.length > 0 && sel("costCenter", "Tous les centres de coût", options.costCenters.map((c) => [c.id, c.name]))}
      {active.length > 0 && (
        <Button variant="ghost" size="sm" onClick={() => { const n = new URLSearchParams(); for (const k of ["period", "from", "to"]) if (sp.get(k)) n.set(k, sp.get(k)!); router.push(`${pathname}?${n}`); }}>
          <X />Effacer ({active.length})
        </Button>
      )}
    </div>
  );
}
