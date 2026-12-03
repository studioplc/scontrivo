import { requirePageContext } from "@/server/tenancy";
import { db } from "@/server/db";
import { PageHeader } from "@/components/ui/misc";
import { NotificationPrefs } from "@/components/settings/notifications";

export const metadata = { title: "Notifications" };

export default async function NotificationsPage() {
  const ctx = await requirePageContext();
  const s = await db.userSettings.findUnique({ where: { userId: ctx.userId } });
  return (
    <>
      <PageHeader title="Notifications" description="Choisissez comment être informé des justificatifs analysés, vérifications, doublons et approbations." />
      <NotificationPrefs initial={{ notifyInApp: s?.notifyInApp ?? true, notifyEmail: s?.notifyEmail ?? false, notifyPush: s?.notifyPush ?? false }} />
    </>
  );
}
