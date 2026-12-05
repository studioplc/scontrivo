"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const TABS = [
  { href: "/admin", label: "Vue d’ensemble" },
  { href: "/admin/users", label: "Utilisateurs" },
  { href: "/admin/organizations", label: "Organisations" },
  { href: "/admin/ai", label: "IA" },
  { href: "/admin/storage", label: "Stockage" },
  { href: "/admin/system", label: "Système" },
];

export function AdminNav() {
  const path = usePathname();
  return (
    <nav className="mb-6 flex gap-1 overflow-x-auto border-b border-border">
      {TABS.map((t) => {
        const active = t.href === "/admin" ? path === "/admin" : path.startsWith(t.href);
        return (
          <Link key={t.href} href={t.href} className={cn("-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-sm", active ? "border-brand font-medium text-fg" : "border-transparent text-muted hover:text-fg")}>
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
