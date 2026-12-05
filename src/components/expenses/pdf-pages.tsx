"use client";
import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";

const MAX_PAGES = 30;
const RENDER_WIDTH = 1400; // px of canvas per page: sharp at full width on retina screens

/**
 * Draws the pages of a PDF ourselves with pdf.js (canvas), instead of relying on the browser's built-in PDF viewer
 * in an iframe — which some browsers or settings refuse to show (blocked icon, "download PDFs" option, extensions, iOS).
 */
export function PdfPages({ src, zoom = 1, onError }: { src: string; zoom?: number; onError?: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [pages, setPages] = useState(0);

  useEffect(() => {
    let cancelled = false;
    let destroy: (() => void) | undefined;
    (async () => {
      try {
        const pdfjs = await import("pdfjs-dist");
        if (!pdfjs.GlobalWorkerOptions.workerPort) {
          pdfjs.GlobalWorkerOptions.workerPort = new Worker(new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url), { type: "module" });
        }
        const res = await fetch(src, { credentials: "same-origin" });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = new Uint8Array(await res.arrayBuffer());
        const task = pdfjs.getDocument({ data, useWasm: false });
        destroy = () => void task.destroy();
        const doc = await task.promise;
        if (cancelled) return;
        const n = Math.min(doc.numPages, MAX_PAGES);
        setPages(doc.numPages);
        const host = box.current;
        if (!host) return;
        host.replaceChildren();
        for (let p = 1; p <= n && !cancelled; p++) {
          const page = await doc.getPage(p);
          const base = page.getViewport({ scale: 1 });
          const viewport = page.getViewport({ scale: RENDER_WIDTH / base.width });
          const canvas = document.createElement("canvas");
          canvas.width = Math.ceil(viewport.width);
          canvas.height = Math.ceil(viewport.height);
          canvas.className = "block h-auto w-full rounded-md bg-white shadow-pop";
          canvas.setAttribute("aria-label", `Page ${p}`);
          host.appendChild(canvas);
          const ctx = canvas.getContext("2d");
          if (!ctx) throw new Error("canvas");
          ctx.fillStyle = "#fff";
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          await page.render({ canvas, canvasContext: ctx, viewport }).promise;
          if (p === 1 && !cancelled) setState("ready");
        }
      } catch (e) {
        if (cancelled) return;
        console.error("[pdf]", e);
        setState("error");
        onError?.();
      }
    })();
    return () => {
      cancelled = true;
      destroy?.();
    };
  }, [src, onError]);

  return (
    <div className="p-4">
      {state === "loading" && (
        <div className="grid min-h-[50vh] place-items-center text-sm text-muted">
          <span className="inline-flex items-center gap-2"><Loader2 className="size-4 animate-spin" />Chargement du PDF…</span>
        </div>
      )}
      {state === "error" && <div className="grid min-h-[30vh] place-items-center text-sm text-muted">Impossible d’afficher ce PDF ici.</div>}
      <div ref={box} className="mx-auto flex flex-col gap-4 transition-[width] duration-200" style={{ width: `${Math.round(zoom * 100)}%`, maxWidth: zoom > 1 ? "none" : "900px" }} />
      {pages > MAX_PAGES && <p className="mt-3 text-center text-xs text-muted">{MAX_PAGES} premières pages sur {pages} : téléchargez le fichier pour voir la suite.</p>}
    </div>
  );
}
