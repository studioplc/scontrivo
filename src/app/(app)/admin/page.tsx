import { adminOverview } from "@/server/admin";
import { Card } from "@/components/ui/card";
import { Stat } from "@/components/settings/kit";
import { formatBytes } from "@/lib/utils";
import { int, PURPOSE, usd } from "@/components/admin/format";

export const metadata = { title: "Administration" };

export default async function AdminOverviewPage() {
  const o = await adminOverview();
  const max = Math.max(...o.months.map((m) => m.cost), 0.000001);
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Utilisateurs inscrits" value={int(o.users)} hint={`+${int(o.users30)} sur 30 jours`} />
        <Stat label="Organisations" value={int(o.orgs)} hint={o.plans.length ? o.plans.map((p) => `${p.count} ${p.planId}`).join(" · ") : "aucun abonnement payant"} />
        <Stat label="Documents" value={int(o.docs)} hint={`+${int(o.docsMonth)} ce mois-ci · ${int(o.expenses)} dépenses`} />
        <Stat label="Stockage utilisé" value={formatBytes(o.storageBytes)} hint="originaux des documents" />
        <Stat label="Coût IA total" value={usd(o.aiCost)} hint={`${int(o.aiCalls)} appels · ${int(o.aiTokens)} jetons`} />
        <Stat label="Coût IA ce mois-ci" value={usd(o.aiCostMonth)} hint={`${int(o.aiCallsMonth)} appels`} />
        <Stat label="Coût IA moyen / document" value={o.docs ? usd(o.aiCost / o.docs) : "—"} hint="tous usages confondus" />
        <Stat label="Coût IA moyen / utilisateur" value={o.users ? usd(o.aiCost / o.users) : "—"} />
      </div>

      <Card className="p-5">
        <h2 className="text-[15px] font-semibold">Coût IA sur 12 mois</h2>
        <p className="text-xs text-muted">Estimation à partir des jetons consommés et des tarifs publics (USD).</p>
        <div className="mt-4 flex h-40 items-end gap-1.5">
          {o.months.map((m) => (
            <div key={m.month} className="flex flex-1 flex-col items-center gap-1" title={`${m.month} : ${usd(m.cost)} · ${m.calls} appels`}>
              <div className="w-full rounded-t bg-brand/80" style={{ height: `${Math.max((m.cost / max) * 100, m.cost > 0 ? 3 : 0)}%` }} />
              <span className="text-[10px] text-subtle">{m.month.slice(5)}</span>
            </div>
          ))}
        </div>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="overflow-hidden">
          <h2 className="border-b border-border px-5 py-3.5 text-[15px] font-semibold">Par modèle</h2>
          <table className="w-full text-sm">
            <thead className="bg-surface-2/50 text-left text-xs text-muted"><tr><th className="px-5 py-2 font-medium">Modèle</th><th className="text-right font-medium">Appels</th><th className="px-5 text-right font-medium">Coût</th></tr></thead>
            <tbody className="divide-y divide-border">
              {o.byModel.length ? o.byModel.map((r) => (
                <tr key={r.model}><td className="px-5 py-2"><div className="font-mono text-xs">{r.model}</div></td><td className="tabular text-right">{int(r.calls)}</td><td className="tabular px-5 text-right">{usd(r.cost)}</td></tr>
              )) : <tr><td colSpan={3} className="px-5 py-6 text-center text-muted">Aucun appel IA pour le moment.</td></tr>}
            </tbody>
          </table>
        </Card>
        <Card className="overflow-hidden">
          <h2 className="border-b border-border px-5 py-3.5 text-[15px] font-semibold">Par usage</h2>
          <table className="w-full text-sm">
            <thead className="bg-surface-2/50 text-left text-xs text-muted"><tr><th className="px-5 py-2 font-medium">Usage</th><th className="text-right font-medium">Appels</th><th className="px-5 text-right font-medium">Coût</th></tr></thead>
            <tbody className="divide-y divide-border">
              {o.byPurpose.length ? o.byPurpose.map((r) => (
                <tr key={r.purpose}><td className="px-5 py-2">{PURPOSE[r.purpose] ?? r.purpose}</td><td className="tabular text-right">{int(r.calls)}</td><td className="tabular px-5 text-right">{usd(r.cost)}</td></tr>
              )) : <tr><td colSpan={3} className="px-5 py-6 text-center text-muted">Aucun appel IA pour le moment.</td></tr>}
            </tbody>
          </table>
        </Card>
      </div>
      <p className="text-xs text-subtle">Les coûts d’une organisation supprimée disparaissent avec elle.</p>
    </div>
  );
}
