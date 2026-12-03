import { ShieldCheck } from "lucide-react";
import { requireSuperAdmin } from "@/server/admin";
import { PageHeader } from "@/components/ui/misc";
import { AdminNav } from "@/components/admin/admin-nav";

export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const me = await requireSuperAdmin();
  return (
    <>
      <PageHeader title="Administration" description={<span className="inline-flex items-center gap-1.5"><ShieldCheck className="size-4 text-brand" />Super administrateur · {me.email} · toutes organisations confondues</span>} />
      <AdminNav />
      {children}
    </>
  );
}
