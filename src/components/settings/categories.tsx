"use client";
import { useState } from "react";
import { Archive, ArchiveRestore, Brain, Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, NativeSelect } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EmptyState } from "@/components/ui/misc";
import { cn } from "@/lib/utils";
import { deleteReference, deleteRule, removeCategory, saveCategory, saveReference, saveRule, toggleRule } from "@/server/settings/actions";
import { CATEGORY_ICONS, CategoryChip, CategoryIcon } from "./category-icon";
import { useActionRunner } from "./kit";

export type Cat = { id: string; parentId: string | null; name: string; icon: string; color: string; accountCode: string | null; reimbursable: boolean; taxRule: string | null; archived: boolean; count: number };
export type Rule = { id: string; name: string; field: string; value: string; priority: number; isActive: boolean; isLearned: boolean; categoryId: string | null; projectId: string | null; isPersonal: boolean | null; tagIds: string[]; timesApplied: number };
export type Project = { id: string; name: string; code: string | null; color: string; archived: boolean };
export type CostCenter = { id: string; name: string; code: string | null };
export type TagT = { id: string; name: string; color: string };
export type PM = { id: string; label: string; type: string; last4: string | null; isCompanyPaid: boolean };

const FIELD_LABELS: Record<string, string> = {
  MERCHANT: "Le fournisseur est",
  MERCHANT_CONTAINS: "Le fournisseur contient",
  GMAIL_SENDER: "L’expéditeur Gmail contient", // legacy: Gmail import was removed — shown only for existing rules
  DESCRIPTION_CONTAINS: "La description contient",
  CURRENCY: "La devise est",
  AMOUNT_GT: "Le montant est supérieur à",
};
const PM_TYPES: Record<string, string> = { credit_card: "Carte de crédit", debit_card: "Carte de débit", company_card: "Carte société", cash: "Espèces", bank_transfer: "Virement bancaire", other: "Autre" };
const PALETTE = ["#6558F5", "#10B981", "#F59E0B", "#0EA5E9", "#F43F5E", "#8B5CF6", "#14B8A6", "#EC4899", "#64748B", "#22C55E"];

function ColorPicker({ value, onChange }: { value: string; onChange: (c: string) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {PALETTE.map((c) => <button type="button" key={c} onClick={() => onChange(c)} aria-label={c} className={cn("size-6 rounded-full ring-offset-2 ring-offset-surface", value.toLowerCase() === c.toLowerCase() && "ring-2 ring-fg")} style={{ background: c }} />)}
      <input type="color" value={value} onChange={(e) => onChange(e.target.value)} className="size-7 cursor-pointer rounded border-0 bg-transparent" aria-label="Couleur personnalisée" />
    </div>
  );
}

export function CategoriesManager(props: { categories: Cat[]; rules: Rule[]; projects: Project[]; costCenters: CostCenter[]; tags: TagT[]; paymentMethods: PM[]; canEdit: boolean }) {
  return (
    <Tabs defaultValue="categories">
      <TabsList className="mb-5 flex w-full overflow-x-auto scrollbar-none sm:w-auto">
        <TabsTrigger value="categories">Catégories</TabsTrigger>
        <TabsTrigger value="rules">Règles</TabsTrigger>
        <TabsTrigger value="projects">Projets</TabsTrigger>
        <TabsTrigger value="cost">Centres de coût</TabsTrigger>
        <TabsTrigger value="tags">Tags</TabsTrigger>
        <TabsTrigger value="pm">Moyens de paiement</TabsTrigger>
      </TabsList>
      <TabsContent value="categories"><CategoryTree categories={props.categories} canEdit={props.canEdit} /></TabsContent>
      <TabsContent value="rules"><Rules {...props} /></TabsContent>
      <TabsContent value="projects"><RefList kind="project" items={props.projects.map((p) => ({ id: p.id, title: p.name, subtitle: p.code ?? undefined, color: p.color, archived: p.archived, raw: p }))} canEdit={props.canEdit} /></TabsContent>
      <TabsContent value="cost"><RefList kind="costCenter" items={props.costCenters.map((p) => ({ id: p.id, title: p.name, subtitle: p.code ?? undefined, raw: p }))} canEdit={props.canEdit} /></TabsContent>
      <TabsContent value="tags"><RefList kind="tag" items={props.tags.map((p) => ({ id: p.id, title: p.name, color: p.color, raw: p }))} canEdit={props.canEdit} /></TabsContent>
      <TabsContent value="pm"><RefList kind="paymentMethod" items={props.paymentMethods.map((p) => ({ id: p.id, title: p.label, subtitle: `${PM_TYPES[p.type] ?? p.type.replace(/_/g, " ")}${p.last4 ? ` · ••• ${p.last4}` : ""}${p.isCompanyPaid ? " · payé par la société" : ""}`, raw: p }))} canEdit={props.canEdit} /></TabsContent>
    </Tabs>
  );
}

