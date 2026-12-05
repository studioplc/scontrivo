"use client";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { Check, ChevronsUpDown, LogOut, Monitor, Moon, Settings, ShieldCheck, Sun } from "lucide-react";
import { Dropdown, DropdownContent, DropdownItem, DropdownLabel, DropdownSeparator, DropdownTrigger } from "@/components/ui/dropdown";
import Link from "next/link";
import { authClient } from "@/lib/auth-client";
import { UsageMeter } from "@/components/billing/UsageMeter";
import { PLAN_NAME } from "@/components/billing/labels";
import type { PlanId } from "@/lib/plans";
import { cn, initials } from "@/lib/utils";

export type MenuUser = { name: string; email: string; image: string | null };
/** AI scan quota of the active organisation; `href` links to Billing for those who can manage it. */
export type MenuUsage = { planId: PlanId; used: number; limit: number; href: string | null };

function Avatar({ user, className }: { user: MenuUser; className?: string }) {
  return (
    <span className={cn("grid size-9 shrink-0 place-items-center overflow-hidden rounded-full bg-gradient-to-br from-brand to-[#9b8cff] text-xs font-semibold text-white ring-2 ring-surface", className)}>
      {user.image ? <img src={user.image} alt="" className="size-full object-cover" /> : initials(user.name)}
    </span>
  );
}

/**
 * Account menu: identity, organisation switch, theme, Settings, Administration (super admins), sign out.
 * variant "sidebar" = full-width row at the bottom of the desktop sidebar; "tab" = last item of the mobile bottom bar;
 * "avatar" = round button.
 */
export function UserMenu({ user, orgs, activeOrgId, superAdmin, variant, usage }: { user: MenuUser; orgs: { id: string; name: string }[]; activeOrgId: string; superAdmin?: boolean; variant: "sidebar" | "avatar" | "tab"; usage?: MenuUsage | null }) {
  const router = useRouter();
  const { theme, setTheme } = useTheme();
  return (
    <Dropdown>
      <DropdownTrigger asChild>
        {variant === "tab" ? (
          <button aria-label="Menu du compte" className="flex flex-col items-center gap-1 py-2 text-[10.5px] font-medium text-muted data-[state=open]:text-brand">
            <Avatar user={user} className="size-[26px] text-[10px] ring-0" />
            Profil
          </button>
        ) : variant === "avatar" ? (
          <button className="rounded-full" aria-label="Menu du compte"><Avatar user={user} /></button>
        ) : (
          <button
            aria-label="Menu du compte"
            className="flex w-full items-center gap-2.5 rounded-xl p-1.5 text-left transition-colors hover:bg-surface-2 data-[state=open]:bg-surface-2"
          >
            <Avatar user={user} className="size-8" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-medium">{user.name}</span>
              <span className="block truncate text-[11px] text-muted">{orgs.find((o) => o.id === activeOrgId)?.name ?? user.email}</span>
            </span>
            <ChevronsUpDown className="size-4 shrink-0 text-muted" aria-hidden />
          </button>
        )}
      </DropdownTrigger>
      <DropdownContent className="w-64" side={variant === "avatar" ? "bottom" : "top"} align={variant === "sidebar" ? "start" : "end"}>
        <div className="px-2.5 py-2">
          <div className="truncate text-sm font-medium">{user.name}</div>
          <div className="truncate text-xs text-muted">{user.email}</div>
        </div>
        {usage && (
          <div className="px-1 pb-1">
            {usage.href ? (
              <Link href={usage.href} className="block rounded-lg px-1.5 py-2 hover:bg-surface-2"><ScanMeter usage={usage} /></Link>
            ) : (
              <div className="px-1.5 py-2"><ScanMeter usage={usage} /></div>
            )}
          </div>
        )}
        <DropdownSeparator />
        {orgs.length > 1 && (
          <>
            <DropdownLabel>Organisations</DropdownLabel>
            {orgs.map((o) => (
              <DropdownItem key={o.id} onSelect={async () => { await fetch("/api/organizations/switch", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ orgId: o.id }) }); router.refresh(); }}>
                {o.id === activeOrgId ? <Check /> : <span className="size-4" />}<span className="truncate">{o.name}</span>
              </DropdownItem>
            ))}
            <DropdownSeparator />
          </>
        )}
        <DropdownLabel>Thème</DropdownLabel>
        <div className="grid grid-cols-3 gap-1 px-1 pb-1">
          {([["light", Sun], ["dark", Moon], ["system", Monitor]] as const).map(([t, I]) => (
            <button key={t} onClick={() => setTheme(t)} className={`flex flex-col items-center gap-1 rounded-lg py-2 text-[11px] ${theme === t ? "bg-surface-2 text-fg" : "text-muted hover:bg-surface-2"}`}><I className="size-4" />{t === "system" ? "Auto" : t === "light" ? "Clair" : "Sombre"}</button>
          ))}
        </div>
        <DropdownSeparator />
        <DropdownItem onSelect={() => router.push("/settings")}><Settings />Paramètres</DropdownItem>
        {superAdmin && <DropdownItem onSelect={() => router.push("/admin")}><ShieldCheck />Administration</DropdownItem>}
        <DropdownSeparator />
        <DropdownItem onSelect={async () => { await authClient.signOut(); router.replace("/login"); }}><LogOut />Se déconnecter</DropdownItem>
      </DropdownContent>
    </Dropdown>
  );
}

function ScanMeter({ usage }: { usage: MenuUsage }) {
  return <UsageMeter compact label={`Scans IA · ${PLAN_NAME[usage.planId]}`} used={usage.used} limit={usage.limit} unit="ce mois-ci" />;
}
