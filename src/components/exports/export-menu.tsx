"use client";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, ChevronDown, Download, FileArchive, FileJson, FileSpreadsheet, FileText, Loader2, Settings2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Dropdown, DropdownContent, DropdownItem, DropdownLabel, DropdownSeparator, DropdownTrigger } from "@/components/ui/dropdown";
import { Input, Label, NativeSelect } from "@/components/ui/input";
import { DEFAULT_COLUMNS, EXPORT_COLUMNS, type ExportColumnKey } from "@/server/exports/columns";
import { cn } from "@/lib/utils";

type Format = "csv" | "xlsx" | "json" | "zip" | "pdf";
type Template = { id: string; name: string; format: string; columns: string[] };

const FORMATS: { id: Format; label: string; hint: string; icon: typeof FileText }[] = [
  { id: "xlsx", label: "Excel (.xlsx)", hint: "Mis en forme, avec feuille de synthèse", icon: FileSpreadsheet },
  { id: "csv", label: "CSV", hint: "Pour les logiciels comptables", icon: FileText },
  { id: "pdf", label: "PDF", hint: "Liste imprimable", icon: FileText },
  { id: "json", label: "JSON", hint: "Données structurées", icon: FileJson },
  { id: "zip", label: "ZIP avec justificatifs", hint: "Données + fichiers originaux", icon: FileArchive },
];

/**
 * Drop-in export button. Pass `expenseIds` for a selection, otherwise `query` (the expenses list URLSearchParams string)
 * is used so the export matches the current filters.
 */
export function ExportMenu({ expenseIds, query, className, size = "sm" }: { expenseIds?: string[]; query?: string; className?: string; size?: "sm" | "md" }) {
  const [busy, setBusy] = useState<Format | null>(null);
  const [open, setOpen] = useState(false);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [templateId, setTemplateId] = useState<string>("");

  const loadTemplates = useCallback(async () => {
    const r = await fetch("/api/exports/templates").catch(() => null);
    if (r?.ok) setTemplates(((await r.json()) as { items: Template[] }).items);
  }, []);
  useEffect(() => { loadTemplates(); }, [loadTemplates]);

  const download = async (format: Format, extra?: { columns?: string[]; receipts?: boolean }) => {
    setBusy(format);
    try {
      const sp = new URLSearchParams(query ?? "");
      sp.delete("page");
      const res = await fetch("/api/exports", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ format, ids: expenseIds?.length ? expenseIds : undefined, query: sp.toString(), template: templateId || undefined, columns: extra?.columns }),
      });
      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as { error?: string };
        toast.error(j.error ?? "Échec de l’export");
        return;
      }
      const blob = await res.blob();
      const name = /filename="([^"]+)"/.exec(res.headers.get("content-disposition") ?? "")?.[1] ?? `depenses.${format}`;
      const url = URL.createObjectURL(blob);
      const a = Object.assign(document.createElement("a"), { href: url, download: name });
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } finally {
      setBusy(null);
    }
  };

  const count = expenseIds?.length;
  return (
    <>
      <Dropdown>
        <DropdownTrigger asChild>
          <Button variant="secondary" size={size} className={className} disabled={!!busy}>
            {busy ? <Loader2 className="animate-spin" /> : <Download />}Exporter{count ? ` (${count})` : ""}<ChevronDown className="text-muted" />
          </Button>
        </DropdownTrigger>
        <DropdownContent className="w-72">
          <DropdownLabel>{count ? `Exporter ${count} dépense${count > 1 ? "s" : ""} sélectionnée${count > 1 ? "s" : ""}` : "Exporter la vue actuelle"}{templateId ? ` · ${templates.find((t) => t.id === templateId)?.name}` : ""}</DropdownLabel>
          {FORMATS.map((f) => (
            <DropdownItem key={f.id} onSelect={() => download(f.id)}>
              <f.icon />
              <span className="flex-1"><span className="block">{f.label}</span><span className="block text-xs text-muted">{f.hint}</span></span>
            </DropdownItem>
          ))}
          <DropdownSeparator />
          <DropdownItem onSelect={() => setOpen(true)}><Settings2 />Colonnes et modèles…</DropdownItem>
        </DropdownContent>
      </Dropdown>
      <ColumnsDialog open={open} onOpenChange={setOpen} templates={templates} reload={loadTemplates} templateId={templateId} setTemplateId={setTemplateId} onExport={(format, columns) => { setOpen(false); download(format, { columns }); }} />
    </>
  );
}