// ─────────── Categories ───────────

function CategoryTree({ categories, canEdit }: { categories: Cat[]; canEdit: boolean }) {
  const [editing, setEditing] = useState<Partial<Cat> | null>(null);
  const { pending, run } = useActionRunner();
  const parents = categories.filter((c) => !c.parentId);
  const row = (c: Cat, child = false) => (
    <div key={c.id} className={cn("group flex items-center gap-3 px-4 py-2.5", child && "pl-12", c.archived && "opacity-50")}>
      <div className="min-w-0 flex-1 text-sm"><CategoryChip name={c.name} icon={c.icon} color={c.color} /></div>
      {c.accountCode && <span className="hidden font-mono text-xs text-muted sm:inline">{c.accountCode}</span>}
      {!c.reimbursable && <Badge>Non remboursable</Badge>}
      {c.archived && <Badge>Archivée</Badge>}
      <span className="tabular w-14 text-right text-xs text-subtle">{c.count} dép.</span>
      {canEdit && (
        <div className="flex gap-0.5 opacity-100 transition sm:opacity-0 sm:group-hover:opacity-100">
          {!child && <Button variant="ghost" size="icon-sm" aria-label="Ajouter une sous-catégorie" onClick={() => setEditing({ parentId: c.id, icon: c.icon, color: c.color, reimbursable: true, accountCode: c.accountCode })}><Plus /></Button>}
          <Button variant="ghost" size="icon-sm" aria-label="Modifier" onClick={() => setEditing(c)}><Pencil /></Button>
          <Button variant="ghost" size="icon-sm" aria-label={c.count ? (c.archived ? "Restaurer" : "Archiver") : "Supprimer"} disabled={pending} onClick={() => run(() => removeCategory(c.id), { silent: true })}>
            {c.count ? (c.archived ? <ArchiveRestore /> : <Archive />) : <Trash2 />}
          </Button>
        </div>
      )}
    </div>
  );
  return (
    <>
      <div className="mb-3 flex justify-between">
        <p className="text-sm text-muted">Catégories utilisées par l’IA et par vos règles. Les catégories déjà utilisées sont archivées plutôt que supprimées.</p>
        {canEdit && <Button size="sm" onClick={() => setEditing({ parentId: null, icon: "tag", color: "#6558F5", reimbursable: true })}><Plus />Catégorie</Button>}
      </div>
      <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface">
        {parents.map((p) => (
          <div key={p.id}>
            {row(p)}
            {categories.filter((c) => c.parentId === p.id).map((c) => row(c, true))}
          </div>
        ))}
      </div>
      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        {editing && <CategoryDialog initial={editing} parents={parents} onDone={() => setEditing(null)} />}
      </Dialog>
    </>
  );
}

function CategoryDialog({ initial, parents, onDone }: { initial: Partial<Cat>; parents: Cat[]; onDone: () => void }) {
  const [v, setV] = useState({ name: initial.name ?? "", icon: initial.icon ?? "tag", color: initial.color ?? "#6558F5", accountCode: initial.accountCode ?? "", reimbursable: initial.reimbursable ?? true, taxRule: initial.taxRule ?? "", parentId: initial.parentId ?? null });
  const { pending, run } = useActionRunner();
  return (
    <DialogContent title={initial.id ? "Modifier la catégorie" : initial.parentId ? "Nouvelle sous-catégorie" : "Nouvelle catégorie"}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); run(() => saveCategory({ ...v, id: initial.id }), { onSuccess: onDone }); }}>
        <Field label="Nom"><Input value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} required autoFocus /></Field>
        <Field label="Catégorie parente">
          <NativeSelect value={v.parentId ?? ""} onChange={(e) => setV({ ...v, parentId: e.target.value || null })} disabled={!!initial.id && parents.some((p) => p.id === initial.id)}>
            <option value="">— Niveau supérieur —</option>
            {parents.filter((p) => p.id !== initial.id).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </NativeSelect>
        </Field>
        <Field label="Icône">
          <div className="grid max-h-32 grid-cols-10 gap-1 overflow-y-auto rounded-lg border border-border p-1.5">
            {Object.keys(CATEGORY_ICONS).map((k) => (
              <button type="button" key={k} title={k} onClick={() => setV({ ...v, icon: k })} className={cn("grid aspect-square place-items-center rounded-md hover:bg-surface-2", v.icon === k && "bg-brand-soft text-brand")}><CategoryIcon name={k} /></button>
            ))}
          </div>
        </Field>
        <Field label="Couleur"><ColorPicker value={v.color} onChange={(c) => setV({ ...v, color: c })} /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Code comptable"><Input value={v.accountCode} onChange={(e) => setV({ ...v, accountCode: e.target.value })} className="font-mono" /></Field>
          <Field label="Règle fiscale"><Input value={v.taxRule} onChange={(e) => setV({ ...v, taxRule: e.target.value })} placeholder="ex. déductible à 50 %" /></Field>
        </div>
        <label className="flex items-center gap-3 text-sm"><Switch checked={v.reimbursable} onCheckedChange={(c) => setV({ ...v, reimbursable: c })} />Remboursable aux employés</label>
        <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={onDone}>Annuler</Button><Button disabled={pending}>Enregistrer</Button></div>
      </form>
    </DialogContent>
  );
}

