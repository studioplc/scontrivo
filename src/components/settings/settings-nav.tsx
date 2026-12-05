"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { cn } from "@/lib/utils";
import { SETTINGS_ITEMS } from "./nav-items";

export type NavEntry = { href: string; label: string; group: string; key: string };

export function SettingsNav({ items, groups }: { items: NavEntry[]; groups: Record<string, string> }) {
  const pathname = usePathname();
  const isHub = pathname === "/settings";
  return (
    <>
      {!isHub && (
        <Link href="/settings" className="mb-4 inline-flex items-center gap-1 self-start text-sm text-muted hover:text-fg lg:hidden">
          <ChevronLeft className="size-4" />Paramètres
        </Link>
      )}
      <nav aria-label="Paramètres" className="sticky top-24 hidden w-56 shrink-0 space-y-5 self-start lg:block">
        {Object.entries(groups).map(([g, label]) => (
          <div key={g}>
            <div className="mb-1.5 px-2.5 text-[11px] font-medium uppercase tracking-wide text-subtle">{label}</div>
            {items.filter((i) => i.group === g).map((i) => {
              const Icon = SETTINGS_ITEMS.find((s) => s.key === i.key)!.icon;
              const active = pathname === i.href || pathname.startsWith(i.href + "/");
              return (
                <Link key={i.href} href={i.href} className={cn("flex h-8 items-center gap-2.5 rounded-lg px-2.5 text-[13.5px] text-muted hover:bg-surface-2 hover:text-fg", active && "bg-surface-2 font-medium text-fg")}>
                  <Icon className={cn("size-4", active && "text-brand")} strokeWidth={1.8} />
                  {i.label}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>
    </>
  );
}
