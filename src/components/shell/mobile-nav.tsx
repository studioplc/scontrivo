"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { MOBILE_NAV } from "./nav";
import { cn } from "@/lib/utils";
import { UserMenu, type MenuUsage, type MenuUser } from "./user-menu";

export function MobileNav({ user, orgs, activeOrgId, superAdmin, usage }: { user: MenuUser; orgs: { id: string; name: string }[]; activeOrgId: string; superAdmin?: boolean; usage?: MenuUsage | null }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Navigation mobile" className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-surface/90 backdrop-blur-xl pb-safe lg:hidden">
      <div className="mx-auto grid h-16 max-w-md grid-cols-5 items-center">
        {MOBILE_NAV.map((item) => {
          const active = pathname === item.href || (item.href !== "/dashboard" && pathname.startsWith(item.href));
          if (item.primary)
            return (
              <Link key={item.href} href={item.href} aria-label="Capturer un justificatif" className="flex justify-center">
                <span className="-mt-7 grid size-16 place-items-center rounded-full bg-brand text-white shadow-[0_10px_30px_-6px_var(--brand)] ring-4 ring-bg transition active:scale-95">
                  <item.icon className="size-7" strokeWidth={2} />
                </span>
              </Link>
            );
          return (
            <Link key={item.href} href={item.href} className={cn("flex flex-col items-center gap-1 py-2 text-[10.5px] font-medium", active ? "text-brand" : "text-muted")}>
              <item.icon className="size-[22px]" strokeWidth={active ? 2.2 : 1.8} />
              {item.label}
            </Link>
          );
        })}
        <div className="flex justify-center"><UserMenu variant="tab" user={user} orgs={orgs} activeOrgId={activeOrgId} superAdmin={superAdmin} usage={usage} /></div>
      </div>
    </nav>
  );
}
