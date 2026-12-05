"use client";
import { useState } from "react";
import { Download, FileText, Minus, Plus, RotateCw, ChevronLeft, ChevronRight, SplitSquareHorizontal, Maximize2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatBytes, cn } from "@/lib/utils";

export type ViewerDoc = { id: string; isPrimary: boolean; filename: string; mimeType: string; size: number; sha256: string; hasOptimized: boolean; pageCount: number };

export function DocumentViewer({ docs, initialIndex = 0 }: { docs: ViewerDoc[]; initialIndex?: number }) {
  const [i, setI] = useState(initialIndex);
  const [zoom, setZoom] = useState(1);
  const [rot, setRot] = useState(0);
  const [compare, setCompare] = useState(false);
  const d = docs[i];
  if (!d) return <div className="grid h-full min-h-[320px] place-items-center rounded-2xl border border-dashed border-border bg-surface text-sm text-muted"><div className="text-center"><FileText className="mx-auto mb-2 size-8 text-subtle" />Aucun justificatif joint</div></div>;
  const isPdf = d.mimeType === "application/pdf";
  const isImage = d.mimeType.startsWith("image/");
  const src = (variant: string) => `/api/documents/${d.id}/file?variant=${variant}`;
  return (
    <div className="flex h-full flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-card">
      <div className="flex flex-wrap items-center gap-1 border-b border-border px-2 py-1.5">
        {docs.length > 1 && (
          <div className="mr-1 flex items-center gap-0.5">
            <Button size="icon-sm" variant="ghost" disabled={i === 0} onClick={() => { setI(i - 1); setZoom(1); setRot(0); }} aria-label="Document précédent"><ChevronLeft /></Button>
            <span className="text-xs tabular text-muted">{i + 1}/{docs.length}</span>
            <Button size="icon-sm" variant="ghost" disabled={i === docs.length - 1} onClick={() => { setI(i + 1); setZoom(1); setRot(0); }} aria-label="Document suivant"><ChevronRight /></Button>
          </div>
        )}
        {isImage && (
          <>
            <Button size="icon-sm" variant="ghost" onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))} aria-label="Zoom arrière"><Minus /></Button>
            <span className="w-10 text-center text-xs tabular text-muted">{Math.round(zoom * 100)}%</span>
            <Button size="icon-sm" variant="ghost" onClick={() => setZoom((z) => Math.min(4, z + 0.25))} aria-label="Zoom avant"><Plus /></Button>
            <Button size="icon-sm" variant="ghost" onClick={() => setRot((r) => (r + 90) % 360)} aria-label="Pivoter"><RotateCw /></Button>
            {d.hasOptimized && <Button size="sm" variant={compare ? "secondary" : "ghost"} onClick={() => setCompare(!compare)}><SplitSquareHorizontal />Original / amélioré</Button>}
          </>
        )}
        <div className="ml-auto flex items-center gap-1">
          <Button size="icon-sm" variant="ghost" asChild><a href={src("original")} target="_blank" rel="noopener" aria-label="Ouvrir en taille réelle"><Maximize2 /></a></Button>
          <Button size="icon-sm" variant="ghost" asChild><a href={`${src("original")}&download=1`} aria-label="Télécharger l'original"><Download /></a></Button>
        </div>
      </div>
      <div className="relative min-h-[360px] flex-1 overflow-auto bg-[radial-gradient(var(--border)_1px,transparent_1px)] [background-size:16px_16px]">
        {isPdf ? (
          <div className="flex h-full min-h-[60vh] flex-col">
            {/* iframe rather than <object>: Chrome and Safari display embedded PDFs more reliably this way */}
            <iframe key={d.id} src={src("original")} title={d.filename} className="min-h-0 w-full flex-1 bg-white" />
            <p className="border-t border-border bg-surface px-3 py-1.5 text-center text-xs text-muted">
              PDF vide ? <a className="text-brand" href={src("original")} target="_blank" rel="noopener">Ouvrir dans un nouvel onglet</a> · <a className="text-brand" href={`${src("original")}&download=1`}>Télécharger</a>
            </p>
          </div>
        ) : isImage ? (
          compare ? (
            <div className="grid h-full grid-cols-2 gap-2 p-3">
              {["original", "optimized"].map((v) => (
                <figure key={v} className="flex flex-col"><figcaption className="mb-1 text-center text-xs text-muted">{v === "optimized" ? "Amélioré (dérivé)" : "Original (inchangé)"}</figcaption><img src={src(v)} alt="" className="min-h-0 flex-1 object-contain" /></figure>
              ))}
            </div>
          ) : (
            <div className="flex min-h-full items-start justify-center p-4">
              <img src={src(d.hasOptimized ? "optimized" : "original")} alt={`Justificatif ${d.filename}`} className="max-w-full rounded-md shadow-pop transition-transform duration-200" style={{ transform: `rotate(${rot}deg) scale(${zoom})`, transformOrigin: "top center" }} />
            </div>
          )
        ) : <div className="p-6 text-sm text-muted">Aperçu non disponible pour ce type de fichier.</div>}
      </div>
      <div className={cn("flex items-center justify-between gap-2 border-t border-border px-3 py-2 text-[11px] text-subtle")}>
        <span className="truncate">{d.filename} · {formatBytes(d.size)}{d.pageCount > 1 ? ` · ${d.pageCount} pages` : ""}</span>
        <span className="font-mono" title={`SHA-256 ${d.sha256}`}>sha256 {d.sha256.slice(0, 10)}…</span>
      </div>
    </div>
  );
}
