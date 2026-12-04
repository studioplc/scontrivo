"use client";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import * as Popover from "@radix-ui/react-popover";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, Bookmark, CalendarRange, Check, CheckCheck, ChevronLeft, ChevronRight, Columns3, FileText, Filter, FolderKanban, GalleryVerticalEnd, LayoutGrid, LayoutList, ListTree, ReceiptText, Rows3, Search, Store, Tag, Trash2, User, X, Camera, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { NativeSelect, Input, Label } from "@/components/ui/input";
import { AnalysisBadge, ReimbursementBadge } from "@/components/ui/status";
import { EmptyState, Money } from "@/components/ui/misc";
import { Dropdown, DropdownContent, DropdownItem, DropdownLabel, DropdownSeparator, DropdownTrigger } from "@/components/ui/dropdown";
import { bulkUpdate, deleteFilter, saveFilter } from "@/server/expenses/actions";
import { formatMoney, dec } from "@/lib/money";
import { cn, formatDate } from "@/lib/utils";
import type { AnalysisStatus, ReimbursementStatus } from "@/generated/prisma/enums";
import { ExportMenuSlot } from "./export-slot";
import { ANALYSIS_LABELS, PAYMENT_LABELS, REIMBURSEMENT_LABELS, paymentLabel } from "./labels";

export type ExpenseRow = {
  id: string; number: number; date: string; merchant: string | null; merchantId: string | null; description: string | null;
  category: { id: string; name: string; color: string } | null; project: { id: string; name: string } | null; owner: { id: string; name: string };
  total: string; currency: string; baseAmount: string; baseCurrency: string; payment: string | null; status: AnalysisStatus; reimbursement: ReimbursementStatus; isPersonal: boolean;
  doc: { id: string; thumb: boolean; mime: string } | null; docCount: number;
};
type Opt = { id: string; name: string };

const COLUMNS = [
  { id: "thumb", label: "Justificatif" }, { id: "date", label: "Date", sort: "date" }, { id: "merchant", label: "Fournisseur", sort: "merchant" }, { id: "description", label: "Description" },
  { id: "category", label: "Catégorie" }, { id: "project", label: "Projet" }, { id: "owner", label: "Collaborateur" }, { id: "original", label: "Montant d'origine" },
  { id: "currency", label: "Devise" }, { id: "base", label: "Montant (devise de référence)", sort: "amount" }, { id: "payment", label: "Moyen de paiement" }, { id: "status", label: "Statut", sort: "status" },
  { id: "reimbursement", label: "Remboursement" },
] as const;
type ColId = (typeof COLUMNS)[number]["id"];
const DEFAULT_COLS: ColId[] = ["thumb", "date", "merchant", "category", "project", "original", "base", "status", "reimbursement"];
const VIEWS = [
  { id: "table", label: "Tableau", icon: Rows3 }, { id: "compact", label: "Liste compacte", icon: LayoutList }, { id: "gallery", label: "Galerie de justificatifs", icon: LayoutGrid },
  { id: "timeline", label: "Chronologie", icon: GalleryVerticalEnd }, { id: "month", label: "Par mois", icon: CalendarRange }, { id: "category", label: "Par catégorie", icon: ListTree }, { id: "supplier", label: "Par fournisseur", icon: Store },
] as const;

