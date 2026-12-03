import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { requirePageContext } from "@/server/tenancy";
import { getUserT } from "@/i18n/server";
import { PageHeader } from "@/components/ui/misc";
import { Card } from "@/components/ui/card";
import { SETTINGS_ITEMS, descKey, groupKey, titleKey } from "@/components/settings/nav-items";
import { ROLE_LABELS } from "@/server/permissions";

export const metadata = { title: "Paramètres" };

export default async function SettingsHub() {
  const ctx = await requirePageContext();
  const { t } = await getUserT(ctx.userId);
  const visible = SETTINGS_ITEMS.filter((i) => !i.perm || ctx.can(i.perm));
  return (
    <>
      <PageHeader title={t("settings.title")} description={<>{t("settings.description")} <span className="text-subtle">· {ctx.org.name} · {ROLE_LABELS[ctx.role]}</span></>} />
      <div className="space-y-8">
        {(["personal", "workspace", "data"] as const).map((g) => (
          <section key={g}>
            <h2 className="mb-3 text-[11px] font-medium uppercase tracking-wide text-subtle">{t(groupKey(g))}</h2>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {visible.filter((i) => i.group === g).map((i) => (
                <Link key={i.href} href={i.href}>
                  <Card className="group flex items-center gap-4 p-4 transition hover:border-border-strong hover:shadow-pop">
                    <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand"><i.icon className="size-5" strokeWidth={1.8} /></div>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium">{t(titleKey(i.key))}</div>
                      <div className="line-clamp-2 text-xs text-muted">{t(descKey(i.key))}</div>
                    </div>
                    <ChevronRight className="size-4 text-subtle transition group-hover:translate-x-0.5" />
                  </Card>
                </Link>
              ))}
            </div>
          </section>
        ))}
      </div>
    </>
  );
}