function ColumnsDialog({ open, onOpenChange, templates, reload, templateId, setTemplateId, onExport }: {
  open: boolean; onOpenChange: (o: boolean) => void; templates: Template[]; reload: () => void; templateId: string; setTemplateId: (id: string) => void; onExport: (f: Format, cols: string[]) => void;
}) {
  const [cols, setCols] = useState<ExportColumnKey[]>(DEFAULT_COLUMNS);
  const [name, setName] = useState("");
  const [format, setFormat] = useState<Format>("xlsx");

  useEffect(() => {
    const t = templates.find((x) => x.id === templateId);
    setCols(t ? (t.columns as ExportColumnKey[]) : DEFAULT_COLUMNS);
    if (t && ["csv", "xlsx", "json"].includes(t.format)) setFormat(t.format as Format);
  }, [templateId, templates]);

  const toggle = (k: ExportColumnKey) => setCols((c) => (c.includes(k) ? c.filter((x) => x !== k) : [...c, k]));
  const move = (i: number, d: -1 | 1) => setCols((c) => {
    const n = [...c];
    const j = i + d;
    if (j < 0 || j >= n.length) return c;
    [n[i], n[j]] = [n[j], n[i]];
    return n;
  });

  const save = async () => {
    const r = await fetch("/api/exports/templates", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name, format: format === "zip" || format === "pdf" ? "csv" : format, columns: cols }) });
    if (!r.ok) { toast.error(((await r.json().catch(() => ({}))) as { error?: string }).error ?? "Impossible d’enregistrer le modèle"); return; }
    const t = (await r.json()) as Template;
    toast.success("Modèle enregistré");
    setName("");
    await reload();
    setTemplateId(t.id);
  };
  const remove = async () => {
    if (!templateId) return;
    await fetch(`/api/exports/templates?id=${templateId}`, { method: "DELETE" });
    setTemplateId("");
    reload();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="Colonnes d’export" description="Choisissez et ordonnez les colonnes. Enregistrez la disposition comme modèle pour votre comptable." wide>
        <div className="grid gap-5 md:grid-cols-2">
          <div>
            <Label>Modèle</Label>
            <div className="flex gap-2">
              <NativeSelect value={templateId} onChange={(e) => setTemplateId(e.target.value)}>
                <option value="">Colonnes par défaut</option>
                {templates.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.format.toUpperCase()})</option>)}
              </NativeSelect>
              {templateId && <Button variant="secondary" size="icon" onClick={remove} aria-label="Supprimer le modèle"><Trash2 /></Button>}
            </div>
            <Label className="mt-4">Colonnes disponibles</Label>
            <div className="grid max-h-72 grid-cols-1 gap-1 overflow-y-auto rounded-xl border border-border p-2 sm:grid-cols-2">
              {EXPORT_COLUMNS.map((c) => (
                <label key={c.key} className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1 text-sm hover:bg-surface-2">
                  <input type="checkbox" checked={cols.includes(c.key)} onChange={() => toggle(c.key)} className="accent-[var(--brand)]" />
                  {c.label.replace("{BASE}", "(devise de référence)")}
                </label>
              ))}
            </div>
          </div>
          <div>
            <Label>Ordre ({cols.length})</Label>
            <ol className="max-h-[340px] space-y-1 overflow-y-auto rounded-xl border border-border p-2">
              {cols.map((k, i) => (
                <li key={k} className="flex items-center gap-2 rounded-md bg-surface-2 px-2 py-1 text-sm">
                  <span className="tabular w-5 text-xs text-subtle">{i + 1}</span>
                  <span className="flex-1">{EXPORT_COLUMNS.find((c) => c.key === k)?.label.replace("{BASE}", "(devise de référence)")}</span>
                  <button onClick={() => move(i, -1)} className={cn("text-muted hover:text-fg", i === 0 && "invisible")} aria-label="Monter"><ArrowUp className="size-3.5" /></button>
                  <button onClick={() => move(i, 1)} className={cn("text-muted hover:text-fg", i === cols.length - 1 && "invisible")} aria-label="Descendre"><ArrowDown className="size-3.5" /></button>
                </li>
              ))}
            </ol>
          </div>
        </div>
        <div className="mt-5 flex flex-col gap-3 border-t border-border pt-4 sm:flex-row sm:items-end">
          <div className="flex flex-1 gap-2">
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nom du modèle, par ex. Import Xero" maxLength={60} />
            <Button variant="secondary" disabled={!name.trim() || !cols.length} onClick={save}>Enregistrer le modèle</Button>
          </div>
          <div className="flex gap-2">
            <NativeSelect value={format} onChange={(e) => setFormat(e.target.value as Format)} className="w-36">
              {FORMATS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
            </NativeSelect>
            <Button disabled={!cols.length} onClick={() => onExport(format, cols)}><Download />Exporter</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
