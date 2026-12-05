"use client";
import { useState } from "react";
import { Switch } from "@/components/ui/switch";
import { updateNotificationPrefs, updateNotifyMode } from "@/server/settings/actions";
import { cn } from "@/lib/utils";
import { Section, ToggleRow, useActionRunner } from "./kit";

export function NotificationPrefs({ initial, email }: { initial: { notifyInApp: boolean; notifyEmail: boolean; notifyPush: boolean }; email: string }) {
  const [v, setV] = useState(initial);
  const { run } = useActionRunner();
  const set = async (k: keyof typeof v, val: boolean) => {
    if (k === "notifyPush" && val && "Notification" in window) {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") return;
    }
    const next = { ...v, [k]: val };
    setV(next);
    run(() => updateNotificationPrefs(next));
  };
  return (
    <Section title="Canaux" description="Document analysé, vérification requise, doublons, échecs de synchronisation, décisions sur les notes de frais, remboursements, alertes de budget et de plafond IA.">
      <div className="divide-y divide-border">
        <ToggleRow label="Notifications dans l’application" description="Icône de cloche dans la barre supérieure."><Switch checked={v.notifyInApp} onCheckedChange={(c) => set("notifyInApp", c)} /></ToggleRow>
        <ToggleRow label="Notifications par e-mail" description={`Envoyées à ${email} : justificatifs traités (un seul e-mail par lot), notes de frais, remboursements et alertes.`}><Switch checked={v.notifyEmail} onCheckedChange={(c) => set("notifyEmail", c)} /></ToggleRow>
        <ToggleRow label="Notifications push" description="Sur cet appareil, si votre navigateur les prend en charge (PWA installée sur iOS 16.4 ou ultérieur)."><Switch checked={v.notifyPush} onCheckedChange={(c) => set("notifyPush", c)} /></ToggleRow>
      </div>
    </Section>
  );
}

const MODES = [
  { id: "ANOMALIES", title: "Uniquement les anomalies", text: "Recommandé. Vous n’êtes prévenu que lorsqu’une action de votre part est nécessaire." },
  { id: "ALL", title: "Toutes les notifications", text: "Y compris chaque dépense enregistrée automatiquement." },
  { id: "DAILY_DIGEST", title: "Résumé quotidien", text: "Un récapitulatif par jour ; seules les erreurs bloquantes arrivent immédiatement." },
  { id: "WEEKLY_DIGEST", title: "Résumé hebdomadaire", text: "Un récapitulatif par semaine ; seules les erreurs bloquantes arrivent immédiatement." },
  { id: "ESSENTIAL_ONLY", title: "L’essentiel seulement", text: "Uniquement les échecs de traitement qui bloquent un justificatif." },
] as const;

export function NotifyModePicker({ initial }: { initial: string }) {
  const [mode, setMode] = useState(initial);
  const { run } = useActionRunner();
  return (
    <Section title="Fréquence" description="Le traitement est automatique : choisissez quand vous voulez être sollicité.">
      <div role="radiogroup" className="grid gap-2">
        {MODES.map((m) => (
          <button key={m.id} type="button" role="radio" aria-checked={mode === m.id} onClick={() => { setMode(m.id); run(() => updateNotifyMode(m.id)); }}
            className={cn("flex items-start gap-3 rounded-xl border p-3 text-left transition", mode === m.id ? "border-brand bg-brand-soft/40" : "border-border hover:border-border-strong")}>
            <span className={cn("mt-0.5 grid size-4 shrink-0 place-items-center rounded-full border", mode === m.id ? "border-brand" : "border-border-strong")}>{mode === m.id && <span className="size-2 rounded-full bg-brand" />}</span>
            <span><span className="block text-sm font-medium">{m.title}</span><span className="block text-[13px] text-muted">{m.text}</span></span>
          </button>
        ))}
      </div>
    </Section>
  );
}
