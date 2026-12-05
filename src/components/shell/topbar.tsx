"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Camera, PenLine, Plus, Search, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dropdown, DropdownContent, DropdownItem, DropdownTrigger } from "@/components/ui/dropdown";
import { NotificationsButton } from "./notifications";
import { UserMenu, type MenuUser } from "./user-menu";
import { LogoMark } from "@/components/logo";

export function Topbar({ user, orgs, activeOrgId, superAdmin }: { user: MenuUser; orgs: { id: string; name: string }[]; activeOrgId: string; superAdmin?: boolean }) {
  const router = useRouter();
  return (
    <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-border bg-bg/80 px-4 backdrop-blur-xl sm:h-16 sm:gap-3 sm:px-6">
      <Link href="/dashboard" className="lg:hidden" aria-label="Accueil"><LogoMark className="size-7" /></Link>
      {/* On desktop, search and the account menu live in the sidebar. */}
      <button
        onClick={() => window.dispatchEvent(new Event("open-command"))}
        className="flex h-9 min-w-0 flex-1 items-center gap-2 rounded-lg border border-border bg-surface px-3 text-sm text-subtle shadow-card transition hover:border-border-strong sm:max-w-md lg:hidden"
      >
        <Search className="size-4" />
        <span className="min-w-0 flex-1 truncate text-left">Rechercher…</span>
      </button>
      <div className="ml-auto flex shrink-0 items-center gap-1.5 sm:gap-2">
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
        <div className="lg:hidden"><UserMenu variant="avatar" user={user} orgs={orgs} activeOrgId={activeOrgId} superAdmin={superAdmin} /></div>
      </div>
    </header>
  );
}
