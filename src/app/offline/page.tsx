import { WifiOff } from "lucide-react";
import Link from "next/link";

export const metadata = { title: "Hors ligne" };

export default function Offline() {
  return (
    <div className="grid min-h-dvh place-items-center p-6 text-center">
      <div>
        <WifiOff className="mx-auto mb-4 size-10 text-muted" />
        <h1 className="text-xl font-semibold">Vous êtes hors ligne</h1>
        <p className="mt-2 max-w-xs text-sm text-muted">Vous pouvez continuer à capturer des justificatifs — ils sont stockés en toute sécurité sur cet appareil et seront importés automatiquement dès le retour de la connexion.</p>
        <Link href="/capture" className="mt-6 inline-flex h-11 items-center rounded-lg bg-brand px-5 font-medium text-white">Ouvrir la capture</Link>
      </div>
    </div>
  );
}
