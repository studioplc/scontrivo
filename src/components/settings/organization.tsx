"use client";
import { CountrySelect, TimezoneSelect } from "@/components/ui/geo-select";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Building2, Loader2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { CURRENCIES } from "@/lib/money";
import { updateOrganization, uploadOrgLogo } from "@/server/settings/actions";
import { Section, useActionRunner } from "./kit";

const MONTHS = ["Janvier", "Février", "Mars", "Avril", "Mai", "Juin", "Juillet", "Août", "Septembre", "Octobre", "Novembre", "Décembre"];
const currencyName = (code: string, fallback: string) => { try { return new Intl.DisplayNames(["fr"], { type: "currency" }).of(code) ?? fallback; } catch { return fallback; } };

export type OrgFormData = {
  name: string; logoUrl: string | null; address: string | null; country: string | null; companyId: string | null; taxInfo: string | null;
  baseCurrency: string; timezone: string; fiscalYearStartMonth: number; reimbursementPolicy: string | null;
  exportDateFormat: string; exportDecimalSeparator: string; exportIncludeReceipts: boolean; validatedCount: number;
};

export function OrganizationForm({ org }: { org: OrgFormData }) {
  const router = useRouter();
  const { pending, run } = useActionRunner();
  const [currency, setCurrency] = useState(org.baseCurrency);
  const [includeReceipts, setIncludeReceipts] = useState(org.exportIncludeReceipts);
  const logoRef = useRef<HTMLInputElement>(null);
  return (
    <form
      className="space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
        if (currency !== org.baseCurrency && !confirm(`Changer la devise de référence pour ${currency}\u00a0? Les dépenses validées conservent leurs montants figés en ${org.baseCurrency} — elles ne sont PAS reconverties.`)) return;
        run(() => updateOrganization({ ...f, baseCurrency: currency, exportIncludeReceipts: includeReceipts }), { onSuccess: () => router.refresh() });
      }}
    >
      <Section title="Société">
        <div className="mb-6 flex items-center gap-4">
          <div className="grid size-16 place-items-center overflow-hidden rounded-2xl border border-border bg-surface-2">
            {org.logoUrl ? <img src={org.logoUrl} alt="" className="size-full object-contain" /> : <Building2 className="size-6 text-muted" />}
          </div>
          <input ref={logoRef} type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" hidden onChange={(e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            const fd = new FormData();
            fd.set("file", file);
            run(() => uploadOrgLogo(fd), { onSuccess: () => router.refresh() });
          }} />
          <Button type="button" variant="secondary" size="sm" onClick={() => logoRef.current?.click()}><Upload />Importer un logo</Button>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Raison sociale"><Input name="name" defaultValue={org.name} required /></Field>
          <Field label="N° d’entreprise / BR"><Input name="companyId" defaultValue={org.companyId ?? ""} /></Field>
          <Field label="Adresse" className="sm:col-span-2"><Textarea name="address" defaultValue={org.address ?? ""} rows={2} /></Field>
          <Field label="Pays"><CountrySelect name="country" defaultValue={org.country} /></Field>
          <Field label="Fuseau horaire"><TimezoneSelect name="timezone" defaultValue={org.timezone} /></Field>
          <Field label="Informations fiscales" hint="ex. numéros d’immatriculation TVA/GST, numéro de dossier de l’impôt sur les bénéfices." className="sm:col-span-2"><Textarea name="taxInfo" defaultValue={org.taxInfo ?? ""} rows={2} /></Field>
        </div>
      </Section>
      <Section title="Finances">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Devise de référence" hint="Chaque dépense est convertie dans cette devise au taux historique.">
            <NativeSelect value={currency} onChange={(e) => setCurrency(e.target.value)}>{CURRENCIES.map((c) => <option key={c.code} value={c.code}>{c.code} — {currencyName(c.code, c.name)}</option>)}</NativeSelect>
          </Field>
          <Field label="Début de l’exercice fiscal"><NativeSelect name="fiscalYearStartMonth" defaultValue={org.fiscalYearStartMonth}>{MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}</NativeSelect></Field>
          {currency !== org.baseCurrency && (
            <div className="flex gap-2 rounded-xl bg-warning-soft p-3 text-sm text-warning sm:col-span-2">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              <span>Changer la devise de référence ne reconvertit pas les dépenses déjà validées ({org.validatedCount}). Leurs montants convertis restent figés en {org.baseCurrency}. Les nouvelles dépenses seront converties en {currency}.</span>
            </div>
          )}
          <Field label="Politique de remboursement" hint="Affichée aux employés lorsqu’ils soumettent leurs notes de frais." className="sm:col-span-2"><Textarea name="reimbursementPolicy" defaultValue={org.reimbursementPolicy ?? ""} rows={4} placeholder="ex. Repas jusqu’à 500 HKD par personne ; taxis après 22 h ; justificatif obligatoire au-delà de 100 HKD." /></Field>
        </div>
      </Section>
      <Section title="Préférences d’export" footer={<Button disabled={pending}>{pending && <Loader2 className="animate-spin" />}Enregistrer</Button>}>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Format de date"><NativeSelect name="exportDateFormat" defaultValue={org.exportDateFormat}><option value="YYYY-MM-DD">AAAA-MM-JJ</option><option value="DD/MM/YYYY">JJ/MM/AAAA</option><option value="MM/DD/YYYY">MM/JJ/AAAA</option></NativeSelect></Field>
          <Field label="Séparateur décimal"><NativeSelect name="exportDecimalSeparator" defaultValue={org.exportDecimalSeparator}><option value=".">Point (1234.50)</option><option value=",">Virgule (1234,50)</option></NativeSelect></Field>
          <div className="flex items-center gap-3 pt-6"><Switch checked={includeReceipts} onCheckedChange={setIncludeReceipts} id="inc" /><label htmlFor="inc" className="text-sm">Joindre les justificatifs aux notes de frais PDF</label></div>
        </div>
      </Section>
    </form>
  );
}
