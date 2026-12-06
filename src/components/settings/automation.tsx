"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, Gauge, Loader2, Plane, ShieldCheck, UserCheck, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, NativeSelect } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { updateAutomationSettings } from "@/server/settings/actions";
import { cn } from "@/lib/utils";
import { Section, Stat, ToggleRow, useActionRunner } from "./kit";
import type { AutomationStats } from "@/server/automation/stats";

export type AutomationForm = {
  processingMode: "AUTOPILOT" | "SMART_REVIEW" | "MANUAL_REVIEW";
  autoAnalyze: boolean;
  autoCategorize: boolean;
  autoConvert: boolean;
  duplicateDetection: boolean;
  autoRetry: boolean;
  autoValidateScore: number;
  reviewScore: number;
  reviewAboveAmount: string | null;
  reviewCategoryIds: string[];
  reviewMerchantIds: string[];
  reviewCreditNotes: boolean;
};

const MODES = [
  { id: "AUTOPILOT", icon: Plane, title: "Autopilot", tag: "Automatisation maximale", text: "Tout est validé automatiquement dès que les contrôles essentiels sont satisfaits. Vous n’intervenez qu’en cas d’anomalie significative." },
  { id: "SMART_REVIEW", icon: ShieldCheck, title: "Vérification intelligente", tag: "Recommandé", text: "Les justificatifs fiables sont validés automatiquement ; seuls les cas ambigus, sensibles ou importants vous sont présentés, avec le champ précis à corriger." },
  { id: "MANUAL_REVIEW", icon: UserCheck, title: "Vérification manuelle", tag: "Contrôle intégral", text: "L’IA lit, contrôle et préremplit chaque dépense, mais rien n’est validé définitivement sans votre accord : les dépenses conformes sont marquées « Vérifiée par l’IA · à confirmer » et se valident en un clic." },
] as const;

