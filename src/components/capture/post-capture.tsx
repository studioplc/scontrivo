"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { AlertTriangle, Camera, Check, CloudOff, Copy, Home, Loader2, ShieldAlert } from "lucide-react";
import { onUploaded } from "@/lib/offline-queue";
import { formatMoney } from "@/lib/money";
import { cn, formatDate } from "@/lib/utils";

type Status = {
  stage: string; done: boolean; error: string | null; duplicateOf: string | null;
  expense: { id: string; merchant: string | null; total: string; currency: string; baseAmount: string; baseCurrency: string; date: string; category: { name: string; color: string } | null; validationStatus: string; score: number | null; issues: string[] } | null;
};

const STAGE_LABEL: Record<string, string> = {
  RECEIVED: "Justificatif reçu", QUEUED: "En file d’attente", PREPROCESSING: "Préparation de l’image", ANALYZING: "Lecture du justificatif",
  EXTRACTED: "Données extraites", CHECKING: "Contrôles de cohérence", COMPLETED: "Terminé", ERROR: "Erreur",
};
const POLL_MS = 2500;
const MAX_WAIT_MS = 3 * 60_000;

/**
 * Screen shown after a capture: the user can close the app as soon as the receipt is received —
 * processing continues on the server. If they stay, the result appears here (auto-validated, to review, error).
 */
export function PostCapture({ clientId, online, onAnother }: { clientId: string; online: boolean; onAnother: () => void }) {
  const [docId, setDocId] = useState<string | null>(null);
  const [exactDup, setExactDup] = useState<string | null>(null);
  const [s, setS] = useState<Status | null>(null);
  const [timedOut, setTimedOut] = useState(false);

  useEffect(() => onUploaded((id, r) => { if (id === clientId) { setDocId(r.documentId); setExactDup(r.exactDuplicateOf); } }), [clientId]);

  useEffect(() => {
    if (!docId || exactDup) return;
    let stop = false;
    const started = Date.now();
    const tick = async () => {
      if (stop) return;
      try {
        const res = await fetch(`/api/documents/${docId}/status`, { cache: "no-store" });
        if (res.ok) {
          const body = (await res.json()) as Status;
          setS(body);
          if (body.done) return;
        }
      } catch { /* offline: keep trying */ }
      if (Date.now() - started > MAX_WAIT_MS) return setTimedOut(true);
      setTimeout(tick, POLL_MS);
    };
    tick();
    return () => { stop = true; };
  }, [docId, exactDup]);

  const e = s?.expense;
  let view: React.ReactNode;
  if (!docId) {
    view = online
      ? <Pending icon={<Loader2 className="size-7 animate-spin" />} title="Envoi du justificatif…" text="Gardez l’application ouverte quelques secondes." />
      : <Pending icon={<CloudOff className="size-7" />} title="Enregistré sur cet appareil" text="En attente d’envoi : il partira automatiquement dès le retour de la connexion." />;
  } else if (exactDup || s?.duplicateOf) {
    view = <Result tone="warning" icon={<Copy className="size-7" />} title="Déjà importé" text="Ce fichier a déjà été envoyé : aucune nouvelle dépense n’a été créée." href={`/expenses/${exactDup ?? s?.duplicateOf}`} cta="Voir la dépense existante" />;
  } else if (s?.stage === "ERROR") {
    view = <Result tone="danger" icon={<ShieldAlert className="size-7" />} title="Le traitement a échoué" text={`${s.error ?? "Erreur inconnue"}. Le justificatif est conservé ; vous pouvez relancer l’analyse depuis la boîte de réception.`} href="/inbox?tab=errors" cta="Voir dans la boîte de réception" />;
  } else if (s?.done && e && (e.validationStatus === "AUTO_VALIDATED" || e.validationStatus === "MANUALLY_VALIDATED")) {
    view = (
      <Result tone="success" icon={<Check className="size-8" strokeWidth={3} />} title="Dépense enregistrée automatiquement" text="Aucune action requise." href={`/expenses/${e.id}`} cta="Voir le détail">
        <ExpenseSummary e={e} />
      </Result>
    );
  } else if (s?.done && e) {
    view = (
      <Result tone="warning" icon={<AlertTriangle className="size-7" />} title={e.issues.length > 1 ? `${e.issues.length} points à vérifier` : "Un point à vérifier"} text={e.issues.slice(0, 2).join(" · ") || "Une confirmation rapide est nécessaire."} href={`/expenses/${e.id}`} cta="Vérifier maintenant">
        <ExpenseSummary e={e} />
      </Result>
    );
  } else if (s?.done) {
    view = <Result tone="warning" icon={<AlertTriangle className="size-7" />} title="Document à vérifier" text="Ce document ne ressemble pas à un justificatif de dépense." href="/inbox" cta="Ouvrir la boîte de réception" />;
  } else {
    view = (
      <Pending icon={<Check className="size-7" strokeWidth={3} />} title="Justificatif reçu" text="On s’occupe de tout. Vous pouvez fermer l’application : vous serez prévenu uniquement si une action est nécessaire." done>
        <p className="mt-5 flex items-center justify-center gap-2 text-xs text-white/60">{!timedOut && <Loader2 className="size-3.5 animate-spin" />}{timedOut ? "Le traitement prend plus de temps que prévu — il continue en arrière-plan." : STAGE_LABEL[s?.stage ?? "RECEIVED"] ?? "Traitement"}</p>
      </Pending>
    );
  }

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 z-50 flex flex-col bg-black/95 px-6 pb-[max(env(safe-area-inset-bottom),24px)] pt-[max(env(safe-area-inset-top),24px)] text-white backdrop-blur" role="status" aria-live="polite">
      <div className="grid flex-1 place-items-center">{view}</div>
      <div className="mx-auto grid w-full max-w-sm gap-2">
        <button onClick={onAnother} className="flex h-12 items-center justify-center gap-2 rounded-full bg-white font-medium text-black"><Camera className="size-5" />Scanner un autre justificatif</button>
        <Link href="/dashboard" className="flex h-12 items-center justify-center gap-2 rounded-full bg-white/10 font-medium"><Home className="size-5" />Retour au tableau de bord</Link>
      </div>
    </motion.div>
  );
}