export function ExpensesView(p: {
  rows: ExpenseRow[]; total: number; page: number; pageSize: number; view: string; sum: string; baseCurrency: string;
  categories: (Opt & { parentId: string | null; color: string })[]; projects: Opt[]; members: Opt[]; merchants: Opt[]; currencies: string[];
  paymentMethods: (Opt & { assignable: boolean })[];
  savedFilters: { id: string; name: string; qs: string }[]; canBulk: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [selected, setSelected] = useState<string[]>([]);
  const [cols, setCols] = useState<ColId[]>(DEFAULT_COLS);
  const [q, setQ] = useState(params.get("q") ?? "");
  const [pending, start] = useTransition();

  useEffect(() => { try { const c = JSON.parse(localStorage.getItem("expenses:cols") ?? "null"); if (Array.isArray(c)) setCols(c.filter((x): x is ColId => COLUMNS.some((col) => col.id === x))); } catch {} }, []);
  useEffect(() => setSelected([]), [p.rows]);
  const setParams = (patch: Record<string, string | null>, keepPage = false) => {
    const sp = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(patch)) (v == null || v === "" ? sp.delete(k) : sp.set(k, v));
    if (!keepPage) sp.delete("page");
    router.push(`${pathname}?${sp.toString()}`);
  };
  useEffect(() => {
    const t = setTimeout(() => { if ((params.get("q") ?? "") !== q) setParams({ q: q || null }); }, 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const toggleCol = (c: ColId) => setCols((cur) => { const n = cur.includes(c) ? cur.filter((x) => x !== c) : COLUMNS.map((x) => x.id).filter((x) => cur.includes(x) || x === c); try { localStorage.setItem("expenses:cols", JSON.stringify(n)); } catch {}; return n; });
  const sort = params.get("sort") ?? "date:desc";
  const sortParts = sort.split(",").map((s) => s.split(":") as [string, string]);
  const clickSort = (key: string, multi: boolean) => {
    const existing = sortParts.find(([k]) => k === key);
    const nextDir = existing ? (existing[1] === "desc" ? "asc" : "desc") : "desc";
    const others = multi ? sortParts.filter(([k]) => k !== key) : [];
    setParams({ sort: [[key, nextDir], ...others].map((x) => x.join(":")).join(",") });
  };
  const bulk = (patch: Parameters<typeof bulkUpdate>[1]) => start(async () => {
    const r = await bulkUpdate(selected, patch);
    if (r.ok) { toast.success((r.data ?? 0) > 1 ? `${r.data} dépenses mises à jour` : `${r.data ?? 0} dépense mise à jour`); router.refresh(); } else toast.error(r.error);
  });

  const activeFilters = FILTER_KEYS.filter((k) => params.get(k));
  const pages = Math.max(1, Math.ceil(p.total / p.pageSize));
  const view = p.view;
  const allSel = p.rows.length > 0 && selected.length === p.rows.length;

  return (
    <div className="space-y-4">
      {/* toolbar */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-subtle" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher : « OVH 2026 », « > 500 HKD », « restaurant novembre »…" className="pl-9" aria-label="Rechercher des dépenses" />
        </div>
        <FiltersPopover {...p} setParams={setParams} />
        <Dropdown>
          <DropdownTrigger asChild><Button variant="secondary" size="md"><Bookmark />Filtres enregistrés</Button></DropdownTrigger>
          <DropdownContent className="w-64">
            {p.savedFilters.length === 0 && <DropdownLabel>Aucun filtre enregistré</DropdownLabel>}
            {p.savedFilters.map((f) => (
              <div key={f.id} className="flex items-center">
                <DropdownItem className="flex-1" onSelect={() => router.push(`${pathname}?${f.qs}`)}>{f.name}</DropdownItem>
                <button className="p-1.5 text-muted hover:text-danger" aria-label={`Supprimer ${f.name}`} onClick={() => start(async () => { await deleteFilter(f.id); router.refresh(); })}><X className="size-3.5" /></button>
              </div>
            ))}
            <DropdownSeparator />
            <DropdownItem onSelect={() => { const name = prompt("Nom de ce filtre"); if (name) start(async () => { const r = await saveFilter(name, params.toString()); r.ok ? toast.success("Filtre enregistré") : toast.error(r.error); router.refresh(); }); }}><Bookmark />Enregistrer les filtres actuels…</DropdownItem>
          </DropdownContent>
        </Dropdown>
        <Dropdown>
          <DropdownTrigger asChild><Button variant="secondary" size="md" aria-label="Changer de vue">{(() => { const V = VIEWS.find((v) => v.id === view)?.icon ?? Rows3; return <V />; })()}<span className="hidden sm:inline">{VIEWS.find((v) => v.id === view)?.label}</span></Button></DropdownTrigger>
          <DropdownContent>
            {VIEWS.map((v) => <DropdownItem key={v.id} onSelect={() => setParams({ view: v.id === "table" ? null : v.id })}><v.icon />{v.label}{view === v.id && <Check className="ml-auto" />}</DropdownItem>)}
          </DropdownContent>
        </Dropdown>
        {view === "table" && (
          <Dropdown>
            <DropdownTrigger asChild><Button variant="secondary" size="icon" aria-label="Colonnes" className="hidden md:inline-flex"><Columns3 /></Button></DropdownTrigger>
            <DropdownContent className="w-56">
              <DropdownLabel>Colonnes visibles</DropdownLabel>
              {COLUMNS.map((c) => <DropdownItem key={c.id} onSelect={(e) => { e.preventDefault(); toggleCol(c.id); }}>{cols.includes(c.id) ? <Check /> : <span className="size-4" />}{c.label}</DropdownItem>)}
            </DropdownContent>
          </Dropdown>
        )}
        <ExportMenuSlot query={params.toString()} />
      </div>

      {activeFilters.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {activeFilters.map((k) => (
            <button key={k} onClick={() => setParams({ [k]: null })} className="flex items-center gap-1 rounded-full border border-border bg-surface px-2.5 py-1 text-xs hover:border-danger/40">
              <span className="text-muted">{FILTER_LABELS[k]} :</span> {describe(k, params.get(k)!, p)} <X className="size-3 text-muted" />
            </button>
          ))}
          <button className="text-xs text-brand" onClick={() => router.push(pathname)}>Tout effacer</button>
        </div>
      )}

      <div className="flex items-center justify-between text-sm">
        <span className="text-muted">Total <span className="tabular font-semibold text-fg">{formatMoney(p.sum, p.baseCurrency)}</span> <span className="tabular">· {p.total.toLocaleString("fr-FR")} élément{p.total > 1 ? "s" : ""}</span></span>
        {sortParts.length > 1 && <span className="hidden text-xs text-muted sm:inline">Trié par {sortParts.map(([k, d]) => `${SORT_LABELS[k] ?? k} ${d === "asc" ? "↑" : "↓"}`).join(", ")} · Maj+clic sur les en-têtes pour un tri multiple</span>}
      </div>

      {p.rows.length === 0 ? (
        <EmptyState icon={ReceiptText} title="Aucune dépense ne correspond" description="Essayez une autre période ou effacez les filtres — ou capturez votre premier justificatif." action={<Button asChild><Link href="/capture"><Camera />Capturer un justificatif</Link></Button>} />
      ) : view === "table" ? (
        <div className="overflow-hidden rounded-2xl border border-border bg-surface shadow-card">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-border bg-surface-2/60 text-left text-xs font-medium text-muted">
                <tr>
                  {p.canBulk && <th className="w-10 px-3 py-2.5"><input type="checkbox" aria-label="Tout sélectionner" className="size-4 accent-[var(--brand)]" checked={allSel} onChange={() => setSelected(allSel ? [] : p.rows.map((r) => r.id))} /></th>}
                  {COLUMNS.filter((c) => cols.includes(c.id)).map((c) => {
                    const s = "sort" in c ? sortParts.find(([k]) => k === c.sort) : undefined;
                    const right = c.id === "original" || c.id === "base";
                    return (
                      <th key={c.id} className={cn("whitespace-nowrap px-3 py-2.5 font-medium", right && "text-right")}>
                        {"sort" in c ? (
                          <button onClick={(e) => clickSort(c.sort, e.shiftKey)} className={cn("inline-flex items-center gap-1 hover:text-fg", s && "text-fg")}>
                            {c.id === "base" ? `Montant ${p.baseCurrency}` : c.label}{s && (s[1] === "asc" ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />)}
                          </button>
                        ) : c.label}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {p.rows.map((r) => (
                  <tr key={r.id} className={cn("group cursor-pointer transition hover:bg-surface-2/50", selected.includes(r.id) && "bg-brand-soft/40")} onClick={() => router.push(`/expenses/${r.id}`)}>
                    {p.canBulk && <td className="px-3" onClick={(e) => e.stopPropagation()}><input type="checkbox" aria-label={`Sélectionner EXP-${r.number}`} className="size-4 accent-[var(--brand)]" checked={selected.includes(r.id)} onChange={() => setSelected((s) => (s.includes(r.id) ? s.filter((x) => x !== r.id) : [...s, r.id]))} /></td>}
                    {cols.includes("thumb") && <td className="px-3 py-2"><Thumb r={r} /></td>}
                    {cols.includes("date") && <td className="whitespace-nowrap px-3 tabular text-muted">{formatDate(r.date)}</td>}
                    {cols.includes("merchant") && <td className="max-w-[220px] px-3"><div className="truncate font-medium">{r.merchant ?? "—"}</div><div className="text-xs text-subtle tabular">EXP-{String(r.number).padStart(6, "0")}{r.isPersonal && " · Personnelle"}</div></td>}
                    {cols.includes("description") && <td className="max-w-[240px] truncate px-3 text-muted">{r.description}</td>}
                    {cols.includes("category") && <td className="px-3">{r.category ? <span className="inline-flex items-center gap-1.5 whitespace-nowrap"><span className="size-2 rounded-full" style={{ background: r.category.color }} />{r.category.name}</span> : <span className="text-subtle">—</span>}</td>}
                    {cols.includes("project") && <td className="whitespace-nowrap px-3 text-muted">{r.project?.name ?? "—"}</td>}
                    {cols.includes("owner") && <td className="whitespace-nowrap px-3 text-muted">{r.owner.name}</td>}
                    {cols.includes("original") && <td className="whitespace-nowrap px-3 text-right tabular">{formatMoney(r.total, r.currency)}</td>}
                    {cols.includes("currency") && <td className="px-3 text-muted">{r.currency}</td>}
                    {cols.includes("base") && <td className="whitespace-nowrap px-3 text-right font-medium tabular">{formatMoney(r.baseAmount, r.baseCurrency)}</td>}
                    {cols.includes("payment") && <td className="whitespace-nowrap px-3 text-muted">{paymentLabel(r.payment)}</td>}
                    {cols.includes("status") && <td className="px-3"><AnalysisBadge status={r.status} /></td>}
                    {cols.includes("reimbursement") && <td className="px-3"><ReimbursementBadge status={r.reimbursement} /></td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : view === "compact" ? (
        <CompactList rows={p.rows} selected={selected} setSelected={setSelected} canBulk={p.canBulk} />
      ) : view === "gallery" ? (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
          {p.rows.map((r) => (
            <li key={r.id}>
              <Link href={`/expenses/${r.id}`} className="group block overflow-hidden rounded-2xl border border-border bg-surface shadow-card transition hover:-translate-y-0.5 hover:shadow-pop">
                <div className="aspect-[3/4] bg-surface-2">{r.doc?.thumb ? <img src={`/api/documents/${r.doc.id}/file?variant=thumb`} alt="" loading="lazy" className="size-full object-cover" /> : <div className="grid size-full place-items-center"><FileText className="size-8 text-subtle" /></div>}</div>
                <div className="p-2.5"><div className="truncate text-[13px] font-medium">{r.merchant ?? "—"}</div><div className="flex justify-between text-xs text-muted"><span>{formatDate(r.date, undefined, { day: "numeric", month: "short" })}</span><span className="tabular text-fg">{formatMoney(r.total, r.currency)}</span></div></div>
              </Link>
            </li>
          ))}
        </ul>
      ) : view === "timeline" ? (
        <Timeline rows={p.rows} />
      ) : (
        <Grouped rows={p.rows} by={view as "month" | "category" | "supplier"} baseCurrency={p.baseCurrency} />
      )}

      {pages > 1 && (
        <div className="flex items-center justify-between">
          <span className="text-xs text-muted tabular">Page {p.page} sur {pages}</span>
          <div className="flex gap-1.5">
            <Button variant="secondary" size="sm" disabled={p.page <= 1} onClick={() => setParams({ page: String(p.page - 1) }, true)}><ChevronLeft />Précédente</Button>
            <Button variant="secondary" size="sm" disabled={p.page >= pages} onClick={() => setParams({ page: String(p.page + 1) }, true)}>Suivante<ChevronRight /></Button>
          </div>
        </div>
      )}

      {selected.length > 0 && (
        <div className="fixed inset-x-4 bottom-24 z-40 mx-auto flex max-w-3xl flex-wrap items-center gap-2 rounded-2xl border border-border bg-surface p-2 pl-4 shadow-pop lg:bottom-8">
          <span className="mr-auto text-sm font-medium tabular">{selected.length} sélectionnée{selected.length > 1 ? "s" : ""} · {formatMoney(p.rows.filter((r) => selected.includes(r.id)).reduce((s, r) => s.plus(dec(r.baseAmount)), dec(0)).toString(), p.baseCurrency)}</span>
          <Dropdown>
            <DropdownTrigger asChild><Button size="sm" variant="secondary" disabled={pending}><Tag />Catégorie</Button></DropdownTrigger>
            <DropdownContent className="max-h-80 overflow-y-auto">{p.categories.filter((c) => !c.parentId).map((c) => <DropdownItem key={c.id} onSelect={() => bulk({ categoryId: c.id })}><span className="size-2 rounded-full" style={{ background: c.color }} />{c.name}</DropdownItem>)}</DropdownContent>
          </Dropdown>
          {p.projects.length > 0 && (
            <Dropdown>
              <DropdownTrigger asChild><Button size="sm" variant="secondary" disabled={pending}><FolderKanban />Projet</Button></DropdownTrigger>
              <DropdownContent>{p.projects.map((c) => <DropdownItem key={c.id} onSelect={() => bulk({ projectId: c.id })}>{c.name}</DropdownItem>)}<DropdownSeparator /><DropdownItem onSelect={() => bulk({ projectId: null })}>Aucun projet</DropdownItem></DropdownContent>
            </Dropdown>
          )}
          {p.paymentMethods.some((m) => m.assignable) && (
            <Dropdown>
              <DropdownTrigger asChild><Button size="sm" variant="secondary" disabled={pending}><Wallet />Paiement</Button></DropdownTrigger>
              <DropdownContent className="max-h-80 overflow-y-auto">{p.paymentMethods.filter((m) => m.assignable).map((m) => <DropdownItem key={m.id} onSelect={() => bulk({ paymentMethodId: m.id })}>{m.name}</DropdownItem>)}<DropdownSeparator /><DropdownItem onSelect={() => bulk({ paymentMethodId: null })}>Non renseigné</DropdownItem></DropdownContent>
            </Dropdown>
          )}
          <Dropdown>
            <DropdownTrigger asChild><Button size="sm" variant="secondary" disabled={pending}><User />Type</Button></DropdownTrigger>
            <DropdownContent><DropdownItem onSelect={() => bulk({ isPersonal: false })}>Professionnelle</DropdownItem><DropdownItem onSelect={() => bulk({ isPersonal: true })}>Personnelle</DropdownItem><DropdownItem onSelect={() => bulk({ isCompanyPaid: true })}>Payée par l'entreprise</DropdownItem></DropdownContent>
          </Dropdown>
          <ExportMenuSlot expenseIds={selected} />
          <Button size="sm" disabled={pending} onClick={() => bulk({ validate: true })}><CheckCheck />Valider</Button>
          <Button size="icon-sm" variant="ghost" onClick={() => setSelected([])} aria-label="Effacer la sélection"><X /></Button>
        </div>
      )}
    </div>
  );
}

function Thumb({ r }: { r: ExpenseRow }) {
  return (
    <div className="relative size-9 overflow-hidden rounded-lg border border-border bg-surface-2">
      {r.doc?.thumb ? <img src={`/api/documents/${r.doc.id}/file?variant=thumb`} alt="" loading="lazy" className="size-full object-cover" /> : <FileText className="m-2 size-4 text-subtle" />}
      {r.docCount > 1 && <span className="absolute bottom-0 right-0 rounded-tl bg-ink/70 px-1 text-[9px] text-white">{r.docCount}</span>}
    </div>
  );
}

function CompactList({ rows, selected, setSelected, canBulk }: { rows: ExpenseRow[]; selected: string[]; setSelected: (f: (s: string[]) => string[]) => void; canBulk: boolean }) {
  return (
    <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface shadow-card">
      {rows.map((r) => (
        <li key={r.id} className="flex items-center gap-3 px-3 py-2.5">
          {canBulk && <input type="checkbox" className="size-4 accent-[var(--brand)]" aria-label={`Sélectionner EXP-${r.number}`} checked={selected.includes(r.id)} onChange={() => setSelected((s) => (s.includes(r.id) ? s.filter((x) => x !== r.id) : [...s, r.id]))} />}
          <Link href={`/expenses/${r.id}`} className="flex min-w-0 flex-1 items-center gap-3">
            <span className="grid size-9 shrink-0 place-items-center rounded-xl text-xs font-semibold text-white" style={{ background: r.category?.color ?? "#94A3B8" }}>{(r.merchant ?? "?").slice(0, 2).toUpperCase()}</span>
            <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{r.merchant ?? "—"}</span><span className="block truncate text-xs text-muted">{formatDate(r.date)} · {r.category?.name ?? "Non catégorisée"}</span></span>
            <Money value={r.total} currency={r.currency} base={r.baseAmount} baseCurrency={r.baseCurrency} className="text-sm" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

function Timeline({ rows }: { rows: ExpenseRow[] }) {
  const days = useMemo(() => {
    const m = new Map<string, ExpenseRow[]>();
    for (const r of rows) { const k = r.date.slice(0, 10); m.set(k, [...(m.get(k) ?? []), r]); }
    return [...m.entries()];
  }, [rows]);
  return (
    <ol className="relative ml-3 border-l border-border">
      {days.map(([day, list]) => (
        <li key={day} className="mb-6 pl-6">
          <span className="absolute -left-[5px] mt-1.5 size-2.5 rounded-full border-2 border-bg bg-brand" />
          <div className="mb-2 text-xs font-medium uppercase tracking-wide text-muted">{formatDate(day, undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</div>
          <div className="space-y-2">
            {list.map((r) => (
              <Link key={r.id} href={`/expenses/${r.id}`} className="flex items-center gap-3 rounded-xl border border-border bg-surface p-3 shadow-card hover:border-border-strong">
                <Thumb r={r} />
                <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{r.merchant}</span><span className="text-xs text-muted">{r.category?.name}</span></span>
                <AnalysisBadge status={r.status} />
                <Money value={r.total} currency={r.currency} base={r.baseAmount} baseCurrency={r.baseCurrency} className="text-sm" />
              </Link>
            ))}
          </div>
        </li>
      ))}
    </ol>
  );
}

function Grouped({ rows, by, baseCurrency }: { rows: ExpenseRow[]; by: "month" | "category" | "supplier"; baseCurrency: string }) {
  const groups = useMemo(() => {
    const m = new Map<string, { label: string; color?: string; rows: ExpenseRow[]; sum: ReturnType<typeof dec> }>();
    for (const r of rows) {
      const key = by === "month" ? r.date.slice(0, 7) : by === "category" ? r.category?.id ?? "none" : r.merchantId ?? r.merchant ?? "none";
      const label = by === "month" ? formatDate(r.date, undefined, { month: "long", year: "numeric" }) : by === "category" ? r.category?.name ?? "Non catégorisée" : r.merchant ?? "Inconnu";
      const g = m.get(key) ?? { label, color: by === "category" ? r.category?.color : undefined, rows: [], sum: dec(0) };
      g.rows.push(r); g.sum = g.sum.plus(dec(r.baseAmount));
      m.set(key, g);
    }
    return [...m.values()].sort((a, b) => (by === "month" ? 0 : b.sum.cmp(a.sum)));
  }, [rows, by]);
  return (
    <div className="space-y-4">
      <p className="text-xs text-muted">Le regroupement s'applique à la page actuelle. Utilisez les filtres pour affiner.</p>
      {groups.map((g) => (
        <section key={g.label} className="overflow-hidden rounded-2xl border border-border bg-surface shadow-card">
          <header className="flex items-center justify-between border-b border-border bg-surface-2/50 px-4 py-2.5">
            <span className="flex items-center gap-2 text-sm font-semibold">{g.color && <span className="size-2.5 rounded-full" style={{ background: g.color }} />}{g.label}<Badge>{g.rows.length}</Badge></span>
            <span className="tabular text-sm font-semibold">{formatMoney(g.sum.toString(), baseCurrency)}</span>
          </header>
          <ul className="divide-y divide-border">
            {g.rows.map((r) => (
              <li key={r.id}><Link href={`/expenses/${r.id}`} className="flex items-center gap-3 px-4 py-2 text-sm hover:bg-surface-2/50"><span className="w-24 shrink-0 tabular text-muted">{formatDate(r.date, undefined, { day: "numeric", month: "short" })}</span><span className="min-w-0 flex-1 truncate">{by === "supplier" ? r.category?.name : r.merchant}</span><span className="tabular">{formatMoney(r.total, r.currency)}</span></Link></li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

const FILTER_KEYS = ["period", "from", "to", "category", "supplier", "project", "user", "currency", "payment", "status", "reimbursement", "min", "max", "personal", "receipt"] as const;
const FILTER_LABELS: Record<string, string> = { period: "Période", from: "Du", to: "Au", category: "Catégorie", supplier: "Fournisseur", project: "Projet", user: "Collaborateur", currency: "Devise", payment: "Moyen de paiement", status: "Statut", reimbursement: "Remboursement", min: "Min.", max: "Max.", personal: "Type", receipt: "Justificatif" };
const SORT_LABELS: Record<string, string> = { date: "date", merchant: "fournisseur", amount: "montant", status: "statut" };
function describe(k: string, v: string, p: { categories: Opt[]; projects: Opt[]; members: Opt[]; merchants: Opt[]; paymentMethods: Opt[] }) {
  const name = (list: Opt[]) => v.split(",").map((id) => list.find((x) => x.id === id)?.name ?? id).join(", ");
  if (k === "category") return name(p.categories);
  if (k === "project") return name(p.projects);
  if (k === "user") return name(p.members);
  if (k === "supplier") return name(p.merchants);
  if (k === "personal") return v === "1" ? "Personnelle" : "Professionnelle";
  if (k === "receipt") return v === "1" ? "Avec justificatif" : "Justificatif manquant";
  if (k === "status") return v.split(",").map((x) => ANALYSIS_LABELS[x] ?? x).join(", ");
  if (k === "reimbursement") return v.split(",").map((x) => REIMBURSEMENT_LABELS[x] ?? x).join(", ");
  if (k === "payment") return v.split(",").map((x) => (x === "none" ? "Non renseigné" : p.paymentMethods.find((m) => m.id === x)?.name ?? PAYMENT_LABELS[x] ?? x)).join(", ");
  return v.replace(/_/g, " ").toLowerCase();
}

function FiltersPopover(p: { categories: (Opt & { parentId: string | null })[]; projects: Opt[]; members: Opt[]; merchants: Opt[]; currencies: string[]; paymentMethods: Opt[]; setParams: (x: Record<string, string | null>) => void }) {
  const params = useSearchParams();
  const [draft, setDraft] = useState<Record<string, string>>({});
  const v = (k: string) => draft[k] ?? params.get(k) ?? "";
  const set = (k: string) => (e: React.ChangeEvent<HTMLSelectElement | HTMLInputElement>) => setDraft((d) => ({ ...d, [k]: e.target.value }));
  const setAmount = (k: string) => (e: React.ChangeEvent<HTMLInputElement>) => setDraft((d) => ({ ...d, [k]: e.target.value.replace(",", ".") }));
  const count = FILTER_KEYS.filter((k) => k !== "period" && params.get(k)).length;
  return (
    <Popover.Root onOpenChange={(o) => !o && setDraft({})}>
      <Popover.Trigger asChild><Button variant="secondary"><Filter />Filtres{count > 0 && <span className="rounded-full bg-brand px-1.5 text-[11px] text-white tabular">{count}</span>}</Button></Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="end" sideOffset={8} className="z-50 max-h-[80vh] w-[min(560px,94vw)] overflow-y-auto rounded-2xl border border-border bg-surface p-4 shadow-pop">
          <div className="grid grid-cols-2 gap-3">
            <div><Label>Du</Label><Input type="date" value={v("from")} onChange={set("from")} /></div>
            <div><Label>Au</Label><Input type="date" value={v("to")} onChange={set("to")} /></div>
            <Sel label="Catégorie" k="category" v={v} set={set} opts={p.categories.map((c) => ({ id: c.id, name: (c.parentId ? "— " : "") + c.name }))} />
            <Sel label="Fournisseur" k="supplier" v={v} set={set} opts={p.merchants} />
            <Sel label="Projet" k="project" v={v} set={set} opts={p.projects} />
            {p.members.length > 0 && <Sel label="Collaborateur" k="user" v={v} set={set} opts={p.members} />}
            <Sel label="Devise" k="currency" v={v} set={set} opts={p.currencies.map((c) => ({ id: c, name: c }))} />
            <Sel label="Moyen de paiement" k="payment" v={v} set={set} opts={[...p.paymentMethods.map((m) => ({ id: m.id, name: m.name })), { id: "none", name: "Non renseigné" }, ...["credit_card", "debit_card", "cash", "bank_transfer", "octopus", "alipay", "wechat_pay", "apple_pay", "paypal"].map((x) => ({ id: x, name: `Lu sur le reçu : ${PAYMENT_LABELS[x] ?? x}` }))]} />
            <Sel label="Statut d'analyse" k="status" v={v} set={set} opts={["NEEDS_REVIEW", "READY", "VALIDATED", "DUPLICATE_SUSPECTED", "ERROR"].map((x) => ({ id: x, name: ANALYSIS_LABELS[x] ?? x }))} />
            <Sel label="Remboursement" k="reimbursement" v={v} set={set} opts={["PENDING", "IN_REPORT", "APPROVED", "PARTIALLY_PAID", "PAID", "REJECTED", "NOT_REIMBURSABLE"].map((x) => ({ id: x, name: REIMBURSEMENT_LABELS[x] ?? x }))} />
            <div><Label>Montant min. (devise de référence)</Label><Input inputMode="decimal" value={v("min")} onChange={setAmount("min")} className="tabular" /></div>
            <div><Label>Montant max. (devise de référence)</Label><Input inputMode="decimal" value={v("max")} onChange={setAmount("max")} className="tabular" /></div>
            <Sel label="Professionnelle / personnelle" k="personal" v={v} set={set} opts={[{ id: "0", name: "Professionnelle" }, { id: "1", name: "Personnelle" }]} />
            <Sel label="Justificatif" k="receipt" v={v} set={set} opts={[{ id: "1", name: "Avec justificatif" }, { id: "0", name: "Justificatif manquant" }]} />
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <Popover.Close asChild><Button variant="ghost">Annuler</Button></Popover.Close>
            <Popover.Close asChild><Button onClick={() => p.setParams({ ...Object.fromEntries(Object.entries(draft).map(([k, x]) => [k, x || null])), ...(draft.from || draft.to ? { period: null } : {}) })}>Appliquer les filtres</Button></Popover.Close>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function Sel({ label, k, v, set, opts }: { label: string; k: string; v: (k: string) => string; set: (k: string) => (e: React.ChangeEvent<HTMLSelectElement>) => void; opts: Opt[] }) {
  return (
    <div>
      <Label>{label}</Label>
      <NativeSelect value={v(k)} onChange={set(k)}><option value="">Indifférent</option>{opts.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</NativeSelect>
    </div>
  );
}
