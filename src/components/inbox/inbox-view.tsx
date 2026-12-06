"use client";
import Link from "next/link";
import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { toast } from "sonner";
import { AlertTriangle, Bot, CircleCheck, Zap, CheckCheck, Combine, Copy, FileText, Inbox, Loader2, Mail, MoreHorizontal, RefreshCw, Scissors, Sparkles, Trash2, Camera, Upload, Image as ImageIcon, KeyRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { AnalysisBadge } from "@/components/ui/status";
import { EmptyState, Money } from "@/components/ui/misc";
import { Dropdown, DropdownContent, DropdownItem, DropdownTrigger, DropdownSeparator } from "@/components/ui/dropdown";
import { Uploader } from "./uploader";
import { analyzeDocuments, deleteDocuments, mergeDocuments, previewDocumentDeletion, splitDocument, validateDocuments } from "@/server/inbox-actions";
import { DeleteDialog } from "@/components/documents/delete-dialog";
import { cn, formatDate, relativeTime } from "@/lib/utils";
import type { AnalysisStatus, DocumentSource, ValidationStatus } from "@/generated/prisma/enums";

export type InboxDoc = {
  id: string; filename: string; mimeType: string; source: DocumentSource; status: AnalysisStatus; createdAt: string; hasThumb: boolean; pageCount: number;
  warning: string | null; confidence: number | null; issues: { title: string; severity: string }[]; duplicateId: string | null;
  score: number | null; validation: ValidationStatus | null; exactDuplicateOf: string | null;
  job: { status: string; progress: number; attempts: number; error: string | null } | null;
  expense: { id: string; number: number; merchant: string | null; total: string; currency: string; baseAmount: string; baseCurrency: string; date: string; category: { name: string; color: string } | null } | null;
};

const TAB_LABELS: [string, string][] = [["attention", "Action requise"], ["processing", "En cours"], ["auto", "Traités automatiquement"], ["duplicates", "Doublons"], ["errors", "Erreurs"], ["validated", "Tous les validés"]];
const SOURCE_ICON: Record<DocumentSource, typeof Camera> = { CAMERA: Camera, GALLERY: ImageIcon, UPLOAD: Upload, GMAIL: Mail, EMAIL_FORWARD: Mail, GOOGLE_DRIVE: Upload, DEMO: Sparkles };

export function InboxView({ items, tab, counts, autoWeek, openUpload, aiReady, canDelete, superAdmin }: { items: InboxDoc[]; tab: string; counts: Record<string, number>; autoWeek: number; openUpload: boolean; aiReady: boolean; canDelete: boolean; superAdmin?: boolean }) {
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
      {/* On phones the camera button (bottom bar) and its gallery picker cover imports: keep the drop zone for explicit uploads. */}
      <div className={cn(!openUpload && "max-sm:hidden")}><Uploader compact={!openUpload && items.length > 0} /></div>

      <div className="grid grid-cols-3 gap-2 rounded-2xl border border-border bg-surface p-1.5 text-center shadow-card">
        <Link href="/inbox?tab=attention" className={cn("rounded-xl px-2 py-2.5 transition hover:bg-surface-2", counts.attention + counts.errors > 0 && "bg-warning-soft/60")}>
          <div className="text-lg font-semibold tabular">{counts.attention + counts.errors}</div>
          <div className="text-[11px] text-muted sm:text-xs">action{counts.attention + counts.errors > 1 ? "s" : ""} nécessaire{counts.attention + counts.errors > 1 ? "s" : ""}</div>
        </Link>
        <Link href="/inbox?tab=processing" className="rounded-xl px-2 py-2.5 transition hover:bg-surface-2">
          <div className="flex items-center justify-center gap-1.5 text-lg font-semibold tabular">{counts.processing > 0 && <Loader2 className="size-3.5 animate-spin text-brand" />}{counts.processing}</div>
          <div className="text-[11px] text-muted sm:text-xs">en cours</div>
        </Link>
        <Link href="/inbox?tab=auto" className="rounded-xl px-2 py-2.5 transition hover:bg-surface-2">
          <div className="text-lg font-semibold tabular text-success">{autoWeek}</div>
          <div className="text-[11px] text-muted sm:text-xs">traité{autoWeek > 1 ? "s" : ""} automatiquement · 7 j</div>
        </Link>
      </div>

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

      {items.length === 0 && tab === "attention" ? (
        <div className="flex flex-col items-center rounded-2xl border border-dashed border-border px-6 py-12 text-center">
          <span className="grid size-12 place-items-center rounded-2xl bg-success-soft text-success"><CircleCheck className="size-6" /></span>
          <p className="mt-3 font-semibold">Rien à faire</p>
          <p className="mt-1 max-w-sm text-sm text-muted">{counts.errors > 0 ? <>Aucune vérification en attente — mais {counts.errors} document{counts.errors > 1 ? "s" : ""} en <Link href="/inbox?tab=errors" className="font-medium text-brand">erreur</Link>.</> : counts.processing > 0 ? `${counts.processing} justificatif${counts.processing > 1 ? "s" : ""} en cours de traitement. Vous serez prévenu uniquement si une action est nécessaire.` : "Tous vos justificatifs ont été traités. Photographiez le suivant, on s’occupe du reste."}</p>
          <div className="mt-4 flex gap-2"><Button asChild><Link href="/capture"><Camera />Capturer</Link></Button><Button asChild variant="secondary"><Link href="/inbox?upload=1"><Upload />Importer</Link></Button></div>
        </div>
      ) : items.length === 0 ? (
        <EmptyState icon={Inbox} title="Rien ici" description={tab === "processing" ? "Aucun justificatif en cours de traitement." : "Aucun document dans cette section."}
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
  const href = d.duplicateId ? `/inbox/duplicates/${d.duplicateId}` : d.expense ? `/expenses/${d.expense.id}` : d.exactDuplicateOf ? `/expenses/${d.exactDuplicateOf}` : null;
  const auto = d.validation === "AUTO_VALIDATED" && d.status === "VALIDATED";
  const blocking = d.issues.some((i) => i.severity === "blocking");
  // Manual-review mode: every check passed, the expense only waits for the user's confirmation.
  const aiOk = d.status === "READY" && !!d.expense && !d.issues.some((i) => i.severity !== "info");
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
              {auto ? <Badge tone="success"><Zap className="size-3" />Validée automatiquement</Badge> : d.validation === "CORRECTION_REQUIRED" ? <Badge tone="danger">Correction nécessaire</Badge> : d.exactDuplicateOf ? <Badge tone="warning">Doublon exact</Badge> : aiOk ? <Badge tone="success"><Bot className="size-3" />Vérifiée par l’IA · à confirmer</Badge> : <AnalysisBadge status={d.status} />}
              {d.expense?.category && <Badge><span className="size-1.5 rounded-full" style={{ background: d.expense.category.color }} />{d.expense.category.name}</Badge>}
            </div>
            {d.expense && <Money value={d.expense.total} currency={d.expense.currency} base={d.expense.baseAmount} baseCurrency={d.expense.baseCurrency} className="text-sm" />}
          </div>
        </div>
      </div>
      {busy && d.job && <div className="h-0.5 bg-surface-2"><motion.div className="h-full bg-brand" animate={{ width: `${Math.max(8, d.job.progress)}%` }} /></div>}
      {(d.issues.length > 0 || d.status === "ERROR" || d.warning || d.exactDuplicateOf) && !busy && d.status !== "VALIDATED" && (
        <div className={cn("flex items-start gap-2 border-t border-border px-3 py-2 text-xs", d.status === "ERROR" || blocking ? "bg-danger-soft/60" : "bg-warning-soft/50", d.status === "ERROR" ? "text-danger" : "text-fg")}>
          <AlertTriangle className={cn("mt-0.5 size-3.5 shrink-0", d.status === "ERROR" ? "" : blocking ? "text-danger" : "text-warning")} />
          <span className="line-clamp-2 flex-1">{d.status === "ERROR" ? d.job?.error ?? d.warning ?? "Échec de l’analyse" : d.exactDuplicateOf && !d.expense ? "Ce fichier a déjà été importé : aucune nouvelle dépense n’a été créée." : [...d.issues.map((i) => i.title), d.warning].filter(Boolean).join(" · ")}</span>
          {d.status === "ERROR" ? <>{d.job?.status === "skipped" && <Link href="/settings/billing" className="shrink-0 font-medium underline">Forfait</Link>}<button className="shrink-0 font-medium underline" onClick={() => onRun(() => analyzeDocuments([d.id], true))}>Réessayer</button></>
            : href && <Link href={href} className="shrink-0 font-medium text-brand">{d.duplicateId ? "Comparer" : d.exactDuplicateOf && !d.expense ? "Voir l’original" : blocking ? "Corriger" : "Vérifier"}</Link>}
        </div>
      )}
      {(d.score != null || d.confidence != null) && !busy && (d.issues.length === 0 || d.status === "VALIDATED") && d.status !== "ERROR" && (
        <div className="flex items-center justify-between border-t border-border px-3 py-2 text-xs text-muted">
          {d.score != null ? <span>Score de fiabilité <span className={cn("tabular font-medium", d.score >= 95 ? "text-success" : d.score >= 75 ? "text-fg" : "text-danger")}>{d.score}/100</span></span> : <span>Fiabilité IA (estimation) <span className="tabular font-medium text-fg">{Math.round(d.confidence! * 100)} %</span></span>}
          <span className="flex items-center gap-3">
            {href && <Link href={href} className="font-medium text-brand">{d.status === "READY" ? "Vérifier" : "Ouvrir"}</Link>}
            {aiOk && <button className="inline-flex items-center gap-1 rounded-md bg-brand px-2 py-1 font-medium text-white hover:bg-brand/90" onClick={() => onRun(() => validateDocuments([d.id]))}><CheckCheck className="size-3.5" />Valider</button>}
          </span>
        </div>
      )}
    </motion.li>
  );
}
