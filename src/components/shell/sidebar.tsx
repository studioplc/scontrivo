"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Search } from "lucide-react";
import { motion } from "motion/react";
import { NAV } from "./nav";
import { UserMenu, type MenuUsage, type MenuUser } from "./user-menu";
import { Kbd } from "@/components/ui/misc";
import { Logo } from "@/components/logo";
import { cn } from "@/lib/utils";

export function Sidebar({ inboxCount, usage, superAdmin, user, orgs, activeOrgId }: { inboxCount: number; usage?: MenuUsage | null; superAdmin?: boolean; user: MenuUser; orgs: { id: string; name: string }[]; activeOrgId: string }) {
  const pathname = usePathname();
  return (
    <aside
      className="sticky top-0 hidden h-dvh w-[248px] shrink-0 flex-col border-r border-border bg-surface/60 backdrop-blur lg:flex"
    >
      <div className="flex h-16 items-center justify-between px-4">
        <Link href="/dashboard" aria-label="Tableau de bord"><Logo /></Link>
      </div>
      <div className="px-3 pb-3">
        <button
          onClick={() => window.dispatchEvent(new Event("open-command"))}
          aria-label="Rechercher"
          className={cn("flex h-9 w-full items-center gap-2 rounded-lg border border-border bg-surface px-2.5 text-[13px] text-subtle shadow-card transition hover:border-border-strong")}
        >
          <Search className="size-4 shrink-0" />
          <span className="min-w-0 flex-1 truncate text-left">Rechercher…</span><span className="flex gap-0.5"><Kbd>⌘</Kbd><Kbd>K</Kbd></span>
        </button>
      </div>
      <nav className="flex-1 space-y-0.5 overflow-y-auto px-3" aria-label="Navigation principale">
        {NAV.map((item) => {
          const active = pathname === item.href || pathname.startsWith(item.href + "/");
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "group relative flex h-9 items-center gap-3 rounded-lg px-2.5 text-[13.5px] font-medium text-muted transition-colors hover:bg-surface-2 hover:text-fg",
                active && "text-fg",
              )}
            >
              {active && <motion.span layoutId="nav-active" className="absolute inset-0 rounded-lg bg-surface-2" transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
              <item.icon className={cn("relative size-[18px] shrink-0", active && "text-brand")} strokeWidth={1.8} />
              <span className="relative flex-1 truncate">{item.label}</span>
              {item.badge === "inbox" && inboxCount > 0 && (
                <span className="relative rounded-full bg-brand px-1.5 text-[11px] font-semibold leading-[18px] text-white tabular">{inboxCount > 99 ? "99+" : inboxCount}</span>
              )}
            </Link>
          );
        })}
      </nav>
      <div className="border-t border-border p-3">
        <UserMenu variant="sidebar" user={user} orgs={orgs} activeOrgId={activeOrgId} superAdmin={superAdmin} usage={usage} />
      </div>
    </aside>
  );
}
