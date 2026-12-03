"use client";
import { useCallback, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { CheckCircle2, CloudUpload, FileText, Loader2, RotateCw, TriangleAlert, X } from "lucide-react";
import { toast } from "sonner";
import { enqueue, flush } from "@/lib/offline-queue";
import { formatBytes, cn } from "@/lib/utils";

const ACCEPT = ".jpg,.jpeg,.png,.webp,.heic,.heif,.pdf,.tif,.tiff,image/*,application/pdf";
type U = { id: string; file: File; progress: number; status: "uploading" | "done" | "error" | "queued"; error?: string; xhr?: XMLHttpRequest; preview?: string };

export function Uploader({ compact }: { compact?: boolean }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<U[]>([]);
  const [over, setOver] = useState(false);

  const update = (id: string, p: Partial<U>) => setItems((xs) => xs.map((x) => (x.id === id ? { ...x, ...p } : x)));

  const send = useCallback((u: U) => {
    const xhr = new XMLHttpRequest();
    const fd = new FormData();
    fd.set("file", u.file);
    fd.set("source", "UPLOAD");
    fd.set("clientCaptureId", u.id);
    xhr.upload.onprogress = (e) => e.lengthComputable && update(u.id, { progress: Math.round((e.loaded / e.total) * 100) });
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        const r = JSON.parse(xhr.responseText) as { exactDuplicateOf?: string | null; warning?: string | null };
        update(u.id, { status: "done", progress: 100 });
        if (r.exactDuplicateOf) toast.warning(`${u.file.name} : fichier identique déjà importé`);
        else if (r.warning) toast.warning(`${u.file.name} : ${r.warning}`);
        router.refresh();
      } else {
        let msg = `Échec de l’import (${xhr.status})`;
        try { msg = (JSON.parse(xhr.responseText) as { error: string }).error; } catch {}
        update(u.id, { status: "error", error: msg });
      }
    };
    xhr.onerror = async () => {
      // Network failure → persist on device and retry automatically later. Never lose a file.
      await enqueue({ original: u.file, name: u.file.name, source: "UPLOAD" });
      update(u.id, { status: "queued", error: "Enregistré sur l’appareil — nouvel essai dès le retour de la connexion" });
    };
    xhr.open("POST", "/api/documents");
    xhr.send(fd);
    update(u.id, { xhr, status: "uploading", progress: 0, error: undefined });
  }, [router]);

  const add = (files: FileList | File[]) => {
    const list = Array.from(files).map((file) => ({ id: crypto.randomUUID(), file, progress: 0, status: "uploading" as const, preview: file.type.startsWith("image/") && file.size < 15e6 ? URL.createObjectURL(file) : undefined }));
    setItems((xs) => [...list, ...xs]);
    list.forEach(send);
    setTimeout(() => flush(), 2000);
  };

  return (
    <div>
      <div
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); if (e.dataTransfer.files.length) add(e.dataTransfer.files); }}
        onClick={() => input.current?.click()}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && input.current?.click()}
        className={cn(
          "group flex cursor-pointer items-center gap-4 rounded-2xl border-2 border-dashed border-border bg-surface px-5 transition hover:border-brand/50 hover:bg-brand-soft/30",
          compact ? "py-4" : "flex-col justify-center py-10 text-center sm:py-12",
          over && "border-brand bg-brand-soft/50",
        )}
      >
        <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand transition group-hover:scale-105"><CloudUpload className="size-5" /></div>
        <div className={compact ? "" : "max-w-md"}>
          <p className="text-sm font-medium">Déposez vos justificatifs et factures ici, ou <span className="text-brand">parcourez</span></p>
          <p className="text-xs text-muted">JPG, PNG, WEBP, HEIC, TIFF ou PDF · plusieurs fichiers et PDF multipages acceptés</p>
        </div>
        <input ref={input} type="file" multiple accept={ACCEPT} hidden onChange={(e) => { if (e.target.files?.length) add(e.target.files); e.target.value = ""; }} />
      </div>
      <AnimatePresence initial={false}>
        {items.length > 0 && (
          <motion.ul initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="mt-3 space-y-2">
            {items.slice(0, 8).map((u) => (
              <li key={u.id} className="flex items-center gap-3 rounded-xl border border-border bg-surface px-3 py-2">
                <div className="size-9 shrink-0 overflow-hidden rounded-lg bg-surface-2">{u.preview ? <img src={u.preview} alt="" className="size-full object-cover" /> : <FileText className="m-2 size-5 text-muted" />}</div>
                <div className="min-w-0 flex-1">
                  <div className="flex justify-between gap-2 text-sm"><span className="truncate">{u.file.name}</span><span className="shrink-0 text-xs text-muted tabular">{formatBytes(u.file.size)}</span></div>
                  {u.status === "uploading" ? (
                    <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-surface-2"><div className="h-full rounded-full bg-brand transition-all" style={{ width: `${u.progress}%` }} /></div>
                  ) : (
                    <p className={cn("text-xs", u.status === "error" ? "text-danger" : u.status === "queued" ? "text-warning" : "text-success")}>{u.status === "done" ? "Importé — analyse en cours" : u.error}</p>
                  )}
                </div>
                {u.status === "uploading" && <button onClick={() => { u.xhr?.abort(); update(u.id, { status: "error", error: "Annulé" }); }} className="rounded p-1 text-muted hover:bg-surface-2" aria-label="Annuler l’import"><X className="size-4" /></button>}
                {u.status === "error" && <button onClick={() => send(u)} className="rounded p-1 text-muted hover:bg-surface-2" aria-label="Relancer l’import"><RotateCw className="size-4" /></button>}
                {u.status === "done" && <CheckCircle2 className="size-4 text-success" />}
                {u.status === "queued" && <TriangleAlert className="size-4 text-warning" />}
                {u.status === "uploading" && u.progress === 100 && <Loader2 className="size-4 animate-spin text-muted" />}
              </li>
            ))}
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  );
}
