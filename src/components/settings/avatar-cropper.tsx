"use client";
import { useEffect, useRef, useState } from "react";
import { Loader2, ZoomIn, ZoomOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";

const VIEW = 288; // on-screen crop square (px)
const OUT = 512; // exported avatar size (px)

type Img = { el: HTMLImageElement; w: number; h: number };

/**
 * Square crop with a round preview: drag to move, slider / wheel to zoom. Exports a 512×512 JPEG,
 * so very large phone photos are reduced in the browser before upload.
 */
export function AvatarCropper({ src, open, onOpenChange, onCropped, pending }: { src: string | null; open: boolean; onOpenChange: (v: boolean) => void; onCropped: (file: File) => void; pending: boolean }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="Recadrer la photo" description="Faites glisser l’image pour la positionner et utilisez le zoom. Seule la zone dans le cercle sera visible.">
        {open && src && <Cropper key={src} src={src} onCancel={() => onOpenChange(false)} onCropped={onCropped} pending={pending} />}
      </DialogContent>
    </Dialog>
  );
}

function Cropper({ src, onCancel, onCropped, pending }: { src: string; onCancel: () => void; onCropped: (file: File) => void; pending: boolean }) {
  const [img, setImg] = useState<Img | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pos, setPos] = useState({ x: 0, y: 0 }); // offset of the image centre from the view centre, in view px
  const drag = useRef<{ x: number; y: number; px: number; py: number } | null>(null);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    const el = new Image();
    el.onload = () => setImg({ el, w: el.naturalWidth, h: el.naturalHeight });
    el.onerror = () => setError("Impossible de lire cette image. Essayez une photo JPEG, PNG ou WebP.");
    el.src = src;
  }, [src]);

  // Base scale: the image just covers the square at zoom 1.
  const base = img ? VIEW / Math.min(img.w, img.h) : 1;
  const scale = base * zoom;
  const dispW = img ? img.w * scale : VIEW;
  const dispH = img ? img.h * scale : VIEW;
  const clamp = (p: { x: number; y: number }, s = scale) => {
    if (!img) return p;
    const mx = Math.max(0, (img.w * s - VIEW) / 2);
    const my = Math.max(0, (img.h * s - VIEW) / 2);
    return { x: Math.min(mx, Math.max(-mx, p.x)), y: Math.min(my, Math.max(-my, p.y)) };
  };
  const setZoomClamped = (z: number) => {
    const nz = Math.min(4, Math.max(1, z));
    setZoom(nz);
    setPos((p) => clamp(p, base * nz));
  };

  const exportCrop = () => {
    if (!img) return;
    const canvas = document.createElement("canvas");
    canvas.width = OUT;
    canvas.height = OUT;
    const ctx = canvas.getContext("2d")!;
    ctx.imageSmoothingQuality = "high";
    // Source rectangle (in image px) visible in the square.
    const side = VIEW / scale;
    const sx = img.w / 2 - pos.x / scale - side / 2;
    const sy = img.h / 2 - pos.y / scale - side / 2;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, OUT, OUT);
    ctx.drawImage(img.el, sx, sy, side, side, 0, 0, OUT, OUT);
    canvas.toBlob((b) => b && onCropped(new File([b], "avatar.jpg", { type: "image/jpeg" })), "image/jpeg", 0.9);
  };

  if (error) return <p className="rounded-xl bg-danger-soft p-3 text-sm text-danger">{error}</p>;
  return (
    <div className="space-y-4">
      <div
        className="relative mx-auto touch-none select-none overflow-hidden rounded-2xl bg-surface-2"
        style={{ width: VIEW, height: VIEW, cursor: dragging ? "grabbing" : "grab" }}
        onPointerDown={(e) => { (e.target as HTMLElement).setPointerCapture(e.pointerId); drag.current = { x: e.clientX, y: e.clientY, px: pos.x, py: pos.y }; setDragging(true); }}
        onPointerMove={(e) => { const d = drag.current; if (d) setPos(clamp({ x: d.px + e.clientX - d.x, y: d.py + e.clientY - d.y })); }}
        onPointerUp={() => { drag.current = null; setDragging(false); }}
        onPointerCancel={() => { drag.current = null; setDragging(false); }}
        onWheel={(e) => setZoomClamped(zoom * (e.deltaY < 0 ? 1.08 : 1 / 1.08))}
      >
        {img ? (
          // eslint-disable-next-line @next/next/no-img-element -- local object URL, drawn as-is for cropping
          <img src={src} alt="" draggable={false} className="pointer-events-none absolute max-w-none" style={{ width: dispW, height: dispH, left: (VIEW - dispW) / 2 + pos.x, top: (VIEW - dispH) / 2 + pos.y }} />
        ) : (
          <div className="grid size-full place-items-center"><Loader2 className="size-5 animate-spin text-muted" /></div>
        )}
        {/* Round mask: darkens what will be cut off. */}
        <div className="pointer-events-none absolute inset-0 rounded-full" style={{ boxShadow: "0 0 0 9999px rgb(0 0 0 / 0.45)" }} />
        <div className="pointer-events-none absolute inset-0 rounded-full ring-2 ring-white/80" />
      </div>
      <div className="mx-auto flex max-w-[288px] items-center gap-3">
        <button type="button" aria-label="Dézoomer" className="text-muted hover:text-fg" onClick={() => setZoomClamped(zoom - 0.2)}><ZoomOut className="size-4" /></button>
        <input type="range" min={1} max={4} step={0.01} value={zoom} onChange={(e) => setZoomClamped(Number(e.target.value))} aria-label="Zoom" className="flex-1 accent-[var(--brand)]" />
        <button type="button" aria-label="Zoomer" className="text-muted hover:text-fg" onClick={() => setZoomClamped(zoom + 0.2)}><ZoomIn className="size-4" /></button>
      </div>
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onCancel}>Annuler</Button>
        <Button disabled={!img || pending} onClick={exportCrop}>{pending && <Loader2 className="animate-spin" />}Enregistrer la photo</Button>
      </div>
    </div>
  );
}
