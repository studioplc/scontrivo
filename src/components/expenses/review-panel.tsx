"use client";
import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AlertOctagon, AlertTriangle, Check, ChevronDown, Copy, Gauge, Info, Loader2, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, NativeSelect } from "@/components/ui/input";
import { resolveIssue, type IssueFix } from "@/server/automation/actions";
import { CURRENCIES } from "@/lib/money";
import { cn, formatDate } from "@/lib/utils";

export type ReviewIssue = {
  code: string; field: string; severity: "blocking" | "significant" | "minor" | "info"; resolution?: "review" | "correction";
  title: string; message: string; options?: { label: string; value: string }[]; duplicateExpenseId?: string; duplicateCandidateId?: string;
};
export type DecisionTrace = {
  decision: string | null; score: number | null; mode: string | null; engine: string | null; model: string | null; promptVersion: string | null; at: string;
  breakdown: { criterion: string; label: string; weight: number; earned: number; applicable: boolean; note: string }[];
};

const SEVERITY = {
  blocking: { icon: AlertOctagon, tone: "border-danger/40 bg-danger-soft/40", dot: "text-danger", label: "Bloquant" },
  significant: { icon: AlertTriangle, tone: "border-warning/40 bg-warning-soft/40", dot: "text-warning", label: "À confirmer" },
  minor: { icon: Info, tone: "border-border bg-surface-2/60", dot: "text-muted", label: "Alerte mineure" },
  info: { icon: Info, tone: "border-border", dot: "text-muted", label: "Information" },
} as const;

const DECISION_LABEL: Record<string, string> = { AUTO_VALIDATED: "Validée automatiquement", REVIEW_REQUIRED: "Vérification nécessaire", CORRECTION_REQUIRED: "Correction nécessaire", DUPLICATE_DETECTED: "Doublon détecté" };
const MODE_LABEL: Record<string, string> = { AUTOPILOT: "Autopilot", SMART_REVIEW: "Vérification intelligente", MANUAL_REVIEW: "Vérification manuelle" };

/**
 * Targeted review: one card per open issue, each with the smallest action that resolves it
 * (pick a currency, pick the right total, keep both duplicates…). After each answer the engine re-runs;
 * when nothing is left the expense is validated — no need to re-read the whole form.
 */
