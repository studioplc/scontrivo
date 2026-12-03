"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CloudOff, CloudUpload, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { flush, list, onQueueChange } from "@/lib/offline-queue";

/** Registers the service worker, flushes the capture queue on start / reconnect, and shows sync status. */
export function OfflineSync() {
  const router = useRouter();
  const [pending, setPending] = useState(0);
  const [failed, setFailed] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [online, setOnline] = useState(true);

  useEffect(() => {
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    setOnline(navigator.onLine);
    const refresh = async () => {
      const items = await list().catch(() => []);
      setPending(items.filter((i) => i.status !== "failed").length);
      setFailed(items.filter((i) => i.status === "failed").length);
      setUploading(items.some((i) => i.status === "uploading"));
    };
    const run = async () => {
      const n = await flush();
      if (n > 0) {
        toast.success(`${n} justificatif${n > 1 ? "s" : ""} importé${n > 1 ? "s" : ""}`);
        router.refresh();
      }
    };
    const off = onQueueChange(refresh);
    refresh();
    run();
    const goOnline = () => { setOnline(true); run(); };
    const goOffline = () => setOnline(false);
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    const t = setInterval(run, 45_000);
    return () => { off(); window.removeEventListener("online", goOnline); window.removeEventListener("offline", goOffline); clearInterval(t); };
  }, [router]);

  if (online && pending === 0 && failed === 0) return null;
  return (
    <div role="status" className="fixed bottom-24 left-1/2 z-40 -translate-x-1/2 lg:bottom-6">
      <button
        onClick={() => flush({ includeFailed: true }).then(() => router.refresh())}
        className="flex items-center gap-2 rounded-full border border-border bg-surface px-4 py-2 text-[13px] font-medium shadow-pop"
      >
        {!online ? <CloudOff className="size-4 text-warning" /> : uploading ? <Loader2 className="size-4 animate-spin text-brand" /> : <CloudUpload className="size-4 text-brand" />}
        {!online ? `Hors ligne · ${pending} justificatif${pending > 1 ? "s" : ""} enregistré${pending > 1 ? "s" : ""} sur l’appareil` : uploading ? `Import de ${pending} en cours…` : failed ? `${failed} import${failed > 1 ? "s" : ""} en échec — touchez pour réessayer` : `${pending} en attente de synchronisation — touchez pour réessayer`}
      </button>
    </div>
  );
}
