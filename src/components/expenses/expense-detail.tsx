"use client";
import Link from "next/link";
import { useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AlertTriangle, ArrowLeft, Bot, CheckCircle2, CircleDashed, FileText, History, Loader2, Lock, MessageSquare, Paperclip, RefreshCw, Save, Sparkles, Trash2, Undo2, UserPen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Field, Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AnalysisBadge, ReimbursementBadge, ReportBadge } from "@/components/ui/status";
import { DocumentViewer, type ViewerDoc } from "./document-viewer";
import { PM_SOURCE_LABELS, type PmSource } from "@/lib/payment-methods";
import { ANALYSIS_LABELS, CONVERSION_MODE_LABELS, DOCUMENT_SOURCE_LABELS, FX_SOURCE_LABELS, PAYMENT_LABELS, REVISION_FIELD_LABELS } from "./labels";
import { addComment, deleteExpense, previewExpenseDeletion, saveExpense, setTags, unvalidate, validateOne } from "@/server/expenses/actions";
import { DeleteDialog } from "@/components/documents/delete-dialog";
import { analyzeDocuments } from "@/server/inbox-actions";
import { CURRENCIES, formatMoney, dec } from "@/lib/money";
import { cn, formatDate, relativeTime } from "@/lib/utils";
import type { AnalysisStatus, ReimbursementStatus, ReportStatus, ValidationStatus } from "@/generated/prisma/enums";
import { DecisionPanel, ReviewPanel, type DecisionTrace, type ReviewIssue } from "./review-panel";

type Opt = { id: string; name: string };
type E = {
  id: string; ref: string; status: AnalysisStatus; owner: string; merchantName: string | null; merchantId: string | null; description: string | null; transactionDate: string; transactionTime: string | null;
  invoiceNumber: string | null; receiptNumber: string | null; documentType: string | null; currency: string; total: string; subtotal: string | null; taxTotal: string | null; serviceCharge: string | null; tip: string | null; discount: string | null;
  baseCurrency: string; baseAmount: string; fxRate: string | null; fxRateDate: string | null; fxSource: string | null; conversionMode: string; fxLocked: boolean; bankDebitAmount: string | null; bankFees: string | null;
  categoryId: string | null; subcategoryId: string | null; classificationSource: string | null; projectId: string | null; costCenterId: string | null; accountCode: string | null; paymentType: string | null; paymentMethodId: string | null; paymentMethodSource: string | null; cardLast4: string | null;
  isPersonal: boolean; isCompanyPaid: boolean; reimbursementStatus: ReimbursementStatus; reimbursedAmount: string; notes: string | null; manualOverrides: string[]; country: string | null; language: string | null; tags: string[];
  lineItems: { id: string; description: string; quantity: string | null; unitPrice: string | null; amount: string | null }[];
  reports: { id: string; number: number; title: string; status: ReportStatus }[];
  documents: (ViewerDoc & { source: string; createdAt: string; events: { type: string; message: string | null; at: string }[] })[];
  aiInitial: { model: string | null; at: string; json: unknown; confidence: string | null } | null;
  checks: { id: string; ok: boolean; message: string; severity: string }[]; warnings: string[];
  validationStatus: ValidationStatus; reviewIssues: ReviewIssue[] | null; decision: DecisionTrace | null;
  revisions: { id: string; source: string; user: string | null; at: string; changes: Record<string, { from: unknown; to: unknown }> }[];
  comments: { id: string; user: string; body: string; at: string }[];
};

