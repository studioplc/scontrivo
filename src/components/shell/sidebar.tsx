"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { PanelLeftClose, PanelLeftOpen, Sparkles } from "lucide-react";
import { motion } from "motion/react";
import { ADMIN_NAV, NAV } from "./nav";
import { Logo } from "@/components/logo";
import { cn } from "@/lib/utils";
import { UsageMeter } from "@/components/billing/UsageMeter";
import { PLAN_NAME } from "@/components/billing/labels";
import type { PlanId } from "@/lib/plans";

type SidebarUsage = { planId: PlanId; used: number; limit: number; href: string | null };

export function Sidebar({ inboxCount, orgName, usage, superAdmin }: { inboxCount: number; orgName: string; usage?: SidebarUsage | null; superAdmin?: boolean }) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    try { setCollapsed(localStorage.getItem("sidebar:collapsed") === "1"); } catch {}
  }, []);
  const toggle = () => {
    setCollapsed((c) => {
      try { localStorage.setItem("sidebar:collapsed", c ? "0" : "1"); } catch {}
      return !c;
    });
  };
  return (
    <motion.aside
      animate={{ width: collapsed ? 72 : 248 }}
      transition={{ type: "spring", stiffness: 400, damping: 38 }}
      className="sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-border bg-surface/60 backdrop-blur lg:flex"
    >
      <div className={cn("flex h-16 items-center px-4", collapsed ? "justify-center" : "justify-between")}>
        <Link href="/dashboard" aria-label="Tableau de bord"><Logo collapsed={collapsed} /></Link>
      </div>
      {!collapsed && <div className="mx-4 mb-3 truncate rounded-lg bg-surface-2 px-3 py-2 text-xs text-muted" title={orgName}>{orgName}</div>}
      <nav className="flex-1 space-y-0.5 overflow-y-auto px-3" aria-label="Navigation principale">
        {(superAdmin ? [...NAV, ADMIN_NAV] : NAV).map((item) => {
          const active = pathname === item.href || pathname.startsWith(item.href + "/");
          return (
            <Link
              key={item.href}
              href={item.href}
              title={collapsed ? item.label : undefined}
              className={cn(
                "group relative flex h-9 items-center gap-3 rounded-lg px-2.5 text-[13.5px] font-medium text-muted transition-colors hover:bg-surface-2 hover:text-fg",
                active && "text-fg",
                collapsed && "justify-center px-0",
              )}
            >
              {active && <motion.span layoutId="nav-active" className="absolute inset-0 rounded-lg bg-surface-2" transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
              <item.icon className={cn("relative size-[18px] shrink-0", active && "text-brand")} strokeWidth={1.8} />
              {!collapsed && <span className="relative flex-1 truncate">{item.label}</span>}
              {item.badge === "inbox" && inboxCount > 0 && (
                <span className={cn("relative rounded-full bg-brand px-1.5 text-[11px] font-semibold leading-[18px] text-white tabular", collapsed && "absolute right-1.5 top-1 px-1 text-[9px] leading-[14px]")}>{inboxCount > 99 ? "99+" : inboxCount}</span>
              )}
            </Link>
          );
        })}
      </nav>
      <div className="space-y-2 p-3">
        {!collapsed && usage && <ScanUsage usage={usage} />}
        {!collapsed && (
          <Link href="/assistant" className="flex items-center gap-2.5 rounded-xl border border-border bg-gradient-to-br from-brand-soft to-transparent p-3 text-[13px] hover:border-brand/40">
            <Sparkles className="size-4 text-brand" />
            <span><span className="block font-medium">Interrogez vos dépenses</span><span className="text-xs text-muted">Assistant IA</span></span>
          </Link>
        )}
        <button onClick={toggle} className="flex h-9 w-full items-center justify-center gap-2 rounded-lg text-muted hover:bg-surface-2 hover:text-fg" aria-label={collapsed ? "Déplier la barre latérale" : "Replier la barre latérale"}>
          {collapsed ? <PanelLeftOpen className="size-4" /> : <><PanelLeftClose className="size-4" /><span className="text-xs">Replier</span></>}
        </button>
      </div>
    </motion.aside>
  );
}

/** Compact scan-quota indicator (links to Billing for Owners / Admins). */
function ScanUsage({ usage }: { usage: SidebarUsage }) {
  const body = <UsageMeter compact label={`Scans IA · ${PLAN_NAME[usage.planId]}`} used={usage.used} limit={usage.limit} unit="ce mois-ci" />;
  return usage.href ? (
    <Link href={usage.href} className="block rounded-xl border border-border p-3 hover:border-border-strong">{body}</Link>
  ) : (
    <div className="rounded-xl border border-border p-3">{body}</div>
  );
}
