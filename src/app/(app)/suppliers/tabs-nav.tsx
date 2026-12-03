import Link from "next/link";
import { cn } from "@/lib/utils";

export function SuppliersTabs({ active }: { active: "suppliers" | "subscriptions" }) {
  const t = (href: string, label: string, on: boolean) => (
    <Link href={href} className={cn("rounded-md px-3 py-1 text-[13px] font-medium", on ? "bg-surface text-fg shadow-card" : "text-muted hover:text-fg")}>{label}</Link>
  );
  return <div className="mb-5 inline-flex gap-1 rounded-lg bg-surface-2 p-1">{t("/suppliers", "Fournisseurs", active === "suppliers")}{t("/suppliers/subscriptions", "Abonnements", active === "subscriptions")}</div>;
}
