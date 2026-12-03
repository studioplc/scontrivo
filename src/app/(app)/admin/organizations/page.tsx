import { adminOrganizations } from "@/server/admin";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { formatBytes, formatDate } from "@/lib/utils";
import { int, usd } from "@/components/admin/format";

export const metadata = { title: "Organisations · Administration" };

export default async function AdminOrganizationsPage() {
  const orgs = await adminOrganizations();
  return (
    <Card className="overflow-hidden">
      <h2 className="border-b border-border px-5 py-3.5 text-[15px] font-semibold">{int(orgs.length)} organisation{orgs.length > 1 ? "s" : ""}</h2>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[900px] text-sm">
          <thead className="bg-surface-2/50 text-left text-xs text-muted">
            <tr>
              <th className="px-5 py-2 font-medium">Organisation</th>
              <th className="font-medium">Offre</th>
              <th className="text-right font-medium">Membres</th>
              <th className="text-right font-medium">Documents</th>
              <th className="text-right font-medium">Dépenses</th>
              <th className="text-right font-medium">Stockage</th>
              <th className="text-right font-medium">IA ce mois</th>
              <th className="px-5 text-right font-medium">IA total</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {orgs.map((o) => (
              <tr key={o.id}>
                <td className="px-5 py-2.5"><div className="font-medium">{o.name}</div><div className="text-xs text-muted">créée le {formatDate(o.createdAt)}</div></td>
                <td className="py-2.5"><Badge tone={o.plan.startsWith("free") ? "neutral" : "brand"}>{o.plan}</Badge></td>
                <td className="tabular py-2.5 text-right">{int(o.members)}</td>
                <td className="tabular py-2.5 text-right">{int(o.documents)}</td>
                <td className="tabular py-2.5 text-right">{int(o.expenses)}</td>
                <td className="tabular py-2.5 text-right">{formatBytes(o.storageBytes)}</td>
                <td className="tabular py-2.5 text-right">{usd(o.aiCostMonth)}</td>
                <td className="tabular px-5 py-2.5 text-right"><div>{usd(o.aiCost)}</div><div className="text-xs text-subtle">{int(o.aiCalls)} appels</div></td>
              </tr>
            ))}
            {!orgs.length && <tr><td colSpan={8} className="px-5 py-8 text-center text-muted">Aucune organisation.</td></tr>}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
