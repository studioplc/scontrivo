import "server-only";
import { db } from "@/server/db";
import { getT, normalizeLocale } from "./index";

export async function getUserT(userId: string) {
  const s = await db.userSettings.findUnique({ where: { userId }, select: { locale: true } });
  const locale = normalizeLocale(s?.locale);
  return { t: getT(locale), locale };
}
