"use client";
import { useState } from "react";
import { Download, FileText, Maximize2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { DocumentViewer, type ViewerDoc } from "./document-viewer";
import { DOCUMENT_SOURCE_LABELS } from "./labels";
import { cn, formatBytes } from "@/lib/utils";

type Doc = ViewerDoc & { source: string; hasThumb?: boolean };

/**
 * Compact receipt preview for the expense page: a thumbnail (click → full viewer with zoom/rotate in a dialog),
 * the attached documents and their actions. Replaces the half-page viewer that was mostly empty space.
 */
export function ReceiptCard({ docs, action }: { docs: Doc[]; action?: React.ReactNode }) {
  const [i, setI] = useState(0);
  const [open, setOpen] = useState(false);
  const d = docs[i] ?? docs[0];
  const file = (variant: string) => (d ? `/api/documents/${d.id}/file?variant=${variant}` : "");
  const preview = !d ? null : d.mimeType.startsWith("image/") ? file(d.hasOptimized ? "optimized" : "original") : d.hasThumb ? file("thumb") : null;

  return (
    <Card className="overflow-hidden p-0">
      <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-2.5">
        <h2 className="text-sm font-semibold">Justificatif{docs.length > 1 ? "s" : ""}</h2>
        {action}
      </div>

      {d ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="group relative block h-56 w-full bg-surface-2 bg-[radial-gradient(var(--border)_1px,transparent_1px)] [background-size:14px_14px] sm:h-64 lg:h-72"
          aria-label={`Agrandir ${d.filename}`}
        >
          {preview ? (
            <img src={preview} alt={`Justificatif ${d.filename}`} className="mx-auto h-full max-w-full object-contain p-3 drop-shadow-md" />
          ) : (
            <span className="flex h-full flex-col items-center justify-center gap-2 text-sm text-muted"><FileText className="size-10 text-subtle" />{d.mimeType === "application/pdf" ? "Document PDF" : "Aperçu indisponible"}</span>
          )}
          <span className="absolute right-2.5 bottom-2.5 inline-flex items-center gap-1.5 rounded-full bg-ink/75 px-2.5 py-1 text-xs font-medium text-white opacity-90 transition group-hover:opacity-100">
            <Maximize2 className="size-3.5" />Agrandir
          </span>
        </button>
      ) : (
        <div className="flex h-40 flex-col items-center justify-center gap-2 text-sm text-muted"><FileText className="size-8 text-subtle" />Aucun justificatif joint</div>
      )}

      {docs.length > 0 && (
        <ul className="divide-y divide-border border-t border-border">
          {docs.map((doc, k) => (
            <li key={doc.id} className={cn("flex items-center gap-2 px-4 py-2", k === i && docs.length > 1 && "bg-surface-2/60")}>
              <button type="button" onClick={() => setI(k)} className="min-w-0 flex-1 text-left">
                <span className="block truncate text-[13px] font-medium">{doc.filename}</span>
                <span className="block truncate text-[11px] text-muted">{DOCUMENT_SOURCE_LABELS[doc.source] ?? doc.source.toLowerCase()} · {formatBytes(doc.size)}{doc.pageCount > 1 ? ` · ${doc.pageCount} pages` : ""}</span>
              </button>
              {doc.isPrimary && docs.length > 1 && <Badge>Principal</Badge>}
              <Button size="icon-sm" variant="ghost" asChild><a href={`/api/documents/${doc.id}/file?variant=original&download=1`} aria-label={`Télécharger ${doc.filename}`}><Download /></a></Button>
            </li>
          ))}
        </ul>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent title={d?.filename ?? "Justificatif"} className="sm:w-[min(1100px,96vw)]">
          <div className="h-[72dvh] sm:h-[78dvh]">
            <DocumentViewer docs={docs} initialIndex={i} />
          </div>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