function Pending({ icon, title, text, done, children }: { icon: React.ReactNode; title: string; text: string; done?: boolean; children?: React.ReactNode }) {
  return (
    <div className="max-w-sm text-center">
      <motion.span initial={{ scale: 0.6 }} animate={{ scale: 1 }} className={cn("mx-auto grid size-16 place-items-center rounded-full", done ? "bg-brand text-white" : "bg-white/10")}>{icon}</motion.span>
      <p className="mt-5 text-xl font-semibold">{title}</p>
      <p className="mt-2 text-sm text-white/70">{text}</p>
      {children}
    </div>
  );
}

function Result({ tone, icon, title, text, href, cta, children }: { tone: "success" | "warning" | "danger"; icon: React.ReactNode; title: string; text: string; href: string; cta: string; children?: React.ReactNode }) {
  return (
    <div className="w-full max-w-sm text-center">
      <motion.span initial={{ scale: 0.5 }} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 260, damping: 16 }}
        className={cn("mx-auto grid size-16 place-items-center rounded-full", tone === "success" ? "bg-emerald-500 text-white" : tone === "warning" ? "bg-amber-400 text-black" : "bg-rose-500 text-white")}>{icon}</motion.span>
      <p className="mt-5 text-xl font-semibold">{title}</p>
      <p className="mt-1.5 text-sm text-white/70">{text}</p>
      {children}
      <Link href={href} className="mt-4 inline-block text-sm font-medium text-white underline underline-offset-4">{cta}</Link>
    </div>
  );
}

function ExpenseSummary({ e }: { e: NonNullable<Status["expense"]> }) {
  return (
    <div className="mt-5 rounded-2xl bg-white/[0.07] p-4 text-left">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-medium">{e.merchant ?? "Fournisseur inconnu"}</p>
          <p className="text-xs text-white/60">{formatDate(e.date)}</p>
        </div>
        <div className="text-right">
          <p className="font-semibold tabular">{formatMoney(e.total, e.currency)}</p>
          {e.currency !== e.baseCurrency && <p className="text-xs tabular text-white/60">≈ {formatMoney(e.baseAmount, e.baseCurrency)}</p>}
        </div>
      </div>
      <div className="mt-3 flex items-center justify-between text-xs text-white/70">
        {e.category ? <span className="flex items-center gap-1.5"><span className="size-2 rounded-full" style={{ background: e.category.color }} />{e.category.name}</span> : <span>Sans catégorie</span>}
        {e.score != null && <span className="tabular">Fiabilité {e.score}/100</span>}
      </div>
    </div>
  );
}
