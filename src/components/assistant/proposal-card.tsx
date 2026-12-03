"use client";
import { useState, useTransition } from "react";
import Link from "next/link";
import { FileText, Check } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { formatMoney } from "@/lib/money";
import { formatDate } from "@/lib/utils";
import { confirmReportProposal } from "@/app/(app)/assistant/actions";

export type ProposalView = { kind: "create_report"; title: string; expenseIds: string[]; total: string; currency: string; count: number; periodStart: string | null; periodEnd: string | null };

export function ProposalCard({ proposal }: { proposal: ProposalView }) {
  const [pending, start] = useTransition();
  const [done, setDone] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState(false);
  if (dismissed) return null;
  return (
    <div className="mt-2 rounded-lg border border-dashed bg-muted/30 p-3 text-sm">
      <div className="flex items-center gap-2 font-medium"><FileText className="size-4" /> Action proposée — créer un brouillon de note de frais</div>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-muted-foreground">
        <dt>Titre</dt><dd className="text-foreground">{proposal.title}</dd>
        <dt>Dépenses</dt><dd className="text-foreground">{proposal.count}</dd>
        <dt>Total</dt><dd className="text-foreground tabular-nums">{formatMoney(proposal.total, proposal.currency)}</dd>
        {proposal.periodStart && <><dt>Période</dt><dd className="text-foreground">{formatDate(proposal.periodStart)} → {proposal.periodEnd ? formatDate(proposal.periodEnd) : "—"}</dd></>}
      </dl>
      <p className="mt-2 text-xs text-muted-foreground">Rien n’est créé sans votre confirmation. Les dépenses déjà incluses dans une note de frais sont ignorées.</p>
      <div className="mt-3 flex gap-2">
        {done ? (
          <Button asChild size="sm"><Link href={`/reports/${done}`}><Check className="size-4" /> Ouvrir le brouillon</Link></Button>
        ) : (
          <>
            <Button size="sm" disabled={pending} onClick={() => start(async () => {
              const r = await confirmReportProposal({ title: proposal.title, expenseIds: proposal.expenseIds });
              if (r.ok && r.data) { setDone(r.data.id); toast.success(r.data.skipped ? `Brouillon créé (${r.data.skipped} ignorée${r.data.skipped > 1 ? "s" : ""})` : "Brouillon de note de frais créé"); }
              else if (!r.ok) toast.error(r.error);
            })}>{pending ? "Création…" : "Confirmer et créer le brouillon"}</Button>
            <Button size="sm" variant="ghost" disabled={pending} onClick={() => setDismissed(true)}>Ignorer</Button>
          </>
        )}
      </div>
    </div>
  );
}
