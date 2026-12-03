"use client";
import { useState } from "react";
import { Switch } from "@/components/ui/switch";
import { updateNotificationPrefs } from "@/server/settings/actions";
import { Section, ToggleRow, useActionRunner } from "./kit";

export function NotificationPrefs({ initial }: { initial: { notifyInApp: boolean; notifyEmail: boolean; notifyPush: boolean } }) {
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
        <ToggleRow label="E-mail" description="Nécessite que votre administrateur ait configuré le SMTP."><Switch checked={v.notifyEmail} onCheckedChange={(c) => set("notifyEmail", c)} /></ToggleRow>
        <ToggleRow label="Notifications push" description="Sur cet appareil, si votre navigateur les prend en charge (PWA installée sur iOS 16.4 ou ultérieur)."><Switch checked={v.notifyPush} onCheckedChange={(c) => set("notifyPush", c)} /></ToggleRow>
      </div>
    </Section>
  );
}
