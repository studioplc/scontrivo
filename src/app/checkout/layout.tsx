import Link from "next/link";
import { Logo } from "@/components/logo";

export default function CheckoutLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh bg-bg">
      <header className="mx-auto flex h-16 max-w-3xl items-center justify-between px-4 sm:px-6">
        <Link href="/dashboard" aria-label="Tableau de bord"><Logo /></Link>
        <Link href="/settings/billing" className="text-sm text-muted hover:text-fg">Facturation</Link>
      </header>
      <main className="mx-auto max-w-3xl px-4 pb-16 pt-4 sm:px-6">{children}</main>
    </div>
  );
}
