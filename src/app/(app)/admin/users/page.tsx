import { ShieldCheck } from "lucide-react";
import { adminUsers } from "@/server/admin";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { formatBytes, formatDate, relativeTime } from "@/lib/utils";
import { int, ROLE, usd } from "@/components/admin/format";

export const metadata = { title: "Utilisateurs · Administration" };

export default async function AdminUsersPage() {
  const users = await adminUsers();
  const totals = users.reduce((t, u) => ({ docs: t.docs + u.documents, bytes: t.bytes + u.storageBytes, ai: t.ai + u.aiCost }), { docs: 0, bytes: 0, ai: 0 });
  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border px-5 py-3.5">
        <h2 className="text-[15px] font-semibold">{int(users.length)} utilisateur{users.length > 1 ? "s" : ""} inscrit{users.length > 1 ? "s" : ""}</h2>
        <span className="text-xs text-muted">{int(totals.docs)} documents · {formatBytes(totals.bytes)} · IA d’analyse {usd(totals.ai)}</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[900px] text-sm">
          <thead className="bg-surface-2/50 text-left text-xs text-muted">
            <tr>
              <th className="px-5 py-2 font-medium">Utilisateur</th>
              <th className="font-medium">Organisations</th>
              <th className="font-medium">Inscrit</th>
              <th className="font-medium">Dernière activité</th>
              <th className="text-right font-medium">Documents</th>
              <th className="text-right font-medium">Dépenses</th>
              <th className="text-right font-medium">Stockage</th>
              <th className="px-5 text-right font-medium" title="Coût des analyses de justificatifs envoyés par cet utilisateur">Coût IA</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {users.map((u) => (
              <tr key={u.id} className="align-top">
                <td className="px-5 py-2.5">
                  <div className="flex items-center gap-1.5 font-medium">{u.name}{u.superAdmin && <Badge tone="brand"><ShieldCheck className="size-3" />Super admin</Badge>}{u.twoFactor && <Badge tone="success">2FA</Badge>}</div>
                  <div className="text-xs text-muted">{u.email}</div>
                </td>
                <td className="py-2.5">
                  {u.orgs.length ? u.orgs.map((o) => <div key={o.id} className="text-xs"><span className={o.active ? "" : "text-subtle line-through"}>{o.name}</span> <span className="text-subtle">· {ROLE[o.role] ?? o.role}</span></div>) : <span className="text-xs text-subtle">Aucune (inscription non terminée)</span>}
                </td>
                <td className="py-2.5 text-xs text-muted">{formatDate(u.createdAt)}</td>
                <td className="py-2.5 text-xs text-muted">{u.lastSeen ? relativeTime(u.lastSeen) : "—"}</td>
                <td className="tabular py-2.5 text-right">{int(u.documents)}</td>
                <td className="tabular py-2.5 text-right">{int(u.expenses)}</td>
                <td className="tabular py-2.5 text-right">{formatBytes(u.storageBytes)}</td>
                <td className="tabular px-5 py-2.5 text-right">{usd(u.aiCost)}</td>
              </tr>
            ))}
            {!users.length && <tr><td colSpan={8} className="px-5 py-8 text-center text-muted">Aucun utilisateur.</td></tr>}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
