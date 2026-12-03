"use client";
import Link from "next/link";
import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { toast } from "sonner";
import { AlertTriangle, Bot, CheckCheck, Combine, Copy, FileText, Inbox, Loader2, Mail, MoreHorizontal, RefreshCw, Scissors, Sparkles, Trash2, Camera, Upload, Image as ImageIcon, KeyRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { AnalysisBadge } from "@/components/ui/status";
import { EmptyState, Money } from "@/components/ui/misc";
import { Dropdown, DropdownContent, DropdownItem, DropdownTrigger, DropdownSeparator } from "@/components/ui/dropdown";
import { Uploader } from "./uploader";
import { analyzeDocuments, deleteDocuments, mergeDocuments, previewDocumentDeletion, splitDocument, validateDocuments } from "@/server/inbox-actions";
import { DeleteDialog } from "@/components/documents/delete-dialog";
import { cn, formatDate, relativeTime } from "@/lib/utils";
import type { AnalysisStatus, DocumentSource } from "@/generated/prisma/enums";

export type InboxDoc = {
  id: string; filename: string; mimeType: string; source: DocumentSource; status: AnalysisStatus; createdAt: string; hasThumb: boolean; pageCount: number;
  warning: string | null; confidence: number | null; issues: string[]; duplicateId: string | null;
  job: { status: string; progress: number; attempts: number; error: string | null } | null;
  expense: { id: string; number: number; merchant: string | null; total: string; currency: string; baseAmount: string; baseCurrency: string; date: string; category: { name: string; color: string } | null } | null;
};

const TAB_LABELS: [string, string][] = [["all", "À traiter"], ["processing", "En cours"], ["review", "À vérifier"], ["ready", "Prêts"], ["duplicates", "Doublons"], ["errors", "Erreurs"], ["validated", "Validés"]];
const SOURCE_ICON: Record<DocumentSource, typeof Camera> = { CAMERA: Camera, GALLERY: ImageIcon, UPLOAD: Upload, GMAIL: Mail, EMAIL_FORWARD: Mail, GOOGLE_DRIVE: Upload, DEMO: Sparkles };

export function InboxView({ items, tab, counts, openUpload, aiReady, canDelete, superAdmin }: { items: InboxDoc[]; tab: string; counts: Record<string, number>; openUpload: boolean; aiReady: boolean; canDelete: boolean; superAdmin?: boolean }) {
  const router = useRouter();
  const [selected, setSelected] = useState<string[]>([]);
  const [pending, start] = useTransition();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const processing = items.some((i) => i.status === "PROCESSING" || i.status === "RECEIVED");

  useEffect(() => {
    if (!processing) return;
    const t = setInterval(() => router.refresh(), 3500);
    return () => clearInterval(t);
  }, [processing, router]);
  useEffect(() => setSelected((s) => s.filter((id) => items.some((i) => i.id === id))), [items]);

  const toggle = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const run = (fn: () => Promise<{ ok: boolean; error?: string; message?: string }>) =>
    start(async () => {
      const r = await fn();
      if (r.ok) { if (r.message) toast.success(r.message); setSelected([]); router.refresh(); }
      else toast.error(r.error);
    });
  const allSelected = selected.length > 0 && selected.length === items.length;
  const selectedItems = useMemo(() => items.filter((i) => selected.includes(i.id)), [items, selected]);

  return (
    <div className="space-y-5">
      {!aiReady && (
        <div className="flex flex-col gap-3 rounded-2xl border border-warning/30 bg-warning-soft p-4 sm:flex-row sm:items-center">
          <KeyRound className="size-5 shrink-0 text-warning" />
          <div className="flex-1 text-sm"><span className="font-medium">L’analyse IA n’est pas configurée.</span> <span className="text-muted">Les documents sont bien conservés ; saisissez les dépenses manuellement en attendant que l’administrateur active l’analyse.</span></div>
          {superAdmin && <Button asChild size="sm" variant="secondary"><Link href="/admin/ai">Configurer l’IA</Link></Button>}
        </div>
      )}
      <Uploader compact={!openUpload && items.length > 0} />

      <div className="scrollbar-none -mx-4 flex gap-1 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        {TAB_LABELS.map(([k, label]) => (
          <Link key={k} href={`/inbox?tab=${k}`} className={cn("flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium transition", tab === k ? "bg-fg text-bg" : "text-muted hover:bg-surface-2 hover:text-fg")}>
            {label}
            {counts[k] > 0 && <span className={cn("rounded-full px-1.5 text-[11px] tabular", tab === k ? "bg-bg/20" : "bg-surface-2")}>{counts[k]}</span>}
          </Link>
        ))}
      </div>

      <AnimatePresence>
        {selected.length > 0 && (
          <motion.div initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 20, opacity: 0 }} className="fixed inset-x-4 bottom-24 z-40 mx-auto flex max-w-2xl flex-wrap items-center gap-2 rounded-2xl border border-border bg-surface p-2 pl-4 shadow-pop lg:bottom-8">
            <span className="mr-auto text-sm font-medium tabular">{selected.length} sélectionné{selected.length > 1 ? "s" : ""}</span>
            <Button size="sm" variant="secondary" disabled={pending} onClick={() => run(() => analyzeDocuments(selected, true))}><Sparkles />Analyser</Button>
            <Button size="sm" variant="secondary" disabled={pending || selected.length < 2} onClick={() => run(() => mergeDocuments(selected))}><Combine />Fusionner les pages</Button>
            <Button size="sm" disabled={pending || !selectedItems.some((i) => i.expense)} onClick={() => run(() => validateDocuments(selected))}><CheckCheck />Valider</Button>
            {canDelete && <Button size="sm" variant="ghost" className="text-danger" disabled={pending} onClick={() => setConfirmDelete(true)}><Trash2 /></Button>}
          </motion.div>
        )}
      </AnimatePresence>

      {items.length === 0 ? (
        <EmptyState icon={Inbox} title={tab === "all" ? "Boîte de réception vide" : "Rien ici"} description={tab === "all" ? "Photographiez un justificatif ou déposez un PDF — les nouveaux documents arrivent ici et sont analysés automatiquement." : "Aucun document avec ce statut."}
          action={<div className="flex gap-2"><Button asChild><Link href="/capture"><Camera />Capturer</Link></Button><Button asChild variant="secondary"><Link href="/inbox?upload=1"><Upload />Importer des fichiers</Link></Button></div>} />
      ) : (
        <div>
          <div className="mb-2 flex items-center gap-3 px-1 text-xs text-muted">
            <label className="flex cursor-pointer items-center gap-2"><input type="checkbox" className="size-4 accent-[var(--brand)]" checked={allSelected} onChange={() => setSelected(allSelected ? [] : items.map((i) => i.id))} />Tout sélectionner</label>
            {processing && <span className="flex items-center gap-1.5"><Loader2 className="size-3 animate-spin" />Analyse en cours… mise à jour automatique</span>}
          </div>
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {items.map((d) => <DocCard key={d.id} d={d} selected={selected.includes(d.id)} onToggle={() => toggle(d.id)} onRun={run} />)}
          </ul>
        </div>
      )}

      <DeleteDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={`Supprimer ${selected.length} document${selected.length > 1 ? "s" : ""} ?`}
        load={() => previewDocumentDeletion(selected)}
        pending={pending}
        onConfirm={(ack) => { setConfirmDelete(false); run(() => deleteDocuments(selected, ack)); }}
      />
    </div>
  );
}

