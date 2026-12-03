import Link from "next/link";
import { headers } from "next/headers";
import { auth } from "@/server/auth";
import { db } from "@/server/db";
import { sha256 } from "@/server/crypto";
import { ROLE_LABELS } from "@/server/permissions";
import { AuthShell } from "@/components/auth-shell";
import { Button } from "@/components/ui/button";
import { AcceptInvite } from "./accept";

export const metadata = { title: "Rejoindre l’espace" };

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const inv = await db.invitation.findUnique({ where: { tokenHash: sha256(token) }, include: { organization: { select: { name: true } } } });
  const session = await auth.api.getSession({ headers: await headers() });
  const back = `/invite/${encodeURIComponent(token)}`;
  if (!inv || inv.acceptedAt || inv.expiresAt < new Date())
    return <AuthShell title="Invitation indisponible" subtitle="Cette invitation est invalide, déjà utilisée ou expirée. Demandez-en une nouvelle à votre administrateur."><Button asChild variant="secondary"><Link href="/login">Aller à la connexion</Link></Button></AuthShell>;
  return (
    <AuthShell title={`Rejoindre ${inv.organization.name}`} subtitle={`Vous avez été invité en tant que ${ROLE_LABELS[inv.role]} (${inv.email}).`}>
      {session ? (
        session.user.email.toLowerCase() === inv.email.toLowerCase()
          ? <AcceptInvite token={token} />
          : <p className="text-sm text-muted">Vous êtes connecté en tant que {session.user.email}. Déconnectez-vous puis connectez-vous avec {inv.email} pour accepter.</p>
      ) : (
        <div className="space-y-3">
          <p className="text-sm text-muted">Connectez-vous ou créez un compte avec <strong className="text-fg">{inv.email}</strong>, puis revenez sur ce lien.</p>
          <div className="flex gap-2">
            <Button asChild><Link href={`/signup?next=${encodeURIComponent(back)}`}>Créer un compte</Link></Button>
            <Button asChild variant="secondary"><Link href={`/login?next=${encodeURIComponent(back)}`}>Se connecter</Link></Button>
          </div>
        </div>
      )}
    </AuthShell>
  );
}
