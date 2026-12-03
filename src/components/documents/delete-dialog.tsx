"use client";
import { useEffect, useState } from "react";
import { AlertTriangle, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { formatBytes } from "@/lib/utils";
import type { ActionResult } from "@/server/api";
import type { DeletionImpact } from "@/server/documents/delete";

const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;

type Props = {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  title: string;
  load: () => Promise<ActionResult<DeletionImpact>>;
  onConfirm: (confirmValidated: boolean) => void;
  pending: boolean;
};

/** Confirmation that loads and lists the real consequences of a deletion before allowing it. */
export function DeleteDialog(props: Props) {
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent title={props.title} description="Vérifiez les conséquences avant de confirmer. Cette action est irréversible.">
        {props.open && <Body {...props} />}
      </DialogContent>
    </Dialog>
  );
}

// Mounted fresh each time the dialog opens, so its state starts empty.
function Body({ onOpenChange, load, onConfirm, pending }: Props) {
  const [impact, setImpact] = useState<DeletionImpact | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ack, setAck] = useState(false);

  useEffect(() => {
    let live = true;
    load().then((r) => {
      if (!live) return;
      if (r.ok && r.data) setImpact(r.data); else setError(r.ok ? "Aperçu indisponible" : r.error);
    });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- load once per opening
  }, []);

  const blocked = !!impact?.blocked.length;
  const needsAck = !!impact?.validated;
  const canDelete = !!impact && !blocked && (!needsAck || ack) && !pending;

  return (
    <>
        {!impact && !error && <p className="flex items-center gap-2 text-sm text-muted"><Loader2 className="size-4 animate-spin" />Calcul des conséquences…</p>}
        {error && <p className="rounded-xl bg-danger-soft p-3 text-sm text-danger">{error}</p>}
        {impact && (
          <div className="space-y-3 text-sm">
            <ul className="list-disc space-y-1 pl-5">
              <li>{plural(impact.documents, "document supprimé", "documents supprimés")} et {plural(impact.files, "fichier effacé", "fichiers effacés")} du stockage ({formatBytes(impact.bytes)} libérés sur votre quota).</li>
              {impact.expenses > 0
                ? <li>{plural(impact.expenses, "dépense retirée", "dépenses retirées")} de toutes les listes, totaux, statistiques, analyses et exports.</li>
                : <li>Aucune dépense supprimée (page secondaire : la dépense est conservée).</li>}
              {impact.reports.map((r) => <li key={r.ref}>Retirée de la note de frais {r.ref} « {r.title} » ({r.status}) — total recalculé.</li>)}
              {impact.duplicates > 0 && <li>{plural(impact.duplicates, "suspicion de doublon close", "suspicions de doublon closes")} — l’autre dépense repasse « à vérifier ».</li>}
              <li className="text-muted">Le journal d’audit conserve une trace de la suppression. Les sauvegardes serveur gardent les fichiers jusqu’à leur expiration (14 jours).</li>
            </ul>
            {blocked && (
              <div className="flex gap-2 rounded-xl border border-danger/30 bg-danger-soft p-3 text-danger">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                <p>Suppression impossible : {impact.blocked.map((r) => `${r.ref} « ${r.title} » (${r.status})`).join(", ")}. Une note de frais soumise, approuvée ou payée ne peut pas être modifiée — demandez d’abord son refus.</p>
              </div>
            )}
            {needsAck && !blocked && (
              <label className="flex cursor-pointer gap-2 rounded-xl border border-warning/30 bg-warning-soft p-3">
                <input type="checkbox" className="mt-0.5 size-4 accent-[var(--brand)]" checked={ack} onChange={(e) => setAck(e.target.checked)} />
                <span>{plural(impact.validated, "dépense validée", "dépenses validées")} {impact.validated > 1 ? "seront supprimées" : "sera supprimée"}. Je confirme {impact.validated > 1 ? "que ces justificatifs ne sont plus nécessaires" : "que ce justificatif n’est plus nécessaire"} (comptabilité, obligations de conservation).</span>
              </label>
            )}
          </div>
        )}
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => onOpenChange(false)}>Annuler</Button>
          <Button variant="danger" disabled={!canDelete} onClick={() => onConfirm(ack)}>{pending ? <Loader2 className="animate-spin" /> : null}Supprimer définitivement</Button>
        </div>
    </>
  );
}
