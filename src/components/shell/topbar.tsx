"use client";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTheme } from "next-themes";
import { Bell, CalendarDays, Camera, ChevronDown, LogOut, Monitor, Moon, PenLine, Plus, Search, Settings, Sun, Upload, Check, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dropdown, DropdownContent, DropdownItem, DropdownLabel, DropdownSeparator, DropdownTrigger } from "@/components/ui/dropdown";
import { Kbd } from "@/components/ui/misc";
import { authClient } from "@/lib/auth-client";
import { initials } from "@/lib/utils";
import { PERIODS } from "./period";
import { NotificationsButton } from "./notifications";
import { LogoMark } from "@/components/logo";

// Page → default period when the URL has none (must match each page's server default).
const PERIOD_PAGES: Record<string, string> = { "/dashboard": "this-month", "/analytics": "last-12m", "/expenses": "last-12m", "/receipts": "last-12m", "/suppliers": "all" };

export function Topbar({ user, orgs, activeOrgId, superAdmin }: { user: { name: string; email: string; image: string | null }; orgs: { id: string; name: string }[]; activeOrgId: string; superAdmin?: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const { theme, setTheme } = useTheme();
  const period = params.get("period") ?? PERIOD_PAGES[pathname] ?? "this-month";
  const showPeriod = pathname in PERIOD_PAGES;

  const setPeriod = (id: string) => {
    const sp = new URLSearchParams(params.toString());
    sp.set("period", id);
    sp.delete("page");
    router.push(`${pathname}?${sp.toString()}`);
  };

  return (
    <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-border bg-bg/80 px-4 backdrop-blur-xl sm:h-16 sm:gap-3 sm:px-6">
      <Link href="/dashboard" className="lg:hidden" aria-label="Accueil"><LogoMark className="size-7" /></Link>
      <button
        onClick={() => window.dispatchEvent(new Event("open-command"))}
        className="flex h-9 min-w-0 flex-1 items-center gap-2 rounded-lg border border-border bg-surface px-3 text-sm text-subtle shadow-card transition hover:border-border-strong sm:max-w-md"
      >
        <Search className="size-4" />
        <span className="min-w-0 flex-1 truncate text-left"><span className="sm:hidden">Rechercher…</span><span className="max-sm:hidden">Rechercher dépenses, fournisseurs, factures…</span></span>
        <span className="hidden gap-1 sm:flex"><Kbd>⌘</Kbd><Kbd>K</Kbd></span>
      </button>
      <div className="ml-auto flex shrink-0 items-center gap-1.5 sm:gap-2">
        {showPeriod && (
          <Dropdown>
            <DropdownTrigger asChild>
              <Button variant="secondary" size="sm" className="hidden md:inline-flex"><CalendarDays />{PERIODS.find((p) => p.id === period)?.label ?? "Ce mois-ci"}<ChevronDown className="text-muted" /></Button>
            </DropdownTrigger>
            <DropdownContent>
              {PERIODS.map((p) => (
                <DropdownItem key={p.id} onSelect={() => setPeriod(p.id)}>{p.id === period ? <Check /> : <span className="size-4" />}{p.label}</DropdownItem>
              ))}
            </DropdownContent>
          </Dropdown>
        )}
        <NotificationsButton />
        <Dropdown>
          <DropdownTrigger asChild>
            <Button size="sm" className="hidden sm:inline-flex"><Plus />Ajouter une dépense</Button>
          </DropdownTrigger>
          <DropdownContent className="w-56">
            <DropdownItem onSelect={() => router.push("/capture")}><Camera />Prendre une photo</DropdownItem>
            <DropdownItem onSelect={() => router.push("/inbox?upload=1")}><Upload />Importer des fichiers</DropdownItem>
            <DropdownItem onSelect={() => router.push("/expenses/new")}><PenLine />Saisir manuellement</DropdownItem>
          </DropdownContent>
        </Dropdown>
        <Dropdown>
          <DropdownTrigger asChild>
            <button className="grid size-9 place-items-center overflow-hidden rounded-full bg-gradient-to-br from-brand to-[#9b8cff] text-xs font-semibold text-white ring-2 ring-surface" aria-label="Menu du compte">
              {user.image ? <img src={user.image} alt="" className="size-full object-cover" /> : initials(user.name)}
            </button>
          </DropdownTrigger>
          <DropdownContent className="w-64">
            <div className="px-2.5 py-2">
              <div className="truncate text-sm font-medium">{user.name}</div>
              <div className="truncate text-xs text-muted">{user.email}</div>
            </div>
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
            <DropdownItem onSelect={async () => { await authClient.signOut(); router.replace("/login"); }}><LogOut />Se déconnecter</DropdownItem>
          </DropdownContent>
        </Dropdown>
      </div>
    </header>
  );
}
