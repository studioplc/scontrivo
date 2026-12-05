"use client";
import { useState } from "react";
import { toast } from "sonner";
import { Copy, Mail, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Section, useActionRunner } from "./kit";
import { regenerateInboundAddress } from "@/server/inbound/actions";

export function EmailForwardSettings({ enabled, address: initial, received }: { enabled: boolean; address: string | null; received: number }) {
  const [address, setAddress] = useState(initial);
  const { pending, run } = useActionRunner();
  if (!enabled || !address)
    return (
      <Section title="Indisponible">
        <p className="text-sm text-muted">La réception des reçus par e-mail n’est pas encore activée sur ce serveur.</p>
      </Section>
    );
  const copy = () => { navigator.clipboard.writeText(address); toast.success("Adresse copiée"); };
  return (
    <div className="space-y-6">
      <Section title="Votre adresse personnelle" description="Elle est propre à vous et à cet espace. Ajoutez-la à vos contacts, ou indiquez-la comme adresse de facturation chez vos fournisseurs.">
        <div className="flex gap-2">
          <Input readOnly value={address} aria-label="Adresse de réception" className="font-mono text-sm" onFocus={(e) => e.target.select()} />
          <Button variant="secondary" onClick={copy}><Copy />Copier</Button>
        </div>
        <p className="mt-3 text-sm text-muted">{received ? `${received} document${received > 1 ? "s" : ""} reçu${received > 1 ? "s" : ""} par e-mail jusqu’ici.` : "Aucun document reçu par e-mail pour l’instant."}</p>
      </Section>

      <Section title="Comment ça marche">
        <ul className="space-y-2.5 text-sm">
          <li className="flex gap-2.5"><Mail className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden />Transférez l’e-mail tel quel : chaque PDF ou photo de reçu joint devient un justificatif, analysé comme une capture.</li>
          <li className="flex gap-2.5"><Mail className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden />Pas de pièce jointe ? Le message lui-même (confirmation de commande, course, réservation) est enregistré en PDF.</li>
          <li className="flex gap-2.5"><Mail className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden />Formats : PDF, JPG, PNG, WEBP, HEIC, TIFF. Les logos et signatures sont ignorés ; un fichier déjà importé n’est pas dupliqué.</li>
          <li className="flex gap-2.5"><Mail className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden />En cas de problème (aucun justificatif, fichier refusé), une notification vous prévient dans l’application.</li>
        </ul>
      </Section>

      <Section title="Changer d’adresse" description="Si l’adresse a été diffusée par erreur ou reçoit des messages indésirables, créez-en une nouvelle. L’ancienne cessera immédiatement de fonctionner." danger>
        <Button variant="secondary" disabled={pending} onClick={() => run(() => regenerateInboundAddress(), { onSuccess: (d) => d?.address && setAddress(d.address) })}><RefreshCw />Générer une nouvelle adresse</Button>
      </Section>
    </div>
  );
}
