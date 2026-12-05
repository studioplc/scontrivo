"use server";
import { revalidatePath } from "next/cache";
import { db } from "@/server/db";
import { requireContext } from "@/server/tenancy";
import { action } from "@/server/api";
import { audit } from "@/server/audit";
import { inboundAddress, inboundEnabled, regenerateInboundToken } from "./address";

/** Replaces the personal address (e.g. it leaked or receives spam). The old one stops working at once. */
export async function regenerateInboundAddress() {
  return action(async () => {
    const ctx = await requireContext();
    if (!inboundEnabled()) throw new Error("La réception par e-mail n’est pas activée sur ce serveur");
    const member = await db.organizationMember.findUniqueOrThrow({ where: { organizationId_userId: { organizationId: ctx.orgId, userId: ctx.userId } }, select: { id: true } });
    const token = await regenerateInboundToken(member.id);
    await audit({ orgId: ctx.orgId, userId: ctx.userId, action: "inbound.address_regenerated" });
    revalidatePath("/settings/email-forward");
    return { address: inboundAddress(token) };
  }, "Nouvelle adresse créée — l’ancienne ne fonctionne plus");
}
