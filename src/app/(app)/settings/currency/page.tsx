import Link from "next/link";
import { requirePageContext } from "@/server/tenancy";
import { db } from "@/server/db";
import { PageHeader } from "@/components/ui/misc";
import { Card } from "@/components/ui/card";
import { CurrencySettingsForm, FormatPreview, RateLookup } from "@/components/settings/currency";
import { formatDate } from "@/lib/utils";

export const metadata = { title: "Devises" };

export default async function CurrencyPage({ searchParams }: { searchParams: Promise<{ pair?: string }> }) {
  const ctx = await requirePageContext();
  const { pair } = await searchParams;
  const s = await db.organizationSettings.findUniqueOrThrow({ where: { organizationId: ctx.orgId } });
  const base = ctx.org.baseCurrency;
  const pairs = await db.exchangeRate.groupBy({ by: ["base", "quote"], _count: true, orderBy: { base: "asc" } });
  const [pb, pq] = (pair ?? "").split("-");
  const rates = await db.exchangeRate.findMany({
    where: pb && pq ? { base: pb, quote: pq } : { OR: [{ quote: base }, { base }] },
    orderBy: [{ rateDate: "desc" }, { fetchedAt: "desc" }],
    take: 60,
  });
  return (
    <>
      <PageHeader title="Devises" description="Comment les dépenses en devises étrangères sont converties dans votre devise de référence." />
      <div className="space-y-6">
        <CurrencySettingsForm base={base} canEdit={ctx.can("settings:org")} hasFxKey={!!s.fxApiKeyEncrypted} initial={{ favoriteCurrencies: s.favoriteCurrencies, fxConversionPolicy: s.fxConversionPolicy }} />
        <RateLookup base={base} favorites={s.favoriteCurrencies} />
        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4 sm:px-6">
            <div>
              <h2 className="text-[15px] font-semibold">Historique des taux</h2>
              <p className="text-sm text-muted">Les taux enregistrés ne sont jamais modifiés — les dépenses validées y font référence.</p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <Link href="/settings/currency" className={`rounded-full px-2.5 py-1 text-xs ${!pair ? "bg-brand text-white" : "bg-surface-2 text-muted"}`}>Tout {base}</Link>
              {pairs.slice(0, 16).map((p) => {
                const id = `${p.base}-${p.quote}`;
                return <Link key={id} href={`/settings/currency?pair=${id}`} className={`tabular rounded-full px-2.5 py-1 text-xs ${pair === id ? "bg-brand text-white" : "bg-surface-2 text-muted"}`}>{p.base}/{p.quote}</Link>;
              })}
            </div>
          </div>
          {rates.length === 0 ? <p className="px-6 py-10 text-center text-sm text-muted">Aucun taux en cache pour l’instant. Ils sont récupérés lors de la conversion des dépenses et actualisés chaque jour.</p> : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-surface-2/50 text-left text-xs text-muted"><tr><th className="px-6 py-2 font-medium">Date de fixing</th><th className="font-medium">Paire</th><th className="text-right font-medium">Taux</th><th className="px-6 font-medium">Source</th></tr></thead>
                <tbody className="divide-y divide-border">
                  {rates.map((r) => (
                    <tr key={r.id}><td className="px-6 py-2">{formatDate(r.rateDate)}</td><td className="tabular">{r.base}/{r.quote}</td><td className="tabular text-right">{Number(r.rate).toLocaleString("fr-FR", { minimumFractionDigits: 6, maximumFractionDigits: 6 })}</td><td className="px-6 text-muted">{r.source}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
        <FormatPreview base={base} />
      </div>
    </>
  );
}
