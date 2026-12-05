"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "../db";
import { action } from "../api";
import { audit } from "../audit";
import { requireContext } from "../tenancy";
import { decryptSecret } from "../crypto";
import { enqueueDriveSync } from "../jobs/queues";
import { revokeToken } from "../integrations/google-drive/oauth";
import { readConfig } from "../integrations/google-drive/layout";
import type { Prisma } from "@/generated/prisma/client";

const PATH = "/settings/google-drive";

async function mine() {
  const ctx = await requireContext();
  const integ = await db.integration.findUnique({ where: { organizationId_userId_type: { organizationId: ctx.orgId, userId: ctx.userId, type: "GOOGLE_DRIVE" } }, include: { credential: true } });
  return { ctx, integ };
}

export async function syncDriveNow() {
  return action(async () => {
    const { integ } = await mine();
    if (!integ?.credential || integ.status === "DISCONNECTED") throw new Error("Google Drive n’est pas connecté");
    await enqueueDriveSync(integ.id);
    revalidatePath(PATH);
  }, "Synchronisation lancée");
}

/** "org": every expense of the organisation (members allowed to export only); "mine": the member's own expenses. */
export async function setDriveScope(scope: "mine" | "org") {
  return action(async () => {
    const v = z.enum(["mine", "org"]).parse(scope);
    const { ctx, integ } = await mine();
    if (!integ) throw new Error("Google Drive n’est pas connecté");
    if (v === "org" && !ctx.can("export")) throw new Error("Vous n’avez pas l’autorisation d’exporter toutes les dépenses");
    const cfg = readConfig(integ.config);
    cfg.scope = v;
    await db.integration.update({ where: { id: integ.id }, data: { config: cfg as Prisma.InputJsonValue, lastSyncAt: null } }); // all yearly CSVs rebuilt
    if (integ.credential && integ.status !== "DISCONNECTED") await enqueueDriveSync(integ.id);
    revalidatePath(PATH);
  }, scope === "org" ? "Toute l’organisation sera copiée" : "Seules vos dépenses seront copiées");
}

/** Revokes Impekko's access. Files already copied stay in the user's Drive: nothing is deleted there. */
export async function disconnectDrive() {
  return action(async () => {
    const { ctx, integ } = await mine();
    if (!integ) return;
    const c = integ.credential;
    if (c) {
      const token = c.refreshTokenEncrypted ?? c.accessTokenEncrypted;
      await revokeToken(decryptSecret(token));
      await db.integrationCredential.delete({ where: { integrationId: integ.id } });
    }
    await db.integration.update({ where: { id: integ.id }, data: { status: "DISCONNECTED", lastError: null } });
    await audit({ orgId: ctx.orgId, userId: ctx.userId, action: "integration.google_drive.disconnected", entityType: "Integration", entityId: integ.id });
    revalidatePath(PATH);
  }, "Google Drive déconnecté. Les fichiers déjà copiés restent dans votre Drive.");
}