export function ReviewPanel({ expenseId, issues, currency, total, date, merchant, categories, canEdit, pendingReason, onValidate }: {
  expenseId: string; issues: ReviewIssue[]; currency: string; total: string; date: string; merchant: string | null;
  categories: { id: string; name: string; parentId: string | null }[]; canEdit: boolean;
  /** Why a human is needed when no specific issue is open (manual mode, score just under the threshold). */
  pendingReason?: string | null; onValidate?: () => void;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState<string | null>(null);
  const open = issues.filter((i) => i.severity !== "info");
  const notes = issues.filter((i) => i.severity === "info");
  if (!open.length && !notes.length && !pendingReason) return null;

  const apply = (code: string, fix: IssueFix) => {
    setBusy(code);
    start(async () => {
      const r = await resolveIssue(expenseId, fix);
      setBusy(null);
      if (!r.ok) { toast.error(r.error); return; }
      const d = r.data;
      if (d?.decision === "AUTO_VALIDATED") toast.success("Dépense validée", { description: "Tout est en ordre." });
      else if (d?.decision === "DUPLICATE_DETECTED") toast.success("Marquée comme doublon", { description: "Elle est écartée de vos dépenses ; le justificatif reste consultable." });
      else toast.success("Enregistré", { description: d?.remaining ? `Encore ${d.remaining} point${d.remaining > 1 ? "s" : ""} à vérifier.` : undefined });
      router.refresh();
    });
  };

  return (
    <div className="space-y-2.5">
      {open.length > 0 && (
        <div className="flex items-center gap-2 text-sm font-semibold">
          <AlertTriangle className="size-4 text-warning" />
          {open.length === 1 ? "1 point à vérifier" : `${open.length} points à vérifier`}
          <span className="font-normal text-muted">— le reste a été contrôlé automatiquement</span>
        </div>
      )}
      {open.map((i) => (
        <IssueCard key={i.code} i={i} busy={pending && busy === i.code} disabled={!canEdit || pending} onFix={(fix) => apply(i.code, fix)}
          ctx={{ currency, total, date, merchant, categories }} />
      ))}
      {!open.length && pendingReason && (
        <Card className="flex flex-col gap-3 border-brand/30 bg-brand-soft/30 p-3.5 sm:flex-row sm:items-center">
          <Gauge className="size-4 shrink-0 text-brand" />
          <div className="flex-1"><div className="text-sm font-medium">Confirmation rapide</div><p className="text-[13px] text-muted">{pendingReason}</p></div>
          {canEdit && onValidate && <Button size="sm" onClick={onValidate}><Check />Tout est correct — valider</Button>}
        </Card>
      )}
      {notes.length > 0 && (
        <ul className="space-y-1 px-1 text-xs text-muted">{notes.map((n) => <li key={n.code} className="flex gap-1.5"><Info className="mt-0.5 size-3 shrink-0" />{n.message}</li>)}</ul>
      )}
    </div>
  );
}

function IssueCard({ i, busy, disabled, onFix, ctx }: {
  i: ReviewIssue; busy: boolean; disabled: boolean; onFix: (fix: IssueFix) => void;
  ctx: { currency: string; total: string; date: string; merchant: string | null; categories: { id: string; name: string; parentId: string | null }[] };
}) {
  const sev = SEVERITY[i.severity];
  const [text, setText] = useState(i.field === "total" ? ctx.total : i.field === "date" ? ctx.date : i.field === "merchant" ? ctx.merchant ?? "" : "");
  const [cur, setCur] = useState(ctx.currency);
  const [cat, setCat] = useState("");
  const [rate, setRate] = useState("");
  const [debit, setDebit] = useState("");
  const ack = <Button size="sm" variant="secondary" disabled={disabled} onClick={() => onFix({ kind: "ack", code: i.code })}><Check />C’est correct</Button>;

  let body: React.ReactNode = null;
  if (i.field === "currency") {
    const opts = i.options?.length ? i.options : [{ label: ctx.currency, value: ctx.currency }];
    body = (
      <div className="flex flex-wrap items-center gap-1.5">
        {opts.map((o) => <Button key={o.value} size="sm" variant={o.value === ctx.currency ? "primary" : "secondary"} disabled={disabled} onClick={() => onFix({ kind: "currency", value: o.value })}>{o.label}</Button>)}
        <NativeSelect value={cur} onChange={(e) => setCur(e.target.value)} className="h-8 w-24 text-xs" aria-label="Autre devise">{CURRENCIES.map((c) => <option key={c.code}>{c.code}</option>)}</NativeSelect>
        {!opts.some((o) => o.value === cur) && <Button size="sm" variant="secondary" disabled={disabled} onClick={() => onFix({ kind: "currency", value: cur })}>Choisir {cur}</Button>}
      </div>
    );
  } else if (i.field === "total") {
    body = (
      <div className="flex flex-wrap items-center gap-1.5">
        {i.options?.map((o) => <Button key={o.value} size="sm" variant={o.value === ctx.total ? "primary" : "secondary"} disabled={disabled} onClick={() => onFix({ kind: "total", value: o.value })}>{o.label} {ctx.currency}</Button>)}
        <Input inputMode="decimal" value={text} onChange={(e) => setText(e.target.value)} className="h-8 w-28 tabular text-sm" aria-label="Montant total" />
        <Button size="sm" disabled={disabled || !text} onClick={() => onFix({ kind: "total", value: text })}>Confirmer ce total</Button>
        {i.severity !== "blocking" && i.code !== "total_uncertain" && ack}
      </div>
    );
  } else if (i.field === "date" && (i.code === "date_missing" || i.code === "date_uncertain" || i.code === "date_future")) {
    body = (
      <div className="flex flex-wrap items-center gap-1.5">
        <Input type="date" value={text} onChange={(e) => setText(e.target.value)} className="h-8 w-40 text-sm" aria-label="Date de la transaction" />
        <Button size="sm" disabled={disabled || !text} onClick={() => onFix({ kind: "date", value: text })}>Confirmer la date</Button>
      </div>
    );
  } else if (i.field === "merchant" && i.code === "merchant_missing") {
    body = (
      <div className="flex flex-wrap items-center gap-1.5">
        <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="Nom du fournisseur" className="h-8 w-56 text-sm" />
        <Button size="sm" disabled={disabled || !text.trim()} onClick={() => onFix({ kind: "merchant", value: text })}>Enregistrer</Button>
      </div>
    );
  } else if (i.code === "category_missing") {
    body = (
      <div className="flex flex-wrap items-center gap-1.5">
        <NativeSelect value={cat} onChange={(e) => setCat(e.target.value)} className="h-8 w-56 text-sm"><option value="">Choisir une catégorie</option>{ctx.categories.filter((c) => !c.parentId).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</NativeSelect>
        <Button size="sm" disabled={disabled || !cat} onClick={() => onFix({ kind: "category", value: cat })}>Classer</Button>
        {ack}
      </div>
    );
  } else if (i.code === "fx_missing") {
    body = (
      <div className="flex flex-wrap items-center gap-1.5">
        <Input inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} placeholder="Taux (ex. 8,42)" className="h-8 w-32 tabular text-sm" />
        <span className="text-xs text-muted">ou montant débité</span>
        <Input inputMode="decimal" value={debit} onChange={(e) => setDebit(e.target.value)} placeholder="Montant" className="h-8 w-28 tabular text-sm" />
        <Button size="sm" disabled={disabled || (!rate && !debit)} onClick={() => onFix({ kind: "rate", manualRate: rate || null, bankDebitAmount: debit || null })}>Appliquer</Button>
      </div>
    );
  } else if (i.code === "duplicate_probable" && i.duplicateCandidateId) {
    body = (
      <div className="flex flex-wrap items-center gap-1.5">
        <Button size="sm" variant="secondary" asChild><Link href={`/inbox/duplicates/${i.duplicateCandidateId}`}><Copy />Comparer</Link></Button>
        <Button size="sm" variant="secondary" disabled={disabled} onClick={() => onFix({ kind: "keep_duplicate", candidateId: i.duplicateCandidateId! })}>Conserver les deux</Button>
        <Button size="sm" variant="ghost" className="text-danger" disabled={disabled} onClick={() => onFix({ kind: "mark_duplicate", candidateId: i.duplicateCandidateId! })}>Marquer comme doublon</Button>
      </div>
    );
  } else if (i.code === "multiple_transactions") {
    body = <div className="flex flex-wrap items-center gap-1.5"><Button size="sm" variant="secondary" disabled={disabled} onClick={() => onFix({ kind: "ack", code: i.code })}><Check />Une seule transaction</Button></div>;
  } else if (i.code === "illegible") {
    body = <p className="text-xs text-muted">Reprenez la photo, ou confirmez le total ci-dessous pour poursuivre.</p>;
  } else if (i.severity !== "blocking") {
    body = <div className="flex flex-wrap items-center gap-1.5">{ack}</div>;
  }

  return (
    <Card className={cn("p-3.5", sev.tone)}>
      <div className="flex items-start gap-2.5">
        <sev.icon className={cn("mt-0.5 size-4 shrink-0", sev.dot)} />
        <div className="min-w-0 flex-1 space-y-2">
          <div>
            <div className="flex flex-wrap items-center gap-x-2 text-sm font-medium">{i.title}<span className={cn("text-[11px] font-normal", sev.dot)}>{sev.label}</span>{busy && <Loader2 className="size-3.5 animate-spin text-muted" />}</div>
            <p className="text-[13px] text-muted">{i.message}</p>
          </div>
          {body}
        </div>
      </div>
    </Card>
  );
}

export function DecisionPanel({ t, validationStatus }: { t: DecisionTrace | null; validationStatus: string }) {
  const [openBreakdown, setOpen] = useState(false);
  if (!t || t.score == null) return null;
  const auto = validationStatus === "AUTO_VALIDATED";
  return (
    <Card className="p-4">
      <button className="flex w-full items-center gap-3 text-left" onClick={() => setOpen((o) => !o)} aria-expanded={openBreakdown}>
        <span className={cn("grid size-10 shrink-0 place-items-center rounded-xl text-sm font-semibold tabular", t.score >= 95 ? "bg-success-soft text-success" : t.score >= 75 ? "bg-warning-soft text-warning" : "bg-danger-soft text-danger")}>{t.score}</span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5 text-sm font-semibold">{auto && <Zap className="size-3.5 text-success" />}Décision de l’automatisation</span>
          <span className="block truncate text-xs text-muted">{auto ? "Validée automatiquement" : validationStatus === "MANUALLY_VALIDATED" ? "Validée après vérification" : DECISION_LABEL[t.decision ?? ""] ?? "—"} · {MODE_LABEL[t.mode ?? ""] ?? "—"} · {formatDate(t.at)}</span>
        </span>
        <ChevronDown className={cn("size-4 text-muted transition", openBreakdown && "rotate-180")} />
      </button>
      {openBreakdown && (
        <div className="mt-3 space-y-3 border-t border-border pt-3">
          <ul className="space-y-1.5">
            {t.breakdown.map((l) => (
              <li key={l.criterion} className={cn("grid grid-cols-[1fr_auto] gap-x-3 text-xs", !l.applicable && "opacity-50")}>
                <span><span className="font-medium text-fg">{l.label}</span> <span className="text-muted">— {l.note}</span></span>
                <span className="tabular text-muted">{l.applicable ? `${Math.round(l.earned * 10) / 10}/${l.weight}` : "n/a"}</span>
              </li>
            ))}
          </ul>
          <p className="flex items-start gap-1.5 text-[11px] text-muted"><Gauge className="mt-0.5 size-3 shrink-0" />Score de fiabilité interne (0–100) calculé par des contrôles déterministes : ce n’est pas une probabilité garantie. Une donnée absente rapporte 0 point ; un critère sans objet est exclu du calcul.</p>
          <p className="text-[11px] text-muted">Moteur {t.engine ?? "—"} · modèle {t.model ?? "—"} · prompt {t.promptVersion ?? "—"}</p>
        </div>
      )}
    </Card>
  );
}
