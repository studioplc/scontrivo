import { requirePageContext } from "@/server/tenancy";
import { db } from "@/server/db";
import { PageHeader } from "@/components/ui/misc";
import { PasswordForm, ProfileForm, SessionsCard, TwoFactorCard } from "@/components/settings/profile";

export const metadata = { title: "Mon profil" };

export default async function ProfilePage() {
  const ctx = await requirePageContext();
  const [user, s] = await Promise.all([
    db.user.findUniqueOrThrow({ where: { id: ctx.userId }, select: { name: true, email: true, image: true, twoFactorEnabled: true } }),
    db.userSettings.findUnique({ where: { userId: ctx.userId } }),
  ]);
  return (
    <>
      <PageHeader title="Mon profil" description="Informations personnelles, préférences et sécurité du compte." />
      <div className="space-y-6">
        <ProfileForm user={user} settings={{ locale: s?.locale ?? "fr", timezone: s?.timezone ?? "Asia/Hong_Kong", theme: s?.theme ?? "system" }} />
        <PasswordForm />
        <TwoFactorCard enabled={!!user.twoFactorEnabled} />
        <SessionsCard />
      </div>
    </>
  );
}
