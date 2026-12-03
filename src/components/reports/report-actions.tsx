"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, ChevronDown, Download, FileSpreadsheet, FileText, Mail, RotateCcw, Send, Trash2, Undo2, Wallet, X, Eye } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Dropdown, DropdownContent, DropdownItem, DropdownSeparator, DropdownTrigger } from "@/components/ui/dropdown";
import { Field, Input, Textarea } from "@/components/ui/input";
import { deleteReportAction, emailReportAction, recordPaymentAction, transitionAction } from "@/app/(app)/reports/actions";
import { formatMoney } from "@/lib/money";
import type { ReportStatus } from "@/generated/prisma/enums";

type NoteKind = "reject" | "request_correction" | null;

export function ReportActions(p: { reportId: string; status: ReportStatus; isOwner: boolean; canApprove: boolean; canPay: boolean; outstanding: string; currency: string; itemCount: number; emailConfigured: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [noteKind, setNoteKind] = useState<NoteKind>(null);
  const [note, setNote] = useState("");
  const [payOpen, setPayOpen] = useState(false);
  const [emailOpen, setEmailOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const run = (fn: () => Promise<{ ok: boolean; error?: string; message?: string }>, after?: () => void) =>
    start(async () => {
      const r = await fn();
      if (!r.ok) { toast.error((r as { error: string }).error); return; }
      if (r.message) toast.success(r.message);
      after?.();
      router.refresh();
    });

  const awaiting = p.status === "SUBMITTED" || p.status === "UNDER_REVIEW";
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Dropdown>
        <DropdownTrigger asChild><Button variant="secondary"><Download />Exporter<ChevronDown className="text-muted" /></Button></DropdownTrigger>
        <DropdownContent className="w-64">
          <DropdownItem asChild><a href={`/api/reports/${p.reportId}/pdf`}><FileText />PDF avec justificatifs en annexe</a></DropdownItem>
          <DropdownItem asChild><a href={`/api/reports/${p.reportId}/pdf?receipts=0`}><FileText />PDF récapitulatif seul</a></DropdownItem>
          <DropdownItem asChild><a href={`/api/reports/${p.reportId}/xlsx`}><FileSpreadsheet />Excel (.xlsx)</a></DropdownItem>
          <DropdownSeparator />
          <DropdownItem onSelect={() => setEmailOpen(true)}><Mail />Envoyer par e-mail…</DropdownItem>
        </DropdownContent>
      </Dropdown>

      {p.status === "DRAFT" && p.isOwner && (
        <>
          <Button variant="ghost" onClick={() => setConfirmDelete(true)} aria-label="Supprimer le brouillon"><Trash2 /></Button>
          <Button disabled={pending || p.itemCount === 0} onClick={() => run(() => transitionAction(p.reportId, "submit"))}><Send />Soumettre pour approbation</Button>
        </>
      )}
      {p.status === "SUBMITTED" && p.canApprove && <Button variant="secondary" disabled={pending} onClick={() => run(() => transitionAction(p.reportId, "start_review"))}><Eye />Commencer la validation</Button>}
      {awaiting && p.canApprove && (
        <>
          <Button variant="secondary" disabled={pending} onClick={() => setNoteKind("request_correction")}><Undo2 />Demander des modifications</Button>
          <Button variant="secondary" disabled={pending} onClick={() => setNoteKind("reject")} className="text-danger"><X />Refuser</Button>
          <Button variant="success" disabled={pending} onClick={() => run(() => transitionAction(p.reportId, "approve"))}><Check />Approuver</Button>
        </>
      )}
      {p.status === "APPROVED" && p.canPay && (
        <>
          <Button variant="secondary" disabled={pending} onClick={() => setPayOpen(true)}><Wallet />Enregistrer un paiement</Button>
          <Button variant="success" disabled={pending} onClick={() => run(() => transitionAction(p.reportId, "mark_paid"))}><Check />Marquer comme entièrement payée</Button>
        </>
      )}
      {p.status === "REJECTED" && p.isOwner && <Button variant="secondary" disabled={pending} onClick={() => run(() => transitionAction(p.reportId, "reopen"))}><RotateCcw />Rouvrir en brouillon</Button>}

      <Dialog open={!!noteKind} onOpenChange={(o) => !o && setNoteKind(null)}>
        <DialogContent title={noteKind === "reject" ? "Refuser la note de frais" : "Demander des modifications"} description={noteKind === "reject" ? "Le collaborateur verra ce motif. Les dépenses redeviennent disponibles pour une autre note de frais." : "La note de frais repasse en brouillon pour que le collaborateur puisse la corriger."}>
          <Field label={noteKind === "reject" ? "Motif (obligatoire)" : "Que faut-il modifier ? (obligatoire)"}>
            <Textarea value={note} onChange={(e) => setNote(e.target.value)} autoFocus maxLength={1000} />
          </Field>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setNoteKind(null)}>Annuler</Button>
            <Button variant={noteKind === "reject" ? "danger" : "primary"} disabled={pending || !note.trim()} onClick={() => run(() => transitionAction(p.reportId, noteKind!, note), () => { setNoteKind(null); setNote(""); })}>
              {noteKind === "reject" ? "Refuser la note de frais" : "Renvoyer"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <PaymentDialog open={payOpen} onOpenChange={setPayOpen} outstanding={p.outstanding} currency={p.currency} pending={pending} onSubmit={(v) => run(() => recordPaymentAction(p.reportId, v), () => setPayOpen(false))} />

      <Dialog open={emailOpen} onOpenChange={setEmailOpen}>
        <DialogContent title="Envoyer la note de frais par e-mail" description="Le PDF avec les justificatifs est joint. Rien n’est envoyé tant que vous n’avez pas cliqué sur Envoyer.">
          {p.emailConfigured ? (
            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                run(() => emailReportAction(p.reportId, String(f.get("to")), String(f.get("message") ?? "")), () => setEmailOpen(false));
              }}
            >
              <Field label="Destinataire"><Input name="to" type="email" required autoFocus placeholder="comptabilite@entreprise.fr" /></Field>
              <Field label="Message"><Textarea name="message" maxLength={2000} /></Field>
              <div className="flex justify-end"><Button disabled={pending}><Send />Envoyer</Button></div>
            </form>
          ) : (
            <p className="text-sm text-muted">L’envoi d’e-mails n’est pas configuré sur ce serveur. Un administrateur peut définir <code className="rounded bg-surface-2 px-1">SMTP_URL</code>. Vous pouvez télécharger le PDF et l’envoyer vous-même.</p>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <DialogContent title="Supprimer ce brouillon ?" description="Les dépenses sont conservées et redeviennent disponibles pour d’autres notes de frais. Cette action est irréversible.">
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setConfirmDelete(false)}>Annuler</Button>
            <Button variant="danger" disabled={pending} onClick={() => start(async () => { const r = await deleteReportAction(p.reportId); if (!r.ok) { toast.error(r.error); return; } toast.success("Brouillon supprimé"); router.push("/reports"); })}>Supprimer le brouillon</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function PaymentDialog({ open, onOpenChange, outstanding, currency, pending, onSubmit }: { open: boolean; onOpenChange: (o: boolean) => void; outstanding: string; currency: string; pending: boolean; onSubmit: (v: { amount: string; paidAt: string; reference: string | null }) => void }) {
  const today = new Date().toISOString().slice(0, 10);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="Enregistrer un remboursement" description={`Restant dû : ${formatMoney(outstanding, currency)}. Les paiements partiels sont acceptés.`}>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            onSubmit({ amount: String(f.get("amount")).replace(/[\s\u00a0\u202f]/g, "").replace(/,(?=\d{1,4}$)/, ".").replace(/,/g, ""), paidAt: String(f.get("paidAt")), reference: String(f.get("reference") || "") || null });
          }}
        >
          <div className="grid grid-cols-2 gap-3">
            <Field label={`Montant (${currency})`}><Input name="amount" inputMode="decimal" defaultValue={outstanding.replace(".", ",")} required className="tabular" /></Field>
            <Field label="Date du paiement"><Input name="paidAt" type="date" defaultValue={today} max={today} required /></Field>
          </div>
          <Field label="Référence" hint="Référence du virement, lot de paie… (facultatif)"><Input name="reference" maxLength={120} /></Field>
          <div className="flex justify-end"><Button disabled={pending}><Wallet />Enregistrer le paiement</Button></div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
