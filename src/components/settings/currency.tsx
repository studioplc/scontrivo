"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, RefreshCw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, NativeSelect } from "@/components/ui/input";
import { CURRENCIES, formatMoney } from "@/lib/money";
import { formatDate } from "@/lib/utils";
import { fetchRateNow, updateCurrencySettings } from "@/server/settings/actions";
import { Section, useActionRunner } from "./kit";

const currencyName = (code: string, fallback: string) => { try { return new Intl.DisplayNames(["fr"], { type: "currency" }).of(code) ?? fallback; } catch { return fallback; } };

export function CurrencySettingsForm({ base, initial, hasFxKey, canEdit }: { base: string; initial: { favoriteCurrencies: string[]; fxConversionPolicy: string }; hasFxKey: boolean; canEdit: boolean }) {
  const router = useRouter();
  const { pending, run } = useActionRunner();
  const [fav, setFav] = useState(initial.favoriteCurrencies);
  const [policy, setPolicy] = useState(initial.fxConversionPolicy);
  const [fxKey, setFxKey] = useState("");
  const [add, setAdd] = useState("");
  return (
    <Section title="Conversion" description={`Devise de référence\u00a0: ${base} (modifiable dans Organisation). Les dépenses validées conservent le taux utilisé au moment de la validation.`}
      footer={canEdit && <Button disabled={pending} onClick={() => run(() => updateCurrencySettings({ favoriteCurrencies: fav, fxConversionPolicy: policy, fxApiKey: fxKey || null }), { onSuccess: () => { setFxKey(""); router.refresh(); } })}>{pending && <Loader2 className="animate-spin" />}Enregistrer</Button>}>
      <div className="space-y-5">
        <Field label="Devises favorites" hint="Affichées en premier dans les sélecteurs de devise et actualisées chaque jour.">
          <div className="flex flex-wrap items-center gap-2">
            {fav.map((c) => (
              <span key={c} className="inline-flex items-center gap-1 rounded-full border border-border bg-surface-2 py-1 pl-3 pr-1.5 text-sm tabular">
                {c}{canEdit && <button aria-label={`Retirer ${c}`} onClick={() => setFav(fav.filter((x) => x !== c))} className="rounded-full p-0.5 text-muted hover:bg-border"><X className="size-3" /></button>}
              </span>
            ))}
            {canEdit && (
              <NativeSelect value={add} onChange={(e) => { if (e.target.value) setFav([...fav, e.target.value]); setAdd(""); }} className="w-40">
                <option value="">+ Ajouter une devise</option>
                {CURRENCIES.filter((c) => !fav.includes(c.code)).map((c) => <option key={c.code} value={c.code}>{c.code} — {currencyName(c.code, c.name)}</option>)}
              </NativeSelect>
            )}
          </div>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Politique de conversion par défaut">
            <NativeSelect value={policy} disabled={!canEdit} onChange={(e) => setPolicy(e.target.value)}>
              <option value="transaction_date">Taux historique à la date de la transaction</option>
              <option value="bank_debit">Montant réellement débité par la banque, s’il est saisi</option>
              <option value="manual">Taux manuel</option>
            </NativeSelect>
          </Field>
          <Field label="Fournisseur de taux" hint="Taux de référence de la BCE via Frankfurter. Les week-ends et jours fériés utilisent le fixing précédent. Aucune clé API requise.">
            <Input value="Frankfurter (Banque centrale européenne)" disabled />
          </Field>
          {canEdit && (
            <Field label="Clé API du fournisseur (facultatif)" hint={hasFxKey ? "Une clé est enregistrée (chiffrée). Saisissez-en une nouvelle pour la remplacer." : "Nécessaire uniquement pour les fournisseurs commerciaux."} className="sm:col-span-2">
              <Input type="password" autoComplete="off" value={fxKey} onChange={(e) => setFxKey(e.target.value)} placeholder={hasFxKey ? "••••••••" : ""} />
            </Field>
          )}
        </div>
      </div>
    </Section>
  );
}

export function RateLookup({ base, favorites }: { base: string; favorites: string[] }) {
  const router = useRouter();
  const { pending, run } = useActionRunner();
  const [res, setRes] = useState<{ rate: string; rateDate: string; source: string } | null>(null);
  const [from, setFrom] = useState(favorites.find((c) => c !== base) ?? "USD");
  const today = new Date().toISOString().slice(0, 10);
  return (
    <Section title="Rechercher un taux" description="Récupère et met en cache le taux historique à une date donnée.">
      <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        run(() => fetchRateNow({ base: String(f.get("from")), quote: base, date: String(f.get("date")) }), { onSuccess: (d) => { setRes(d ?? null); router.refresh(); } });
      }}>
        <Field label="De"><NativeSelect name="from" value={from} onChange={(e) => setFrom(e.target.value)} className="w-28">{CURRENCIES.filter((c) => c.code !== base).map((c) => <option key={c.code}>{c.code}</option>)}</NativeSelect></Field>
        <Field label="Vers"><Input value={base} disabled className="w-24" /></Field>
        <Field label="Date"><Input type="date" name="date" defaultValue={today} max={today} /></Field>
        <Button variant="secondary" disabled={pending}>{pending ? <Loader2 className="animate-spin" /> : <RefreshCw />}Obtenir le taux</Button>
      </form>
      {res && (
        <div className="mt-4 rounded-xl bg-surface-2 p-4 text-sm">
          <div className="tabular text-lg font-semibold">1 {from} = {Number(res.rate).toLocaleString("fr-FR", { minimumFractionDigits: 6, maximumFractionDigits: 6 })} {base}</div>
          <div className="text-muted">Date de fixing\u00a0: {formatDate(res.rateDate)} · {res.source}</div>
          <div className="mt-2 text-muted">Exemple\u00a0: {formatMoney(120, from)} ≈ {formatMoney(120 * Number(res.rate), base)}</div>
        </div>
      )}
    </Section>
  );
}

export function FormatPreview({ base }: { base: string }) {
  const samples = [base, "USD", "EUR", "JPY", "CNY", "GBP"].filter((v, i, a) => a.indexOf(v) === i);
  return (
    <Section title="Format d’affichage" description="Les montants utilisent des chiffres tabulaires et le nombre de décimales ISO 4217 de chaque devise.">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {samples.map((c) => (
          <div key={c} className="rounded-xl border border-border p-3">
            <div className="text-xs text-muted">{c}</div>
            <div className="tabular font-medium">{formatMoney(1234567.891, c)}</div>
          </div>
        ))}
      </div>
    </Section>
  );
}