const EDITABLE = ["merchantName", "description", "transactionDate", "invoiceNumber", "currency", "total", "subtotal", "taxTotal", "serviceCharge", "tip", "categoryId", "subcategoryId", "projectId", "costCenterId", "accountCode", "paymentType", "paymentMethodId", "isPersonal", "isCompanyPaid", "notes", "bankFees"] as const;
type Form = Record<(typeof EDITABLE)[number], string | boolean | null> & { manualRate: string | null; bankDebitAmount: string | null };
const LEGACY_VALUES: Record<string, string> = { "Manual entry": "Saisie manuelle", "AI extraction": "Extraction par l'IA" };
const fmtVal = (v: unknown) => (v === true ? "oui" : v === false ? "non" : typeof v === "string" ? ANALYSIS_LABELS[v] ?? LEGACY_VALUES[v] ?? v : String(v));
const PAYMENT_TYPES = ["credit_card", "debit_card", "cash", "bank_transfer", "octopus", "alipay", "wechat_pay", "apple_pay", "google_pay", "paypal", "other"];

type PmOpt = { id: string; label: string; type: string; last4: string | null; isCompanyPaid: boolean; shared: boolean };

export function ExpenseDetail({ e, categories, projects, costCenters, paymentMethods, canEdit, canDelete }: { e: E; categories: (Opt & { parentId: string | null; color: string; accountCode: string | null })[]; projects: Opt[]; costCenters: Opt[]; paymentMethods: PmOpt[]; canEdit: boolean; canDelete: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const initial = useMemo(() => ({ ...Object.fromEntries(EDITABLE.map((k) => [k, (e as unknown as Record<string, string | boolean | null>)[k]])), manualRate: null, bankDebitAmount: e.bankDebitAmount }) as Form, [e]);
  const [f, setF] = useState<Form>(initial);
  const [mobileTab, setMobileTab] = useState<"receipt" | "details">("details");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const locked = e.status === "VALIDATED";
  const dirty = Object.keys(f).some((k) => (f as Record<string, unknown>)[k] !== (initial as Record<string, unknown>)[k]);
  const set = <K extends keyof Form>(k: K) => (v: Form[K]) => setF((x) => ({ ...x, [k]: v }));
  const parents = categories.filter((c) => !c.parentId);
  const subs = categories.filter((c) => c.parentId && c.parentId === f.categoryId);
  const failed = e.checks.filter((c) => !c.ok);

  const run = (fn: () => Promise<{ ok: boolean; error?: string; message?: string }>, after?: () => void) => start(async () => {
    const r = await fn();
    if (r.ok) { if (r.message) toast.success(r.message); after?.(); router.refresh(); } else toast.error(r.error);
  });
  const save = () => {
    const patch: Record<string, unknown> = {};
    for (const k of Object.keys(f) as (keyof Form)[]) if (f[k] !== initial[k]) patch[k] = f[k] === "" ? null : f[k];
    start(async () => {
      const r = await saveExpense(e.id, patch);
      if (!r.ok) return void toast.error(r.error);
      toast.success(r.message ?? "Enregistré");
      const learned = r.data?.learnedCard;
      if (learned) toast.message(`•••• ${learned.last4} est maintenant associé à « ${learned.label} » : les prochains reçus payés avec cette carte seront reconnus.`);
      router.refresh();
    });
  };
  const aiField = (k: string) => !e.manualOverrides.includes(k) && e.aiInitial ? <Sparkles className="inline size-3 text-brand" aria-label="Rempli par l'IA" /> : e.manualOverrides.includes(k) ? <UserPen className="inline size-3 text-muted" aria-label="Modifié manuellement" /> : null;
  const lbl = (text: string, k?: string) => <span className="inline-flex items-center gap-1">{text}{k && aiField(k)}</span>;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="ghost" size="icon" onClick={() => router.back()} aria-label="Retour"><ArrowLeft /></Button>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-xl font-semibold tracking-tight">{e.merchantName ?? "Dépense sans titre"}</h1>
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted"><span className="tabular">{e.ref}</span>·<span>{e.owner}</span><AnalysisBadge status={e.status} />{e.validationStatus === "AUTO_VALIDATED" && <Badge tone="success">Validée automatiquement</Badge>}<ReimbursementBadge status={e.reimbursementStatus} />{e.isPersonal && <Badge>Personnelle</Badge>}{e.isCompanyPaid && <Badge tone="brand">Payée par l'entreprise</Badge>}</div>
        </div>
        <div className="text-right max-sm:order-last max-sm:w-full max-sm:pl-[52px] max-sm:text-left"><div className="text-2xl font-semibold tabular">{formatMoney(e.total, e.currency)}</div>{e.currency !== e.baseCurrency && <div className="text-xs text-muted tabular">≈ {formatMoney(e.baseAmount, e.baseCurrency)}</div>}</div>
      </div>

      <div className="flex gap-1 rounded-lg bg-surface-2 p-1 lg:hidden">
        {(["receipt", "details"] as const).map((t) => <button key={t} onClick={() => setMobileTab(t)} className={cn("flex-1 rounded-md py-1.5 text-sm font-medium", mobileTab === t ? "bg-surface shadow-card" : "text-muted")}>{t === "receipt" ? "Justificatif" : "Détails"}</button>)}
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
        <div className={cn("min-w-0 lg:sticky lg:top-20 lg:h-[calc(100dvh-7rem)]", mobileTab !== "receipt" && "max-lg:hidden")}>
          <DocumentViewer docs={e.documents} />
        </div>

        <div className={cn("min-w-0 space-y-4", mobileTab !== "details" && "max-lg:hidden")}>
          {/* actions */}
          {canEdit && (
            <div className="flex flex-wrap gap-2">
              {!locked ? <Button disabled={pending || dirty} onClick={() => run(() => validateOne(e.id))}><CheckCircle2 />Valider</Button> : <Button variant="secondary" disabled={pending} onClick={() => run(() => unvalidate(e.id))}><Undo2 />Rouvrir</Button>}
              {dirty && <Button variant="primary" disabled={pending} onClick={save}>{pending ? <Loader2 className="animate-spin" /> : <Save />}Enregistrer les modifications</Button>}
              {dirty && <Button variant="ghost" onClick={() => setF(initial)}>Annuler les modifications</Button>}
              {e.documents[0] && !locked && <Button variant="secondary" disabled={pending} onClick={() => run(() => analyzeDocuments([e.documents.find((d) => d.isPrimary)?.id ?? e.documents[0].id], true))}><RefreshCw />Relancer l'analyse</Button>}
              {canDelete && <Button variant="ghost" className="ml-auto text-danger" onClick={() => setConfirmDelete(true)} aria-label="Supprimer la dépense"><Trash2 /></Button>}
            </div>
          )}

          {e.reviewIssues && !locked && (
            <ReviewPanel expenseId={e.id} issues={e.reviewIssues} currency={e.currency} total={e.total} date={e.transactionDate} merchant={e.merchantName} categories={categories} canEdit={canEdit}
              onValidate={dirty ? undefined : () => run(() => validateOne(e.id))}
              pendingReason={e.validationStatus === "REVIEW_REQUIRED" || e.validationStatus === "CORRECTION_REQUIRED"
                ? e.decision?.mode === "MANUAL_REVIEW" ? "Mode vérification manuelle : chaque dépense attend votre validation."
                : e.decision?.score != null ? `Score de fiabilité ${e.decision.score}/100, sous le seuil de validation automatique. Jetez un œil aux montants, puis validez.` : null
                : null} />
          )}
          <DecisionPanel t={e.decision} validationStatus={e.validationStatus} />

          {!e.reviewIssues && (failed.length > 0 || e.warnings.length > 0) && !locked && (
            <Card className="border-warning/40 bg-warning-soft/40 p-4">
              <div className="mb-2 flex items-center gap-2 text-sm font-semibold"><AlertTriangle className="size-4 text-warning" />À vérifier</div>
              <ul className="space-y-1 text-sm">
                {failed.map((c) => <li key={c.id} className="flex gap-2"><span className={cn("mt-1.5 size-1.5 shrink-0 rounded-full", c.severity === "error" ? "bg-danger" : "bg-warning")} />{c.message}</li>)}
                {e.warnings.map((w, i) => <li key={i} className="flex gap-2 text-muted"><Bot className="mt-0.5 size-3.5 shrink-0" />{w}</li>)}
              </ul>
              <p className="mt-2 text-[11px] text-muted">Les résultats de l'IA sont des estimations. Les montants et les dates sont contrôlés par des règles déterministes.</p>
            </Card>
          )}

          <Card className="p-5">
            <fieldset disabled={!canEdit} className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2"><Field label={lbl("Fournisseur", "merchantName")}><Input value={(f.merchantName as string) ?? ""} onChange={(ev) => set("merchantName")(ev.target.value)} />{e.merchantId && <Link href={`/suppliers/${e.merchantId}`} className="mt-1 inline-block text-xs text-brand">Voir le fournisseur</Link>}</Field></div>
              <Field label={lbl("Date", "transactionDate")}><Input type="date" value={f.transactionDate as string} disabled={locked} onChange={(ev) => set("transactionDate")(ev.target.value)} /></Field>
              <Field label={lbl("N° de facture / de reçu", "invoiceNumber")}><Input value={(f.invoiceNumber as string) ?? e.receiptNumber ?? ""} onChange={(ev) => set("invoiceNumber")(ev.target.value)} /></Field>
              <Field label={lbl("Description", "description")} className="sm:col-span-2"><Input value={(f.description as string) ?? ""} onChange={(ev) => set("description")(ev.target.value)} /></Field>
            </fieldset>
          </Card>

          <Card className="p-5">
            <h2 className="mb-4 flex items-center gap-2 text-sm font-semibold">Montants {locked && <Badge tone="success"><Lock className="size-3" />Figés à la validation</Badge>}</h2>
            <fieldset disabled={!canEdit || locked} className="grid grid-cols-2 gap-4 sm:grid-cols-3">
              <Field label={lbl("Devise", "currency")}><NativeSelect value={f.currency as string} onChange={(ev) => set("currency")(ev.target.value)}>{CURRENCIES.map((c) => <option key={c.code} value={c.code}>{c.code}</option>)}{!CURRENCIES.some((c) => c.code === f.currency) && <option>{f.currency as string}</option>}</NativeSelect></Field>
              <Field label={lbl("Total", "total")}><Input inputMode="decimal" className="tabular font-semibold" value={f.total as string} onChange={(ev) => set("total")(ev.target.value)} /></Field>
              <Field label="Sous-total"><Input inputMode="decimal" className="tabular" value={(f.subtotal as string) ?? ""} onChange={(ev) => set("subtotal")(ev.target.value)} /></Field>
              <Field label="Taxe"><Input inputMode="decimal" className="tabular" value={(f.taxTotal as string) ?? ""} onChange={(ev) => set("taxTotal")(ev.target.value)} /></Field>
              <Field label="Frais de service"><Input inputMode="decimal" className="tabular" value={(f.serviceCharge as string) ?? ""} onChange={(ev) => set("serviceCharge")(ev.target.value)} /></Field>
              <Field label="Pourboire"><Input inputMode="decimal" className="tabular" value={(f.tip as string) ?? ""} onChange={(ev) => set("tip")(ev.target.value)} /></Field>
            </fieldset>
            {e.currency !== e.baseCurrency || f.currency !== e.baseCurrency ? (
              <div className="mt-5 rounded-xl bg-surface-2 p-4">
                <div className="flex items-baseline justify-between"><span className="text-sm text-muted">Équivalent {e.baseCurrency}</span><span className="text-lg font-semibold tabular">{formatMoney(e.baseAmount, e.baseCurrency)}</span></div>
                <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
                  <dt className="text-muted">Taux</dt><dd className="text-right tabular">{e.fxRate ? `1 ${e.currency} = ${dec(e.fxRate).toDecimalPlaces(6).toString()} ${e.baseCurrency}` : <span className="text-danger">Manquant</span>}</dd>
                  <dt className="text-muted">Date du taux</dt><dd className="text-right tabular">{e.fxRateDate ? formatDate(e.fxRateDate) : "—"}</dd>
                  <dt className="text-muted">Source</dt><dd className="text-right">{e.fxSource ? FX_SOURCE_LABELS[e.fxSource] ?? e.fxSource : "—"}</dd>
                  <dt className="text-muted">Mode</dt><dd className="text-right">{CONVERSION_MODE_LABELS[e.conversionMode] ?? e.conversionMode}</dd>
                </dl>
                {!locked && canEdit && (
                  <div className="mt-3 grid grid-cols-2 gap-3 border-t border-border pt-3">
                    <Field label="Taux manuel" hint={`1 ${f.currency} = ? ${e.baseCurrency}`}><Input inputMode="decimal" className="tabular" placeholder="ex. : 8,4231" value={f.manualRate ?? ""} onChange={(ev) => set("manualRate")(ev.target.value || null)} /></Field>
                    <Field label={`Montant débité (${e.baseCurrency})`} hint="Remplace le taux du marché"><Input inputMode="decimal" className="tabular" value={f.bankDebitAmount ?? ""} onChange={(ev) => set("bankDebitAmount")(ev.target.value || null)} /></Field>
                    <Field label={`Frais bancaires (${e.baseCurrency})`}><Input inputMode="decimal" className="tabular" value={(f.bankFees as string) ?? ""} onChange={(ev) => set("bankFees")(ev.target.value)} /></Field>
                  </div>
                )}
              </div>
            ) : null}
            {e.lineItems.length > 0 && (
              <details className="mt-4 text-sm">
                <summary className="cursor-pointer text-muted">{e.lineItems.length} ligne{e.lineItems.length > 1 ? "s" : ""}</summary>
                <table className="mt-2 w-full text-xs"><tbody className="divide-y divide-border">
                  {e.lineItems.map((l) => <tr key={l.id}><td className="py-1.5">{l.description}</td><td className="py-1.5 text-right tabular text-muted">{l.quantity && `${dec(l.quantity).toString()} ×`} {l.unitPrice}</td><td className="py-1.5 text-right tabular">{l.amount}</td></tr>)}
                </tbody></table>
              </details>
            )}
          </Card>

          <Card className="p-5">
            <h2 className="mb-4 text-sm font-semibold">Classement {e.classificationSource && <Badge className="ml-1" tone={e.classificationSource === "ai" ? "brand" : "neutral"}>{{ ai: "Suggestion de l'IA", rule: "Règle", learned: "Appris de vos corrections", manual: "Manuel" }[e.classificationSource] ?? e.classificationSource}</Badge>}</h2>
            <fieldset disabled={!canEdit} className="grid gap-4 sm:grid-cols-2">
              <Field label="Catégorie"><NativeSelect value={(f.categoryId as string) ?? ""} onChange={(ev) => { set("categoryId")(ev.target.value || null); set("subcategoryId")(null); const c = categories.find((x) => x.id === ev.target.value); if (c?.accountCode && !f.accountCode) set("accountCode")(c.accountCode); }}><option value="">Non catégorisée</option>{parents.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</NativeSelect></Field>
              <Field label="Sous-catégorie"><NativeSelect value={(f.subcategoryId as string) ?? ""} disabled={!subs.length} onChange={(ev) => set("subcategoryId")(ev.target.value || null)}><option value="">—</option>{subs.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</NativeSelect></Field>
              <Field label="Projet"><NativeSelect value={(f.projectId as string) ?? ""} onChange={(ev) => set("projectId")(ev.target.value || null)}><option value="">Aucun</option>{projects.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</NativeSelect></Field>
              <Field label="Centre de coût"><NativeSelect value={(f.costCenterId as string) ?? ""} onChange={(ev) => set("costCenterId")(ev.target.value || null)}><option value="">Aucun</option>{costCenters.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</NativeSelect></Field>
              <Field label="Compte comptable"><Input value={(f.accountCode as string) ?? ""} onChange={(ev) => set("accountCode")(ev.target.value)} placeholder={categories.find((c) => c.id === f.categoryId)?.accountCode ?? ""} /></Field>
              <Field label="Moyen de paiement">
                <NativeSelect value={(f.paymentMethodId as string) ?? ""} onChange={(ev) => {
                  const m = paymentMethods.find((x) => x.id === ev.target.value);
                  set("paymentMethodId")(ev.target.value || null);
                  if (m && m.isCompanyPaid !== f.isCompanyPaid) set("isCompanyPaid")(m.isCompanyPaid);
                }}>
                  <option value="">Non renseigné</option>
                  {[["Mes moyens", false], ["Organisation", true]].map(([g, shared]) => {
                    const list = paymentMethods.filter((m) => m.shared === shared);
                    return list.length ? <optgroup key={g as string} label={g as string}>{list.map((m) => <option key={m.id} value={m.id}>{m.label}{m.last4 ? ` •••• ${m.last4}` : ""}</option>)}</optgroup> : null;
                  })}
                </NativeSelect>
                <p className="mt-1 text-xs text-muted">
                  {f.paymentMethodId && f.paymentMethodId === e.paymentMethodId && e.paymentMethodSource ? `${PM_SOURCE_LABELS[e.paymentMethodSource as PmSource] ?? ""}. ` : ""}
                  <Link href="/settings/payment-methods" className="text-brand">Gérer mes moyens</Link>
                </p>
              </Field>
              <Field label="Type lu sur le reçu"><NativeSelect value={(f.paymentType as string) ?? ""} onChange={(ev) => set("paymentType")(ev.target.value || null)}><option value="">Inconnu</option>{PAYMENT_TYPES.map((p) => <option key={p} value={p}>{PAYMENT_LABELS[p] ?? p}</option>)}</NativeSelect>{e.cardLast4 && <p className="mt-1 text-xs text-muted">Carte •••• {e.cardLast4} sur le reçu</p>}</Field>
              <label className="flex items-center justify-between gap-3 rounded-xl border border-border px-3 py-2.5 text-sm"><span>Dépense personnelle</span><Switch checked={!!f.isPersonal} onCheckedChange={set("isPersonal")} /></label>
              <label className="flex items-center justify-between gap-3 rounded-xl border border-border px-3 py-2.5 text-sm"><span>Payée directement par l'entreprise</span><Switch checked={!!f.isCompanyPaid} onCheckedChange={set("isCompanyPaid")} /></label>
              <Field label="Notes" className="sm:col-span-2"><Textarea value={(f.notes as string) ?? ""} onChange={(ev) => set("notes")(ev.target.value)} /></Field>
              <TagEditor expenseId={e.id} tags={e.tags} disabled={!canEdit} />
            </fieldset>
          </Card>

          <Card className="p-5">
            <h2 className="mb-3 text-sm font-semibold">Remboursement</h2>
            <div className="flex flex-wrap items-center gap-3 text-sm"><ReimbursementBadge status={e.reimbursementStatus} />{dec(e.reimbursedAmount).gt(0) && <span className="tabular text-muted">{formatMoney(e.reimbursedAmount, e.baseCurrency)} remboursés</span>}</div>
            {e.reports.length > 0 ? <ul className="mt-3 space-y-1.5">{e.reports.map((r) => <li key={r.id}><Link href={`/reports/${r.id}`} className="flex items-center gap-2 text-sm hover:text-brand"><FileText className="size-4 text-muted" />RPT-{String(r.number).padStart(5, "0")} · {r.title}<ReportBadge status={r.status} /></Link></li>)}</ul>
              : !e.isPersonal && !e.isCompanyPaid && <p className="mt-2 text-xs text-muted">Pas encore dans une note de frais. <Link href="/reports/new" className="text-brand">Créer une note de frais</Link></p>}
          </Card>

          <Card className="p-5">
            <div className="mb-3 flex items-center justify-between"><h2 className="text-sm font-semibold">Documents</h2>{canEdit && <AddDocument expenseId={e.id} />}</div>
            <ul className="space-y-2">{e.documents.map((d) => <li key={d.id} className="flex items-center gap-3 text-sm"><Paperclip className="size-4 text-muted" /><a href={`/api/documents/${d.id}/file?variant=original`} target="_blank" rel="noopener" className="min-w-0 flex-1 truncate hover:text-brand">{d.filename}</a>{d.isPrimary && <Badge>Principal</Badge>}<span className="text-xs text-muted">{DOCUMENT_SOURCE_LABELS[d.source] ?? d.source.toLowerCase()}</span></li>)}</ul>
          </Card>

          <Card className="p-0">
            <Tabs defaultValue="history">
              <div className="border-b border-border px-4 pt-3 pb-3"><TabsList><TabsTrigger value="history"><History className="mr-1 inline size-3.5" />Historique</TabsTrigger><TabsTrigger value="ai"><Bot className="mr-1 inline size-3.5" />Résultat de l'IA</TabsTrigger><TabsTrigger value="comments"><MessageSquare className="mr-1 inline size-3.5" />Commentaires{e.comments.length > 0 && ` (${e.comments.length})`}</TabsTrigger></TabsList></div>
              <TabsContent value="history" className="p-4">
                <ol className="space-y-3">
                  {e.revisions.map((r) => (
                    <li key={r.id} className="flex gap-3 text-sm">
                      <span className={cn("mt-0.5 grid size-6 shrink-0 place-items-center rounded-full", r.source === "ai" ? "bg-brand-soft text-brand" : "bg-surface-2 text-muted")}>{r.source === "ai" ? <Bot className="size-3.5" /> : <UserPen className="size-3.5" />}</span>
                      <div className="min-w-0 flex-1">
                        <div className="text-xs text-muted">{r.source === "ai" ? "IA" : r.user ?? ({ user: "Utilisateur", rule: "Règle", system: "Système" } as Record<string, string>)[r.source] ?? r.source} · {relativeTime(r.at)}</div>
                        <ul className="mt-0.5">{Object.entries(r.changes).map(([k, v]) => <li key={k} className="truncate"><span className="text-muted">{REVISION_FIELD_LABELS[k] ?? k}</span> {v.from != null && <><span className="line-through decoration-danger/50">{fmtVal(v.from)}</span> → </>}<span>{fmtVal(v.to)}</span></li>)}</ul>
                      </div>
                    </li>
                  ))}
                  {e.documents.flatMap((d) => d.events).slice(0, 10).map((ev, i) => <li key={`ev${i}`} className="flex gap-3 text-xs text-muted"><CircleDashed className="mt-0.5 size-4 shrink-0" />{ev.message ?? ev.type} · {relativeTime(ev.at)}</li>)}
                </ol>
              </TabsContent>
              <TabsContent value="ai" className="p-4">
                {e.aiInitial ? (<>
                  <p className="mb-2 text-xs text-muted">Extraction d'origine par {e.aiInitial.model ?? "l'IA"} · {relativeTime(e.aiInitial.at)}{e.aiInitial.confidence && ` · confiance estimée ${Math.round(Number(e.aiInitial.confidence) * 100)} %`}. Conservée telle quelle pour l'audit ; vos corrections sont enregistrées séparément.</p>
                  <pre className="max-h-96 overflow-auto rounded-xl bg-surface-2 p-3 font-mono text-[11px] leading-relaxed">{JSON.stringify(e.aiInitial.json, null, 2)}</pre>
                </>) : <p className="text-sm text-muted">Cette dépense a été saisie manuellement.</p>}
              </TabsContent>
              <TabsContent value="comments" className="p-4"><Comments expenseId={e.id} comments={e.comments} /></TabsContent>
            </Tabs>
          </Card>
        </div>
      </div>

      <DeleteDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title="Supprimer cette dépense et ses documents ?"
        load={() => previewExpenseDeletion(e.id)}
        pending={pending}
        onConfirm={(ack) => run(() => deleteExpense(e.id, ack), () => router.push("/expenses"))}
      />
    </div>
  );
}

function TagEditor({ expenseId, tags, disabled }: { expenseId: string; tags: string[]; disabled: boolean }) {
  const router = useRouter();
  const [list, setList] = useState(tags);
  const [v, setV] = useState("");
  const commit = async (next: string[]) => { setList(next); const r = await setTags(expenseId, next); if (!r.ok) toast.error(r.error); else router.refresh(); };
  return (
    <div className="sm:col-span-2">
      <span className="mb-1.5 block text-[13px] font-medium">Étiquettes</span>
      <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-border bg-surface px-2 py-1.5">
        {list.map((t) => <span key={t} className="flex items-center gap-1 rounded-full bg-surface-2 px-2 py-0.5 text-xs">{t}{!disabled && <button type="button" onClick={() => commit(list.filter((x) => x !== t))} aria-label={`Retirer ${t}`} className="text-muted">×</button>}</span>)}
        {!disabled && <input value={v} onChange={(ev) => setV(ev.target.value)} onKeyDown={(ev) => { if ((ev.key === "Enter" || ev.key === ",") && v.trim()) { ev.preventDefault(); commit([...new Set([...list, v.trim()])]); setV(""); } }} placeholder="Ajouter une étiquette…" className="min-w-24 flex-1 bg-transparent text-sm outline-none" />}
      </div>
    </div>
  );
}

function Comments({ expenseId, comments }: { expenseId: string; comments: { id: string; user: string; body: string; at: string }[] }) {
  const router = useRouter();
  const [v, setV] = useState("");
  const [pending, start] = useTransition();
  return (
    <div className="space-y-3">
      {comments.length === 0 && <p className="text-sm text-muted">Aucun commentaire pour l'instant.</p>}
      {comments.map((c) => <div key={c.id} className="rounded-xl bg-surface-2 px-3 py-2 text-sm"><div className="text-xs text-muted">{c.user} · {relativeTime(c.at)}</div><p className="whitespace-pre-wrap">{c.body}</p></div>)}
      <form onSubmit={(ev) => { ev.preventDefault(); if (!v.trim()) return; start(async () => { const r = await addComment(expenseId, v); if (r.ok) { setV(""); router.refresh(); } else toast.error(r.error); }); }} className="flex gap-2">
        <Input value={v} onChange={(ev) => setV(ev.target.value)} placeholder="Écrire un commentaire…" />
        <Button disabled={pending || !v.trim()}>Envoyer</Button>
      </form>
    </div>
  );
}

function AddDocument({ expenseId }: { expenseId: string }) {
  const router = useRouter();
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  return (
    <>
      <Button size="sm" variant="secondary" disabled={busy} onClick={() => ref.current?.click()}>{busy ? <Loader2 className="animate-spin" /> : <Paperclip />}Joindre</Button>
      <input ref={ref} type="file" hidden accept="image/*,application/pdf" onChange={async (ev) => {
        const file = ev.target.files?.[0]; ev.target.value = "";
        if (!file) return;
        setBusy(true);
        const fd = new FormData(); fd.set("file", file); fd.set("expenseId", expenseId); fd.set("source", "UPLOAD");
        const r = await fetch("/api/documents", { method: "POST", body: fd });
        setBusy(false);
        if (r.ok) { toast.success("Document joint"); router.refresh(); } else toast.error(((await r.json().catch(() => ({}))) as { error?: string }).error ?? "Échec de l'import");
      }} />
    </>
  );
}
