import { requirePageContext } from "@/server/tenancy";
import { getUserT } from "@/i18n/server";
import { SettingsNav } from "@/components/settings/settings-nav";
import { SETTINGS_ITEMS, groupKey, titleKey } from "@/components/settings/nav-items";

export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requirePageContext();
  const { t } = await getUserT(ctx.userId);
  const items = SETTINGS_ITEMS.filter((i) => !i.perm || ctx.can(i.perm)).map((i) => ({ href: i.href, label: t(titleKey(i.key)), group: i.group, key: i.key }));
  const groups = { personal: t(groupKey("personal")), workspace: t(groupKey("workspace")), data: t(groupKey("data")) };
  return (
    <div className="flex flex-col lg:flex-row lg:gap-10">
      <SettingsNav items={items} groups={groups} />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