export function AutomationSettingsForm({ initial, canEdit, baseCurrency, categories, merchants }: { initial: AutomationForm; canEdit: boolean; baseCurrency: string; categories: { id: string; name: string; color: string }[]; merchants: { id: string; name: string }[] }) {
  const router = useRouter();
  const { pending, run } = useActionRunner();
  const [f, setF] = useState<AutomationForm>(initial);
  const [addMerchant, setAddMerchant] = useState("");
  const dirty = JSON.stringify(f) !== JSON.stringify(initial);
  const set = <K extends keyof AutomationForm>(k: K, v: AutomationForm[K]) => setF((x) => ({ ...x, [k]: v }));
  const merchantName = useMemo(() => new Map(merchants.map((m) => [m.id, m.name])), [merchants]);
  const save = () => run(() => updateAutomationSettings({ ...f, reviewAboveAmount: f.reviewAboveAmount?.trim() ? f.reviewAboveAmount.trim().replace(",", ".") : null }), { onSuccess: () => router.refresh() });
  const footer = canEdit && (
    <>
      {dirty && <Button variant="ghost" onClick={() => setF(initial)}>Annuler</Button>}
      <Button disabled={pending || !dirty} onClick={save}>{pending && <Loader2 className="animate-spin" />}Enregistrer</Button>
    </>
  );

  return (
    <div className="space-y-6">
      <Section title="Mode de traitement" description="S’applique aux prochains justificatifs. Les dépenses déjà validées ne sont jamais modifiées." footer={footer}>
        <div role="radiogroup" className="grid gap-3 md:grid-cols-3">
          {MODES.map((m) => {
            const active = f.processingMode === m.id;
            return (
              <button key={m.id} type="button" role="radio" aria-checked={active} disabled={!canEdit} onClick={() => set("processingMode", m.id)}
                className={cn("relative rounded-2xl border p-4 text-left transition disabled:cursor-default", active ? "border-brand bg-brand-soft/40 ring-4 ring-[var(--ring)]" : "border-border hover:border-border-strong")}>
                <div className="flex items-center justify-between">
                  <span className={cn("grid size-9 place-items-center rounded-xl", active ? "bg-brand text-white" : "bg-surface-2 text-muted")}><m.icon className="size-4" /></span>
                  {active && <Check className="size-4 text-brand" />}
                </div>
                <div className="mt-3 font-semibold">{m.title}</div>
                <div className="text-[11px] font-medium uppercase tracking-wide text-brand">{m.tag}</div>
                <p className="mt-1.5 text-[13px] leading-relaxed text-muted">{m.text}</p>
              </button>
            );
          })}
        </div>
      </Section>

      <Section title="Automatisations" description="Chaque étape du traitement peut être désactivée individuellement." footer={footer}>
        <div className="divide-y divide-border">
          <ToggleRow label="Analyse automatique des documents" description="Chaque justificatif reçu est lu par l’IA (Mistral) dès son arrivée."><Switch disabled={!canEdit} checked={f.autoAnalyze} onCheckedChange={(v) => set("autoAnalyze", v)} /></ToggleRow>
          <ToggleRow label="Catégorisation automatique" description="Vos règles, puis vos corrections passées, la catégorie habituelle du fournisseur et enfin la suggestion de l’IA. Désactivée : seules vos règles explicites s’appliquent."><Switch disabled={!canEdit} checked={f.autoCategorize} onCheckedChange={(v) => set("autoCategorize", v)} /></ToggleRow>
          <ToggleRow label="Conversion automatique des devises" description="Taux historique BCE à la date de la transaction. Désactivée : chaque conversion doit être confirmée."><Switch disabled={!canEdit} checked={f.autoConvert} onCheckedChange={(v) => set("autoConvert", v)} /></ToggleRow>
          <ToggleRow label="Détection des doublons" description="Empreinte du fichier, image, numéro de facture, fournisseur, date et montant. Rien n’est jamais supprimé automatiquement."><Switch disabled={!canEdit} checked={f.duplicateDetection} onCheckedChange={(v) => set("duplicateDetection", v)} /></ToggleRow>
          <ToggleRow label="Nouvelle tentative automatique" description="En cas d’erreur technique (service d’IA indisponible, réseau) : jusqu’à 4 tentatives espacées progressivement."><Switch disabled={!canEdit} checked={f.autoRetry} onCheckedChange={(v) => set("autoRetry", v)} /></ToggleRow>
          <ToggleRow label="Copie dans Google Drive" description="Chaque justificatif et un tableau annuel de vos dépenses sont copiés dans votre propre Google Drive. Se règle par membre, avec une simple autorisation Google."><Button asChild variant="secondary" size="sm"><Link href="/settings/google-drive">Configurer</Link></Button></ToggleRow>
        </div>
      </Section>

      <Section title="Seuils de fiabilité" description="Score interne de 0 à 100, calculé à partir de contrôles objectifs (montant, devise, date, fournisseur, cohérence des montants, qualité, type de document, catégorie). C’est un indicateur opérationnel, pas une probabilité garantie." footer={footer}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Validation automatique à partir de" hint="Vérification intelligente uniquement. Recommandé : 95.">
            <div className="flex items-center gap-2"><Input type="number" min={50} max={100} disabled={!canEdit} value={f.autoValidateScore} onChange={(e) => set("autoValidateScore", Number(e.target.value))} className="w-24 tabular" /><span className="text-sm text-muted">/ 100</span></div>
          </Field>
          <Field label="Correction demandée sous" hint="Tous les modes. Recommandé : 75.">
            <div className="flex items-center gap-2"><Input type="number" min={0} max={100} disabled={!canEdit} value={f.reviewScore} onChange={(e) => set("reviewScore", Number(e.target.value))} className="w-24 tabular" /><span className="text-sm text-muted">/ 100</span></div>
          </Field>
        </div>
        <p className="mt-3 text-xs text-muted">Quel que soit le score, un contrôle essentiel non satisfait (montant, date ou devise introuvable, taux de change indisponible, doublon…) empêche toujours la validation automatique.</p>
      </Section>

      <Section title="Vérifications obligatoires" description="Vos règles priment toujours sur les décisions de l’IA, dans tous les modes." footer={footer}>
        <div className="space-y-5">
          <Field label={`Vérifier toute dépense au-dessus de (${baseCurrency})`} hint="Laisser vide pour ne pas fixer de seuil. Exemple : 5000.">
            <Input inputMode="decimal" disabled={!canEdit} placeholder="Aucun seuil" value={f.reviewAboveAmount ?? ""} onChange={(e) => set("reviewAboveAmount", e.target.value || null)} className="w-40 tabular" />
          </Field>
          <ToggleRow label="Vérifier les avoirs et remboursements" description="Les montants négatifs doivent être rattachés à la bonne dépense."><Switch disabled={!canEdit} checked={f.reviewCreditNotes} onCheckedChange={(v) => set("reviewCreditNotes", v)} /></ToggleRow>
          <Field label="Catégories toujours vérifiées">
            <div className="flex flex-wrap gap-1.5">
              {categories.map((c) => {
                const on = f.reviewCategoryIds.includes(c.id);
                return (
                  <button key={c.id} type="button" disabled={!canEdit} aria-pressed={on} onClick={() => set("reviewCategoryIds", on ? f.reviewCategoryIds.filter((x) => x !== c.id) : [...f.reviewCategoryIds, c.id])}
                    className={cn("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition", on ? "border-brand bg-brand-soft text-brand" : "border-border text-muted hover:text-fg")}>
                    <span className="size-1.5 rounded-full" style={{ background: c.color }} />{c.name}{on && <Check className="size-3" />}
                  </button>
                );
              })}
            </div>
          </Field>
          <Field label="Fournisseurs toujours vérifiés">
            <div className="flex flex-wrap items-center gap-1.5">
              {f.reviewMerchantIds.map((id) => (
                <span key={id} className="inline-flex items-center gap-1 rounded-full border border-border bg-surface-2 py-1 pl-2.5 pr-1 text-xs">
                  {merchantName.get(id) ?? "Fournisseur"}
                  {canEdit && <button aria-label="Retirer" onClick={() => set("reviewMerchantIds", f.reviewMerchantIds.filter((x) => x !== id))} className="rounded-full p-0.5 text-muted hover:bg-border"><X className="size-3" /></button>}
                </span>
              ))}
              {canEdit && (
                <NativeSelect value={addMerchant} onChange={(e) => { if (e.target.value) set("reviewMerchantIds", [...f.reviewMerchantIds, e.target.value]); setAddMerchant(""); }} className="w-56">
                  <option value="">+ Ajouter un fournisseur</option>
                  {merchants.filter((m) => !f.reviewMerchantIds.includes(m.id)).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                </NativeSelect>
              )}
              {!canEdit && !f.reviewMerchantIds.length && <span className="text-sm text-muted">Aucun</span>}
            </div>
          </Field>
        </div>
      </Section>

      <Section title="Notifications" description="Par défaut, vous n’êtes sollicité que lorsqu’une intervention est nécessaire.">
        <p className="text-sm text-muted">Choisissez entre toutes les notifications, uniquement les anomalies, un résumé quotidien ou hebdomadaire, ou l’essentiel seulement, dans <Link href="/settings/notifications" className="font-medium text-brand">Notifications</Link>.</p>
      </Section>
      {!canEdit && <p className="text-xs text-muted">Seuls les administrateurs de l’organisation peuvent modifier ces paramètres.</p>}
    </div>
  );
}

const fmtPct = (n: number | null) => (n == null ? "—" : `${n.toLocaleString("fr-FR")} %`);
const fmtDuration = (s: number | null) => (s == null ? "—" : s < 90 ? `${s} s` : `${Math.round(s / 60)} min`);

export function AutomationPerformance({ s }: { s: AutomationStats }) {
  return (
    <Section title="Performance de l’automatisation" description={`${s.days} derniers jours. Objectifs indicatifs : 90 % validés automatiquement, 8 % de vérifications rapides, 2 % de corrections — jamais au détriment de la fiabilité.`}>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Stat label="Documents reçus" value={s.received.toLocaleString("fr-FR")} hint={`${s.analyzed.toLocaleString("fr-FR")} analysés`} />
        <Stat label="Validés automatiquement" value={fmtPct(s.autoValidatedPct)} hint={`${s.counts.auto} dépense${s.counts.auto > 1 ? "s" : ""}`} />
        <Stat label="Vérifications" value={fmtPct(s.reviewPct)} hint={`${s.counts.review} en attente · ${s.counts.manual} validées par vous`} />
        <Stat label="Corrections nécessaires" value={fmtPct(s.correctionPct)} hint={`${s.counts.correction} document${s.counts.correction > 1 ? "s" : ""}`} />
        <Stat label="Précision des validations auto" value={fmtPct(s.autoPrecisionPct)} hint={`${s.correctedAfterAuto} corrigée${s.correctedAfterAuto > 1 ? "s" : ""} après coup`} />
        <Stat label="Doublons détectés" value={s.duplicates.toLocaleString("fr-FR")} />
        <Stat label="Temps de traitement" value={fmtDuration(s.medianSeconds)} hint={s.avgSeconds != null ? `médiane · moyenne ${fmtDuration(s.avgSeconds)}` : undefined} />
        <Stat label="Erreurs techniques" value={fmtPct(s.errorRatePct)} hint={`${s.errors} document${s.errors > 1 ? "s" : ""}`} />
        <Stat label="Coût moyen d’analyse" value={s.avgCostUsd ? `${Number(s.avgCostUsd).toLocaleString("fr-FR", { maximumFractionDigits: 4 })} $` : "—"} hint={`${Number(s.totalCostUsd).toLocaleString("fr-FR")} $ au total`} />
      </div>
      <p className="mt-3 flex items-center gap-1.5 text-xs text-muted"><Gauge className="size-3.5" />La précision mesure la part des dépenses validées automatiquement qui n’ont pas été corrigées ensuite.</p>
    </Section>
  );
}