// ─────────── Rules ───────────

function Rules({ rules, categories, projects, tags, canEdit }: { rules: Rule[]; categories: Cat[]; projects: Project[]; tags: TagT[]; canEdit: boolean }) {
  const [editing, setEditing] = useState<Partial<Rule> | null>(null);
  const { run } = useActionRunner();
  const catName = (id: string | null) => categories.find((c) => c.id === id)?.name;
  const explicit = rules.filter((r) => !r.isLearned);
  const learned = rules.filter((r) => r.isLearned);
  const card = (r: Rule) => (
    <div key={r.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
      <Switch checked={r.isActive} disabled={!canEdit} onCheckedChange={(c) => run(() => toggleRule(r.id, c), { silent: true })} aria-label="Règle active" />
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-medium">{r.name}</div>
        <div className="text-xs text-muted">
          Si <span className="text-fg">{(FIELD_LABELS[r.field] ?? r.field).toLowerCase()}</span> «\u00a0{r.value}\u00a0» →{" "}
          {[catName(r.categoryId) && `catégorie ${catName(r.categoryId)}`, r.projectId && `projet ${projects.find((p) => p.id === r.projectId)?.name}`, r.isPersonal !== null && (r.isPersonal ? "personnel" : "professionnel"), r.tagIds.length && `${r.tagIds.length} tag${r.tagIds.length > 1 ? "s" : ""}`].filter(Boolean).join(", ")}
        </div>
      </div>
      <span className="tabular text-xs text-subtle">priorité {r.priority} · appliquée {r.timesApplied}×</span>
      {canEdit && (
        <div className="flex gap-0.5">
          <Button variant="ghost" size="icon-sm" aria-label="Modifier" onClick={() => setEditing(r)}><Pencil /></Button>
          <Button variant="ghost" size="icon-sm" aria-label="Supprimer" onClick={() => confirm(`Supprimer la règle «\u00a0${r.name}\u00a0»\u00a0?`) && run(() => deleteRule(r.id))}><Trash2 /></Button>
        </div>
      )}
    </div>
  );
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-xl text-sm text-muted">Les règles explicites l’emportent toujours sur les suggestions de l’IA. Elles s’appliquent par ordre de priorité (la plus basse d’abord). Les règles apprises proviennent de vos corrections manuelles.</p>
        {canEdit && <Button size="sm" onClick={() => setEditing({ field: "MERCHANT_CONTAINS", priority: 100, isActive: true, isPersonal: null, tagIds: [], categoryId: null, projectId: null })}><Plus />Règle</Button>}
      </div>
      {explicit.length ? <div className="divide-y divide-border rounded-2xl border border-border bg-surface">{explicit.map(card)}</div> : <EmptyState icon={Pencil} title="Aucune règle pour l’instant" description="Par exemple\u00a0: «\u00a0Si le fournisseur contient Uber → Transport terrestre\u00a0»." />}
      <div>
        <h3 className="mb-2 flex items-center gap-2 text-sm font-medium"><Brain className="size-4 text-brand" />Apprises à partir de vos corrections</h3>
        {learned.length ? <div className="divide-y divide-border rounded-2xl border border-border bg-surface">{learned.map(card)}</div> : <p className="text-sm text-muted">Lorsque vous changez la catégorie d’une dépense, l’application la retient pour ce fournisseur.</p>}
      </div>
      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        {editing && <RuleDialog initial={editing} categories={categories} projects={projects} tags={tags} onDone={() => setEditing(null)} />}
      </Dialog>
    </div>
  );
}