function DocCard({ d, selected, onToggle, onRun }: { d: InboxDoc; selected: boolean; onToggle: () => void; onRun: (fn: () => Promise<{ ok: boolean; error?: string; message?: string }>) => void }) {
  const SourceIcon = SOURCE_ICON[d.source];
  const busy = d.status === "PROCESSING" || d.status === "RECEIVED";
  const href = d.duplicateId ? `/inbox/duplicates/${d.duplicateId}` : d.expense ? `/expenses/${d.expense.id}` : null;
  return (
    <motion.li layout className={cn("group relative overflow-hidden rounded-2xl border bg-surface shadow-card transition", selected ? "border-brand ring-4 ring-[var(--ring)]" : "border-border hover:border-border-strong")}>
      <div className="flex gap-3 p-3">
        <div className="relative size-[88px] shrink-0 overflow-hidden rounded-xl bg-surface-2">
          {d.hasThumb ? <img src={`/api/documents/${d.id}/file?variant=thumb`} alt="" loading="lazy" className="size-full object-cover" /> : <div className="grid size-full place-items-center"><FileText className="size-7 text-muted" /></div>}
          {busy && (
            <div className="absolute inset-0 grid place-items-center bg-ink/40 backdrop-blur-[1px]">
              <motion.div className="absolute inset-x-0 h-0.5 bg-brand shadow-[0_0_12px_var(--brand)]" animate={{ top: ["8%", "92%", "8%"] }} transition={{ duration: 2.2, repeat: Infinity, ease: "easeInOut" }} />
              <Bot className="size-5 text-white" />
            </div>
          )}
          <input type="checkbox" checked={selected} onChange={onToggle} aria-label={`Sélectionner ${d.filename}`} className={cn("absolute left-1.5 top-1.5 size-4 accent-[var(--brand)] transition", selected ? "opacity-100" : "opacity-0 group-hover:opacity-100 focus:opacity-100 max-sm:opacity-100")} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-[14px] font-medium">{d.expense?.merchant ?? (busy ? "Lecture du document…" : d.filename)}</p>
              <p className="flex items-center gap-1 truncate text-xs text-muted"><SourceIcon className="size-3" />{d.expense ? formatDate(d.expense.date) : relativeTime(d.createdAt)}{d.pageCount > 1 && ` · ${d.pageCount} pages`}</p>
            </div>
            <Dropdown>
              <DropdownTrigger className="rounded-md p-1 text-muted hover:bg-surface-2" aria-label="Actions sur le document"><MoreHorizontal className="size-4" /></DropdownTrigger>
              <DropdownContent>
                {href && <DropdownItem asChild><Link href={href}><FileText />Ouvrir</Link></DropdownItem>}
                <DropdownItem onSelect={() => onRun(() => analyzeDocuments([d.id], true))}><RefreshCw />Relancer l’analyse</DropdownItem>
                {d.mimeType === "application/pdf" && d.pageCount > 1 && <DropdownItem onSelect={() => onRun(() => splitDocument(d.id))}><Scissors />Scinder (un document par page)</DropdownItem>}
                <DropdownSeparator />
                <DropdownItem asChild><a href={`/api/documents/${d.id}/file?variant=original&download=1`}><Copy />Télécharger l’original</a></DropdownItem>
              </DropdownContent>
            </Dropdown>
          </div>
          <div className="mt-2 flex items-end justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <AnalysisBadge status={d.status} />
              {d.expense?.category && <Badge><span className="size-1.5 rounded-full" style={{ background: d.expense.category.color }} />{d.expense.category.name}</Badge>}
            </div>
            {d.expense && <Money value={d.expense.total} currency={d.expense.currency} base={d.expense.baseAmount} baseCurrency={d.expense.baseCurrency} className="text-sm" />}
          </div>
        </div>
      </div>
      {busy && d.job && <div className="h-0.5 bg-surface-2"><motion.div className="h-full bg-brand" animate={{ width: `${Math.max(8, d.job.progress)}%` }} /></div>}
      {(d.issues.length > 0 || d.status === "ERROR" || d.warning) && !busy && (
        <div className={cn("flex items-start gap-2 border-t border-border px-3 py-2 text-xs", d.status === "ERROR" ? "bg-danger-soft/60 text-danger" : "bg-warning-soft/50 text-fg")}>
          <AlertTriangle className={cn("mt-0.5 size-3.5 shrink-0", d.status === "ERROR" ? "" : "text-warning")} />
          <span className="line-clamp-2 flex-1">{d.status === "ERROR" ? d.job?.error ?? d.warning ?? "Échec de l’analyse" : [...d.issues, d.warning].filter(Boolean).join(" · ")}</span>
          {d.status === "ERROR" ? <>{d.job?.status === "skipped" && <Link href="/settings/billing" className="shrink-0 font-medium underline">Forfait</Link>}<button className="shrink-0 font-medium underline" onClick={() => onRun(() => analyzeDocuments([d.id], true))}>Réessayer</button></>
            : href && <Link href={href} className="shrink-0 font-medium text-brand">{d.duplicateId ? "Comparer" : "Vérifier"}</Link>}
        </div>
      )}
      {d.confidence != null && !busy && d.issues.length === 0 && d.status !== "ERROR" && (
        <div className="flex items-center justify-between border-t border-border px-3 py-2 text-xs text-muted">
          <span>Fiabilité IA (estimation) <span className="tabular font-medium text-fg">{Math.round(d.confidence * 100)} %</span></span>
          {href && <Link href={href} className="font-medium text-brand">{d.status === "READY" ? "Vérifier et valider" : "Ouvrir"}</Link>}
        </div>
      )}
    </motion.li>
  );
}
