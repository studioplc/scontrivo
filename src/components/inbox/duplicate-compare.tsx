"use client";
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, FileText, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { AnalysisBadge } from "@/components/ui/status";
import { Money } from "@/components/ui/misc";
import { resolveDuplicate } from "@/server/inbox-actions";
import { formatDate } from "@/lib/utils";
import type { AnalysisStatus } from "@/generated/prisma/enums";

type Item = { id: string; number: number; merchant: string | null; date: string; total: string; currency: string; invoiceNumber: string | null; status: AnalysisStatus; category: string | null; owner: string; createdAt: string; docId: string | null; docMime: string | null; sha: string | null };

export function DuplicateCompare({ candidateId, items, resolved }: { candidateId: string; items: Item[]; resolved: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const go = (res: "CONFIRMED_DUPLICATE" | "KEPT_BOTH", remove?: string) =>
    start(async () => {
      const r = await resolveDuplicate(candidateId, res, remove);
      if (!r.ok) { toast.error(r.error); return; }
      toast.success(r.message);
      router.push("/inbox");
    });
  const same = (k: keyof Item) => items[0][k] === items[1][k];
  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-2">
        {items.map((e) => (
          <Card key={e.id} className="overflow-hidden">
            <div className="aspect-[3/4] max-h-[520px] w-full bg-surface-2">
              {e.docId ? (e.docMime === "application/pdf" ? <iframe title="Document" src={`/api/documents/${e.docId}/file?variant=original`} className="size-full" /> : <img src={`/api/documents/${e.docId}/file`} alt="Justificatif" className="size-full object-contain" />) : <FileText className="m-auto mt-32 size-10 text-muted" />}
            </div>
            <dl className="grid grid-cols-[110px_1fr] gap-x-3 gap-y-2 p-4 text-sm">
              <dt className="text-muted">Dépense</dt><dd className="tabular">EXP-{String(e.number).padStart(6, "0")} <AnalysisBadge status={e.status} /></dd>
              <Row label="Fournisseur" v={e.merchant ?? "—"} hl={!same("merchant")} />
              <Row label="Date" v={formatDate(e.date)} hl={!same("date")} />
              <dt className="text-muted">Montant</dt><dd className={!same("total") ? "rounded bg-warning-soft px-1" : ""}><Money value={e.total} currency={e.currency} align="left" /></dd>
              <Row label="N° de facture" v={e.invoiceNumber ?? "—"} hl={!same("invoiceNumber")} />
              <Row label="Catégorie" v={e.category ?? "—"} hl={!same("category")} />
              <Row label="Soumis par" v={e.owner} hl={false} />
              <Row label="Empreinte du fichier" v={e.sha ? e.sha.slice(0, 12) + "…" : "—"} hl={!same("sha")} />
            </dl>
            {!resolved && (
              <div className="border-t border-border p-3">
                <Button variant="secondary" className="w-full text-danger" disabled={pending || e.status === "VALIDATED"} onClick={() => go("CONFIRMED_DUPLICATE", e.id)}><Trash2 />Écarter celui-ci (doublon)</Button>
              </div>
            )}
          </Card>
        ))}
      </div>
      {!resolved ? (
        <div className="flex justify-center"><Button disabled={pending} onClick={() => go("KEPT_BOTH")}><Check />Pas un doublon — conserver les deux</Button></div>
      ) : <p className="text-center text-sm text-muted">Cette comparaison a été traitée.</p>}
    </div>
  );
}

function Row({ label, v, hl }: { label: string; v: string; hl: boolean }) {
  return (<><dt className="text-muted">{label}</dt><dd className={hl ? "rounded bg-warning-soft px-1" : ""}>{v}</dd></>);
}