function RuleDialog({ initial, categories, projects, tags, onDone }: { initial: Partial<Rule>; categories: Cat[]; projects: Project[]; tags: TagT[]; onDone: () => void }) {
  const [v, setV] = useState({
    name: initial.name ?? "", field: initial.field ?? "MERCHANT_CONTAINS", value: initial.value ?? "", priority: initial.priority ?? 100, isActive: initial.isActive ?? true,
    categoryId: initial.categoryId ?? null, projectId: initial.projectId ?? null, isPersonal: initial.isPersonal ?? null, tagIds: initial.tagIds ?? [],
  });
  const { pending, run } = useActionRunner();
  return (
    <DialogContent title={initial.id ? "Modifier la règle" : "Nouvelle règle"} description="S’applique aux nouveaux documents et aux documents réanalysés.">
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); run(() => saveRule({ ...v, id: initial.id, field: v.field as "MERCHANT", name: v.name || `${FIELD_LABELS[v.field]} ${v.value}` }), { onSuccess: onDone }); }}>
        <Field label="Nom"><Input value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} placeholder="Facultatif — généré automatiquement" /></Field>
        <div className="grid gap-3 sm:grid-cols-[1fr_1fr]">
          <Field label="Condition"><NativeSelect value={v.field} onChange={(e) => setV({ ...v, field: e.target.value })}>{Object.entries(FIELD_LABELS).filter(([k]) => k !== "GMAIL_SENDER" || v.field === k).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</NativeSelect></Field>
          <Field label="Valeur"><Input value={v.value} onChange={(e) => setV({ ...v, value: e.target.value })} required placeholder={v.field === "AMOUNT_GT" ? "500" : v.field === "CURRENCY" ? "USD" : "uber"} /></Field>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Définir la catégorie">
            <NativeSelect value={v.categoryId ?? ""} onChange={(e) => setV({ ...v, categoryId: e.target.value || null })}>
              <option value="">— Don&apos;t change —</option>
              {categories.filter((c) => !c.archived).map((c) => <option key={c.id} value={c.id}>{c.parentId ? "— " : ""}{c.name}</option>)}
            </NativeSelect>
          </Field>
          <Field label="Définir le projet">
            <NativeSelect value={v.projectId ?? ""} onChange={(e) => setV({ ...v, projectId: e.target.value || null })}>
              <option value="">— Don&apos;t change —</option>
              {projects.filter((p) => !p.archived).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </NativeSelect>
          </Field>
          <Field label="Professionnel / personnel">
            <NativeSelect value={v.isPersonal === null ? "" : v.isPersonal ? "1" : "0"} onChange={(e) => setV({ ...v, isPersonal: e.target.value === "" ? null : e.target.value === "1" })}>
              <option value="">— Ne pas modifier —</option><option value="0">Professionnel</option><option value="1">Personnel</option>
            </NativeSelect>
          </Field>
          <Field label="Priorité" hint="La plus basse s’applique en premier"><Input type="number" min={0} max={1000} value={v.priority} onChange={(e) => setV({ ...v, priority: Number(e.target.value) })} /></Field>
        </div>
        {tags.length > 0 && (
          <Field label="Ajouter des tags">
            <div className="flex flex-wrap gap-1.5">
              {tags.map((t) => {
                const on = v.tagIds.includes(t.id);
                return <button type="button" key={t.id} onClick={() => setV({ ...v, tagIds: on ? v.tagIds.filter((x) => x !== t.id) : [...v.tagIds, t.id] })} className={cn("rounded-full border px-2.5 py-0.5 text-xs", on ? "border-transparent text-white" : "border-border text-muted")} style={on ? { background: t.color } : undefined}>{t.name}</button>;
              })}
            </div>
          </Field>
        )}
        <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={onDone}>Annuler</Button><Button disabled={pending}>Enregistrer la règle</Button></div>
      </form>
    </DialogContent>
  );
}

// ─────────── Reference lists ───────────

type Kind = "project" | "costCenter" | "tag" | "paymentMethod";
const KIND_LABEL: Record<Kind, string> = { project: "projet", costCenter: "centre de coût", tag: "tag", paymentMethod: "moyen de paiement" };

