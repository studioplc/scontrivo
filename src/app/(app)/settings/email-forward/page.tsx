import { requirePageContext } from "@/server/tenancy";
import { db } from "@/server/db";
import { PageHeader } from "@/components/ui/misc";
import { EmailForwardSettings } from "@/components/settings/email-forward";
import { ensureInboundToken, inboundAddress, inboundEnabled } from "@/server/inbound/address";

export const metadata = { title: "Reçus par e-mail" };

export default async function EmailForwardPage() {
  const ctx = await requirePageContext();
  const enabled = inboundEnabled();
  let address: string | null = null;
  let received = 0;
  if (enabled) {
    const member = await db.organizationMember.findUniqueOrThrow({ where: { organizationId_userId: { organizationId: ctx.orgId, userId: ctx.userId } }, select: { id: true } });
    address = inboundAddress(await ensureInboundToken(member.id));
    received = await db.document.count({ where: { organizationId: ctx.orgId, uploadedById: ctx.userId, source: "EMAIL_FORWARD" } });
  }
  return (
    <>
      <PageHeader title="Reçus par e-mail" description="Transférez vos factures et confirmations d’achat à votre adresse personnelle : elles arrivent dans Impekko et sont lues par l’IA." />
      <EmailForwardSettings enabled={enabled} address={address} received={received} />
    </>
  );
}
