"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { toast } from "sonner";
import { Check, FilePlus2, ImagePlus, Loader2, MapPin, RotateCcw, RotateCw, ScanLine, Sparkles, TriangleAlert, X, Zap, FileUp, Contrast, Layers } from "lucide-react";
import { enqueue, flush, list, onQueueChange, preview, type QueueItem } from "@/lib/offline-queue";
import { blurScore, detectCorners, enhance, imagesToPdf, loadBitmap, rotate, toJpeg, warp, type Pt } from "@/lib/image-tools";
import { cn } from "@/lib/utils";
import { PostCapture } from "./post-capture";

const MAX_PAGES = 10;
type Page = { blob: Blob; url: string };
type Draft = { file: Blob; name: string; source: "CAMERA" | "GALLERY"; bmp: ImageBitmap; corners: Pt[]; confident: boolean; rotation: 0 | 90 | 180 | 270; mode: "auto" | "scan" | "none"; blur: number };

export function CaptureFlow() {
  const router = useRouter();
  const params = useSearchParams();
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const galleryRef = useRef<HTMLInputElement>(null);
  const fallbackRef = useRef<HTMLInputElement>(null);
  const [camState, setCamState] = useState<"starting" | "live" | "unavailable">("starting");
  const [torch, setTorch] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [queue, setQueue] = useState<(QueueItem & { url?: string | null })[]>([]);
  const [geo, setGeo] = useState(false);
  const [flash, setFlash] = useState(false);
  const [after, setAfter] = useState<{ clientId: string; online: boolean } | null>(null);
  // Burst mode: several receipts in a row, each cropped/enhanced automatically in the background (no editing screen).
  const [burst, setBurst] = useState(false);
  const [burstCount, setBurstCount] = useState(0);
  const [processing, setProcessing] = useState(0);
  const lastShot = useRef(0);
  // Multi-page document: each page is cropped in the editor, then all pages are assembled into one PDF.
  const [pages, setPages] = useState<Page[]>([]);
  const pagesSource = useRef<Draft["source"]>("CAMERA");

  // queue tray
  const refreshQueue = useCallback(async () => {
    const items = await list();
    const withUrls = await Promise.all(items.slice(-8).map(async (i) => ({ ...i, url: await preview(i) })));
    setQueue((prev) => { prev.forEach((p) => p.url && URL.revokeObjectURL(p.url)); return withUrls; });
  }, []);
  useEffect(() => { refreshQueue(); return onQueueChange(refreshQueue); }, [refreshQueue]);
  useEffect(() => { if (params.get("shared")) { toast.success("Fichiers partagés ajoutés à votre file d’import"); flush(); } }, [params]);
  useEffect(() => { try { setGeo(localStorage.getItem("capture:geo") === "1"); setBurst(localStorage.getItem("capture:burst") === "1"); } catch {} }, []);
  const toggleBurst = () => {
    const n = !burst;
    setBurst(n); setBurstCount(0);
    try { localStorage.setItem("capture:burst", n ? "1" : "0"); } catch {}
    if (n) toast.message("Mode rafale : photographiez les facturettes l’une après l’autre — chacune devient une dépense");
  };

  // camera
  const startCamera = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia) return setCamState("unavailable");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 3840 }, height: { ideal: 2160 } }, audio: false });
      streamRef.current = stream;
      if (videoRef.current) { videoRef.current.srcObject = stream; await videoRef.current.play().catch(() => undefined); }
      setCamState("live");
    } catch {
      setCamState("unavailable");
    }
  }, []);
  const stopCamera = useCallback(() => { streamRef.current?.getTracks().forEach((t) => t.stop()); streamRef.current = null; }, []);
  useEffect(() => { startCamera(); return stopCamera; }, [startCamera, stopCamera]);

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    try { await track?.applyConstraints({ advanced: [{ torch: !torch } as MediaTrackConstraintSet] }); setTorch(!torch); } catch { toast.message("Flash non pris en charge sur cet appareil"); }
  };

  const openDraft = async (file: Blob, name: string, source: Draft["source"]) => {
    setBusy(true);
    try {
      if (file.type === "application/pdf") { await save(file, null, name, "GALLERY"); return; }
      const bmp = await loadBitmap(file);
      const { corners, confident } = detectCorners(bmp);
      setDraft({ file, name, source, bmp, corners, confident, rotation: 0, mode: "auto", blur: blurScore(bmp) });
    } catch {
      // Unsupported in-browser decode (e.g. HEIC on some browsers): queue the original as-is.
      await save(file, null, name, source);
    } finally { setBusy(false); }
  };

  const shoot = async () => {
    const v = videoRef.current;
    if (!v || !v.videoWidth) return;
    if (burst && Date.now() - lastShot.current < 400) return; // ignore accidental double taps
    lastShot.current = Date.now();
    setFlash(true); setTimeout(() => setFlash(false), 120);
    navigator.vibrate?.(15);
    const c = document.createElement("canvas");
    c.width = v.videoWidth; c.height = v.videoHeight;
    c.getContext("2d")!.drawImage(v, 0, 0);
    const blob = await new Promise<Blob>((r) => c.toBlob((b) => r(b!), "image/jpeg", 0.95));
    const name = `capture-${new Date().toISOString().replace(/[:.]/g, "-")}.jpg`;
    if (burst) void burstSave(blob, name, "CAMERA");
    else openDraft(blob, name, "CAMERA");
  };

  /** Burst: automatic crop + enhancement, blurry shots rejected at once so the user can retake them. */
  async function burstSave(file: Blob, name: string, source: Draft["source"]) {
    setProcessing((n) => n + 1);
    try {
      let processed: Blob | null = null;
      try {
        const bmp = await loadBitmap(file);
        if (blurScore(bmp) < 60) {
          navigator.vibrate?.([40, 60, 40]);
          toast.error("Photo floue, non enregistrée. Reprenez cette facturette.");
          return;
        }
        const { corners, confident } = detectCorners(bmp);
        // edges not found: keep the full frame (the original is always kept on the server anyway)
        processed = await toJpeg(enhance(confident ? warp(bmp, corners) : warp(bmp, [{ x: 0, y: 0 }, { x: bmp.width, y: 0 }, { x: bmp.width, y: bmp.height }, { x: 0, y: bmp.height }]), "auto"));
        bmp.close();
      } catch { /* undecodable in the browser (e.g. HEIC): the original is sent as-is */ }
      const pos = await position();
      await enqueue({ original: file, processed, name, source, latitude: pos?.latitude, longitude: pos?.longitude });
      setBurstCount((n) => n + 1);
      flush().then((n) => n && router.refresh());
    } catch {
      toast.error("Impossible d’enregistrer cette photo. Reprenez-la.");
    } finally { setProcessing((n) => n - 1); }
  }

  const position = (): Promise<{ latitude: number; longitude: number } | null> =>
    new Promise((resolve) => {
      if (!geo || !navigator.geolocation) return resolve(null);
      navigator.geolocation.getCurrentPosition((p) => resolve({ latitude: +p.coords.latitude.toFixed(5), longitude: +p.coords.longitude.toFixed(5) }), () => resolve(null), { timeout: 4000, maximumAge: 300_000 });
    });

  async function save(original: Blob, processed: Blob | null, name: string, source: Draft["source"] | "UPLOAD", opts: { follow?: boolean } = {}) {
    const pos = await position();
    const clientId = await enqueue({ original, processed, name, source, latitude: pos?.latitude, longitude: pos?.longitude });
    if (opts.follow) setAfter({ clientId, online: navigator.onLine });
    else toast.success(navigator.onLine ? "Justificatif enregistré — analyse en cours…" : "Enregistré sur cet appareil — import dès le retour de la connexion");
    flush().then((n) => n && router.refresh());
  }

  const render = async (d: Draft) => {
    let c = warp(d.bmp, d.corners);
    if (d.rotation) c = rotate(c, d.rotation === 270 ? -90 : (d.rotation as 90 | 180));
    return toJpeg(enhance(c, d.mode));
  };

  const clearPages = () => setPages((prev) => { prev.forEach((p) => URL.revokeObjectURL(p.url)); return []; });

  /** Saves the pages as a single PDF document (one receipt, one expense). */
  const savePages = async (blobs: Blob[]) => {
    const pdf = await imagesToPdf(blobs);
    const name = `capture-${new Date().toISOString().replace(/[:.]/g, "-")}-${blobs.length}-pages.pdf`;
    await save(pdf, null, name, pagesSource.current, { follow: true });
    clearPages();
  };

  const accept = async () => {
    if (!draft) return;
    setBusy(true);
    try {
      const processed = await render(draft);
      if (pages.length) await savePages([...pages.map((p) => p.blob), processed]);
      else await save(draft.file, processed, draft.name, draft.source, { follow: true });
      setDraft(null);
    } catch {
      toast.error("Impossible d’enregistrer ce justificatif. Réessayez.");
    } finally { setBusy(false); }
  };

  /** Keeps the cropped page and goes back to the camera for the next one. */
  const addPage = async () => {
    if (!draft) return;
    setBusy(true);
    try {
      const blob = await render(draft);
      if (!pages.length) pagesSource.current = draft.source;
      setPages((prev) => [...prev, { blob, url: URL.createObjectURL(blob) }]);
      setDraft(null);
      toast.message(`Page ${pages.length + 1} ajoutée. Photographiez la page suivante.`);
    } finally { setBusy(false); }
  };

  const finishPages = async () => {
    if (!pages.length) return;
    setBusy(true);
    try { await savePages(pages.map((p) => p.blob)); }
    catch { toast.error("Impossible d’enregistrer ce justificatif. Réessayez."); }
    finally { setBusy(false); }
  };

  const discardPages = () => {
    if (pages.length && !window.confirm(`Abandonner ${pages.length > 1 ? `les ${pages.length} pages` : "la page"} non enregistrée${pages.length > 1 ? "s" : ""} ?`)) return false;
    clearPages();
    return true;
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black text-white">
      {/* top bar */}
      <div className="flex items-center justify-between px-4 pb-2 pt-[max(env(safe-area-inset-top),12px)]">
        <button onClick={() => { if (discardPages()) router.back(); }} className="grid size-10 place-items-center rounded-full bg-white/10" aria-label="Fermer"><X className="size-5" /></button>
        <div className="flex items-center gap-2">
          <button onClick={toggleBurst} className={cn("flex h-10 items-center gap-1.5 rounded-full px-3 text-xs", burst ? "bg-white text-black" : "bg-white/10")} aria-pressed={burst}>
            <Layers className="size-4" />Rafale
          </button>
          <button
            onClick={() => { const n = !geo; setGeo(n); try { localStorage.setItem("capture:geo", n ? "1" : "0"); } catch {}; if (n) toast.message("La position sera jointe aux nouvelles captures (uniquement avec votre autorisation)"); }}
            className={cn("flex h-10 items-center gap-1.5 rounded-full px-3 text-xs", geo ? "bg-white text-black" : "bg-white/10")} aria-pressed={geo}
          ><MapPin className="size-4" /><span className="max-sm:hidden">{geo ? "Position activée" : "Position désactivée"}</span></button>
          {camState === "live" && <button onClick={toggleTorch} className={cn("grid size-10 place-items-center rounded-full", torch ? "bg-yellow-300 text-black" : "bg-white/10")} aria-label="Flash"><Zap className="size-5" /></button>}
        </div>
      </div>

      {/* viewfinder */}
      <div className="relative flex-1 overflow-hidden">
        {camState !== "unavailable" ? (
          <>
            <video ref={videoRef} playsInline muted className="absolute inset-0 size-full object-cover" />
            <div className="pointer-events-none absolute inset-6 rounded-3xl border-2 border-white/60 [mask:linear-gradient(#000_0_0)_content-box_exclude,linear-gradient(#000_0_0)] sm:inset-x-[20%]" />
            <p className="absolute inset-x-0 bottom-4 text-center text-sm text-white/80">
              {burst
                ? burstCount || processing
                  ? <><span className="rounded-full bg-white px-2 py-0.5 font-semibold text-black">{burstCount}</span> facturette{burstCount > 1 ? "s" : ""} en file{processing ? " · traitement…" : ""} — suivante !</>
                  : "Rafale : une facturette à la fois, déclenchez puis passez à la suivante"
                : "Placez le justificatif dans le cadre"}
            </p>
            {camState === "starting" && <div className="absolute inset-0 grid place-items-center"><Loader2 className="size-8 animate-spin text-white/70" /></div>}
          </>
        ) : (
          <div className="grid h-full place-items-center p-8 text-center">
            <div>
              <ScanLine className="mx-auto mb-4 size-10 text-white/60" />
              <p className="text-lg font-medium">Appareil photo indisponible</p>
              <p className="mt-1 text-sm text-white/60">Utilisez l’appareil photo de votre téléphone ou choisissez des fichiers.</p>
              <button onClick={() => fallbackRef.current?.click()} className="mt-6 h-12 rounded-full bg-white px-6 font-medium text-black">Prendre une photo</button>
            </div>
          </div>
        )}
        <AnimatePresence>{flash && <motion.div initial={{ opacity: 0.9 }} animate={{ opacity: 0 }} exit={{ opacity: 0 }} className="absolute inset-0 bg-white" />}</AnimatePresence>
      </div>

      {/* pages of the document being photographed */}
      {pages.length > 0 && (
        <div className="flex items-center gap-2 px-4 pt-3">
          <div className="scrollbar-none flex min-w-0 flex-1 gap-1.5 overflow-x-auto">
            {pages.map((p, i) => (
              <div key={p.url} className="relative h-14 w-10 shrink-0 overflow-hidden rounded-md bg-white/10 ring-1 ring-white/30">
                <img src={p.url} alt={`Page ${i + 1}`} className="size-full object-cover" />
                <span className="absolute bottom-0 right-0 rounded-tl bg-black/70 px-1 text-[10px] font-semibold">{i + 1}</span>
              </div>
            ))}
          </div>
          <button onClick={discardPages} className="h-10 shrink-0 rounded-full bg-white/10 px-3 text-xs">Annuler</button>
          <button onClick={finishPages} disabled={busy} className="flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-[#6558F5] px-4 text-sm font-semibold">
            <Check className="size-4" />Terminer · {pages.length} page{pages.length > 1 ? "s" : ""}
          </button>
        </div>
      )}

      {/* queue tray */}
      {queue.length > 0 && !pages.length && (
        <div className="scrollbar-none flex gap-2 overflow-x-auto px-4 pt-3">
          {queue.map((q) => (
            <div key={q.id} className="relative size-14 shrink-0 overflow-hidden rounded-lg bg-white/10">
              {q.url ? <img src={q.url} alt="" className="size-full object-cover" /> : <FileUp className="m-auto mt-4 size-5 text-white/60" />}
              <span className={cn("absolute bottom-0.5 right-0.5 grid size-4 place-items-center rounded-full", q.status === "failed" ? "bg-rose-500" : "bg-black/60")}>
                {q.status === "uploading" ? <Loader2 className="size-3 animate-spin" /> : q.status === "failed" ? <TriangleAlert className="size-2.5" /> : <span className="size-1.5 rounded-full bg-amber-300" />}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* controls */}
      <div className="grid grid-cols-3 items-center px-8 pb-[max(env(safe-area-inset-bottom),20px)] pt-4">
        <button onClick={() => galleryRef.current?.click()} className="grid size-12 place-items-center justify-self-start rounded-2xl bg-white/10" aria-label="Choisir dans la galerie"><ImagePlus className="size-6" /></button>
        <button onClick={camState === "live" ? shoot : () => fallbackRef.current?.click()} disabled={busy && !burst} className={cn("grid size-20 place-items-center justify-self-center rounded-full border-4 transition active:scale-90", burst ? "border-[#10B981]" : "border-white/90")} aria-label={burst ? "Prendre la facturette suivante" : "Prendre une photo"}>
          <span className="size-[62px] rounded-full bg-white">{busy && <Loader2 className="m-auto mt-[19px] size-6 animate-spin text-black" />}</span>
        </button>
        <button onClick={async () => { if (pages.length) await finishPages(); flush(); router.push("/inbox"); }} className="justify-self-end rounded-full bg-white/10 px-4 py-2.5 text-sm font-medium">Terminé{queue.length ? ` · ${queue.length}` : ""}</button>
      </div>

      <input ref={galleryRef} type="file" accept="image/*,application/pdf,.heic,.heif" multiple hidden onChange={async (e) => {
        const files = Array.from(e.target.files ?? []);
        e.target.value = "";
        if (files.length === 1) return openDraft(files[0], files[0].name, "GALLERY");
        for (const f of files) await save(f, null, f.name, "GALLERY");
      }} />
      <input ref={fallbackRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) (burst ? burstSave(f, f.name, "CAMERA") : openDraft(f, f.name, "CAMERA")); }} />

      <AnimatePresence>{after && <PostCapture key={after.clientId} clientId={after.clientId} online={after.online} onAnother={() => setAfter(null)} />}</AnimatePresence>
      <AnimatePresence>{draft && <Editor draft={draft} setDraft={setDraft} onAccept={accept} onAddPage={pages.length + 1 < MAX_PAGES ? addPage : undefined} pageCount={pages.length} busy={busy} />}</AnimatePresence>
    </div>
  );
}

function Editor({ draft, setDraft, onAccept, onAddPage, pageCount, busy }: { draft: Draft; setDraft: (d: Draft | null) => void; onAccept: () => void; onAddPage?: () => void; pageCount: number; busy: boolean }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const imgUrl = useRef<string>("");
  const [url, setUrl] = useState("");
  const [box, setBox] = useState({ w: 1, h: 1 });
  useEffect(() => {
    imgUrl.current = URL.createObjectURL(draft.file);
    setUrl(imgUrl.current);
    return () => URL.revokeObjectURL(imgUrl.current);
  }, [draft.file]);
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const s = Math.min(el.clientWidth / draft.bmp.width, el.clientHeight / draft.bmp.height);
      setBox({ w: draft.bmp.width * s, h: draft.bmp.height * s });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [draft.bmp]);
  const scale = box.w / draft.bmp.width;

  const drag = (i: number) => (e: React.PointerEvent) => {
    e.preventDefault();
    const rect = (e.currentTarget.parentElement as HTMLElement).getBoundingClientRect();
    const move = (ev: PointerEvent) => {
      const x = Math.max(0, Math.min(draft.bmp.width, (ev.clientX - rect.left) / scale));
      const y = Math.max(0, Math.min(draft.bmp.height, (ev.clientY - rect.top) / scale));
      const corners = draft.corners.map((c, j) => (j === i ? { x, y } : c));
      setDraft({ ...draft, corners });
    };
    const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };
  const blurry = draft.blur < 60;
  const pts = draft.corners.map((c) => `${c.x * scale},${c.y * scale}`).join(" ");

  return (
    <motion.div initial={{ y: "100%" }} animate={{ y: 0 }} exit={{ y: "100%" }} transition={{ type: "spring", damping: 32, stiffness: 320 }} className="absolute inset-0 z-10 flex flex-col bg-neutral-950">
      <div className="flex items-center justify-between px-4 pb-2 pt-[max(env(safe-area-inset-top),12px)]">
        <button onClick={() => setDraft(null)} className="h-10 rounded-full bg-white/10 px-4 text-sm">Reprendre</button>
        <span className="text-sm text-white/70">{pageCount ? `Page ${pageCount + 1} · ajuster les coins` : "Ajuster les coins"}</span>
        <span className="w-[76px]" />
      </div>
      {(blurry || !draft.confident) && (
        <div className="mx-4 mb-2 flex items-center gap-2 rounded-xl bg-amber-400/15 px-3 py-2 text-[13px] text-amber-200">
          <TriangleAlert className="size-4 shrink-0" />
          {blurry ? "Cette photo semble floue. Reprenez-la pour un meilleur résultat." : "Bords du justificatif introuvables — faites glisser les coins pour le cadrer."}
        </div>
      )}
      <div ref={boxRef} className="relative mx-4 flex-1">
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 touch-none" style={{ width: box.w, height: box.h }}>
          {url && <img src={url} alt="Justificatif capturé" className="size-full select-none" draggable={false} />}
          <svg className="absolute inset-0 size-full" aria-hidden>
            <defs><mask id="m"><rect width="100%" height="100%" fill="white" /><polygon points={pts} fill="black" /></mask></defs>
            <rect width="100%" height="100%" fill="rgba(0,0,0,.5)" mask="url(#m)" />
            <polygon points={pts} fill="none" stroke="#7a73ff" strokeWidth={2} />
          </svg>
          {draft.corners.map((c, i) => (
            <button key={i} onPointerDown={drag(i)} aria-label={`Coin ${i + 1}`} className="absolute size-9 -translate-x-1/2 -translate-y-1/2 touch-none rounded-full border-2 border-white bg-[#6558F5]/80 shadow-lg" style={{ left: c.x * scale, top: c.y * scale }} />
          ))}
        </div>
      </div>
      <div className="flex items-center justify-center gap-2 px-4 pt-3">
        <Tool onClick={() => setDraft({ ...draft, rotation: ((draft.rotation + 270) % 360) as Draft["rotation"] })} label="Pivoter à gauche"><RotateCcw className="size-5" /></Tool>
        <Tool onClick={() => setDraft({ ...draft, rotation: ((draft.rotation + 90) % 360) as Draft["rotation"] })} label="Pivoter à droite"><RotateCw className="size-5" /></Tool>
        {(["auto", "scan", "none"] as const).map((m) => (
          <button key={m} onClick={() => setDraft({ ...draft, mode: m })} className={cn("flex h-10 items-center gap-1.5 rounded-full px-3 text-xs", draft.mode === m ? "bg-white text-black" : "bg-white/10")}>
            {m === "auto" ? <Sparkles className="size-4" /> : m === "scan" ? <Contrast className="size-4" /> : null}{m === "auto" ? "Améliorer" : m === "scan" ? "Scan N&B" : "Original"}
          </button>
        ))}
      </div>
      {draft.rotation !== 0 && <p className="pt-1 text-center text-xs text-white/50">Pivoté de {draft.rotation}°</p>}
      <div className="space-y-2 px-4 pb-[max(env(safe-area-inset-bottom),16px)] pt-4">
        <button onClick={onAccept} disabled={busy} className="flex h-13 w-full items-center justify-center gap-2 rounded-2xl bg-[#6558F5] py-3.5 text-base font-semibold">
          {busy ? <Loader2 className="size-5 animate-spin" /> : <Check className="size-5" />} {pageCount ? `Terminer · ${pageCount + 1} pages` : "Utiliser cette photo"}
        </button>
        {onAddPage && (
          <button onClick={onAddPage} disabled={busy} className="flex w-full items-center justify-center gap-2 rounded-2xl bg-white/10 py-3 text-[15px] font-medium">
            <FilePlus2 className="size-5" />{pageCount ? "Ajouter une autre page" : "Ajouter une page"}
          </button>
        )}
      </div>
    </motion.div>
  );
}

function Tool({ children, onClick, label }: { children: React.ReactNode; onClick: () => void; label: string }) {
  return <button onClick={onClick} aria-label={label} className="grid size-10 place-items-center rounded-full bg-white/10">{children}</button>;
}