function RefList({ kind, items, canEdit }: { kind: Kind; items: { id: string; title: string; subtitle?: string; color?: string; archived?: boolean; raw: unknown }[]; canEdit: boolean }) {
  const [editing, setEditing] = useState<Record<string, unknown> | null>(null);
  const { run } = useActionRunner();
  return (
    <>
      <div className="mb-3 flex justify-end">{canEdit && <Button size="sm" onClick={() => setEditing({})}><Plus />Ajouter un {KIND_LABEL[kind]}</Button>}</div>
      {items.length === 0 ? <EmptyState icon={Plus} title={`Aucun ${KIND_LABEL[kind]} pour l’instant`} /> : (
        <div className="divide-y divide-border rounded-2xl border border-border bg-surface">
          {items.map((i) => (
            <div key={i.id} className={cn("flex items-center gap-3 px-4 py-3", i.archived && "opacity-50")}>
              {i.color && <span className="size-3 rounded-full" style={{ background: i.color }} />}
              <div className="min-w-0 flex-1"><div className="truncate text-sm font-medium">{i.title}</div>{i.subtitle && <div className="truncate text-xs text-muted">{i.subtitle}</div>}</div>
              {i.archived && <Badge>Archivé</Badge>}
              {canEdit && (
                <div className="flex gap-0.5">
                  <Button variant="ghost" size="icon-sm" aria-label="Modifier" onClick={() => setEditing(i.raw as Record<string, unknown>)}><Pencil /></Button>
                  <Button variant="ghost" size="icon-sm" aria-label="Supprimer" onClick={() => confirm(`Supprimer «\u00a0${i.title}\u00a0»\u00a0?`) && run(() => deleteReference(kind, i.id), { silent: true })}><Trash2 /></Button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        {editing && <RefDialog kind={kind} initial={editing} onDone={() => setEditing(null)} />}
      </Dialog>
    </>
  );
}

function RefDialog({ kind, initial, onDone }: { kind: Kind; initial: Record<string, unknown>; onDone: () => void }) {
  const { pending, run } = useActionRunner();
  const [color, setColor] = useState(String(initial.color ?? "#6558F5"));
  const [flag, setFlag] = useState(Boolean(kind === "project" ? initial.archived : initial.isCompanyPaid));
  const id = initial.id as string | undefined;
  return (
    <DialogContent title={id ? `Modifier le ${KIND_LABEL[kind]}` : `Nouveau ${KIND_LABEL[kind]}`}>
      <form className="space-y-4" onSubmit={(e) => {
        e.preventDefault();
        const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
        const payload =
          kind === "project" ? { kind, id, name: f.name, code: f.code, color, archived: flag }
          : kind === "costCenter" ? { kind, id, name: f.name, code: f.code }
          : kind === "tag" ? { kind, id, name: f.name, color }
          : { kind, id, label: f.label, type: f.type as "other", last4: f.last4 ?? "", isCompanyPaid: flag };
        run(() => saveReference(payload as Parameters<typeof saveReference>[0]), { onSuccess: onDone });
      }}>
        {kind === "paymentMethod" ? (
          <>
            <Field label="Libellé"><Input name="label" defaultValue={String(initial.label ?? "")} required autoFocus /></Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Type"><NativeSelect name="type" defaultValue={String(initial.type ?? "credit_card")}>{["credit_card", "debit_card", "company_card", "cash", "bank_transfer", "other"].map((t) => <option key={t} value={t}>{PM_TYPES[t]}</option>)}</NativeSelect></Field>
              <Field label="4 derniers chiffres" hint="Ne saisissez jamais un numéro de carte complet."><Input name="last4" defaultValue={String(initial.last4 ?? "")} inputMode="numeric" pattern="\d{4}" maxLength={4} className="tabular" /></Field>
            </div>
            <label className="flex items-center gap-3 text-sm"><Switch checked={flag} onCheckedChange={setFlag} />Payé directement par la société (pas de remboursement)</label>
          </>
        ) : (
          <>
            <Field label="Nom"><Input name="name" defaultValue={String(initial.name ?? "")} required autoFocus /></Field>
            {(kind === "project" || kind === "costCenter") && <Field label="Code"><Input name="code" defaultValue={String(initial.code ?? "")} className="font-mono" /></Field>}
            {(kind === "project" || kind === "tag") && <Field label="Couleur"><ColorPicker value={color} onChange={setColor} /></Field>}
            {kind === "project" && id && <label className="flex items-center gap-3 text-sm"><Switch checked={flag} onCheckedChange={setFlag} />Archivé</label>}
          </>
        )}
        <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={onDone}>Annuler</Button><Button disabled={pending}>Enregistrer</Button></div>
      </form>
    </DialogContent>
  );
}
