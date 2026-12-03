"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCircle2, KeyRound, Loader2, PlugZap, XCircle } from "lucide-react";
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Button } from "@/components/ui/button";
import { Field, Input, NativeSelect } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { relativeTime } from "@/lib/utils";
import { removePlatformMistralKey, savePlatformMistralKey, testPlatformAi, updatePlatformAi } from "@/server/admin-actions";
import { Section, Stat, ToggleRow, useActionRunner } from "@/components/settings/kit";

type Model = { id: string; label: string; input: number; output: number };
type Config = { aiEnabled: boolean; aiAutoAnalyze: boolean; aiModel: string; aiReviewThreshold: number; aiMonthlyBudgetUsd: number };

export function PlatformAiConfig({ initial, models }: { initial: Config; models: Model[] }) {
  const router = useRouter();
  const [v, setV] = useState(initial);
  const { pending, run } = useActionRunner();
  const m = models.find((x) => x.id === v.aiModel);
  return (
    <Section title="Analyse par IA (Mistral)" description="S’applique à toutes les organisations et à tous les utilisateurs." footer={<Button disabled={pending} onClick={() => run(() => updatePlatformAi(v), { onSuccess: () => router.refresh() })}>{pending && <Loader2 className="animate-spin" />}Enregistrer</Button>}>
      <div className="divide-y divide-border">
        <ToggleRow label="Activer l’IA" description="Désactivée : aucun document n’est envoyé à Mistral et l’assistant est indisponible. Les utilisateurs saisissent leurs dépenses manuellement."><Switch checked={v.aiEnabled} onCheckedChange={(c) => setV({ ...v, aiEnabled: c })} /></ToggleRow>
        <ToggleRow label="Analyser automatiquement" description="Lance l’analyse dès l’arrivée d’un document. Sinon, les utilisateurs la lancent depuis leur boîte de réception."><Switch checked={v.aiAutoAnalyze} disabled={!v.aiEnabled} onCheckedChange={(c) => setV({ ...v, aiAutoAnalyze: c })} /></ToggleRow>
      </div>
      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <Field label="Modèle Mistral" hint={m ? `${m.input} $US / ${m.output} $US par million de jetons (entrée / sortie) · PDF : OCR Mistral, env. 0,004 $US par page` : undefined} className="sm:col-span-2">
          <NativeSelect value={v.aiModel} onChange={(e) => setV({ ...v, aiModel: e.target.value })}>{models.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</NativeSelect>
        </Field>
        <Field label="Plafond de dépenses mensuel (USD)" hint="Pour toute la plateforme. Une fois atteint, les nouvelles analyses et l’assistant sont suspendus jusqu’au mois suivant ou au relèvement du plafond.">
          <Input type="number" min={0} step={1} value={v.aiMonthlyBudgetUsd} onChange={(e) => setV({ ...v, aiMonthlyBudgetUsd: Number(e.target.value) })} className="tabular" />
        </Field>
        <Field label={`Seuil de vérification — ${Math.round(v.aiReviewThreshold * 100)} %`} hint="Les extractions dont la confiance est inférieure à ce seuil passent en « À vérifier ».">
          <input type="range" min={0.5} max={0.99} step={0.01} value={v.aiReviewThreshold} onChange={(e) => setV({ ...v, aiReviewThreshold: Number(e.target.value) })} className="w-full accent-[var(--brand)]" />
        </Field>
      </div>
    </Section>
  );
}

export function PlatformAiKey({ last4, source, envLast4 }: { last4: string | null; source: "admin" | "env" | null; envLast4: string | null }) {
  const router = useRouter();
  const { pending, run } = useActionRunner();
  const [editing, setEditing] = useState(false);
  const [test, setTest] = useState<{ ok: boolean; message: string } | null>(null);
  return (
    <Section title="Clé API Mistral" description="Chiffrée sur le serveur (AES-256-GCM). Elle n’est jamais réaffichée, jamais envoyée au navigateur ni au modèle.">
      <div className="mb-3 text-sm">
        {source === "admin" && <Badge tone="success" dot>Clé enregistrée ici utilisée</Badge>}
        {source === "env" && <Badge tone="brand" dot>Clé du fichier de configuration serveur utilisée (MISTRAL_API_KEY ••••{envLast4})</Badge>}
        {!source && <Badge tone="danger" dot>Aucune clé : l’IA est inactive</Badge>}
      </div>
      {last4 && !editing ? (
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 rounded-lg border border-border bg-surface-2 px-3 py-2 font-mono text-sm"><KeyRound className="size-4 text-muted" />••••••••{last4}</div>
          <Button variant="secondary" size="sm" onClick={() => setEditing(true)}>Remplacer la clé</Button>
          <Button variant="ghost" size="sm" disabled={pending} onClick={() => confirm(`Supprimer la clé enregistrée ?${envLast4 ? " La clé du fichier de configuration serveur prendra le relais." : " L’IA s’arrêtera pour tous les utilisateurs."}`) && run(removePlatformMistralKey, { onSuccess: () => router.refresh() })}>Supprimer la clé</Button>
        </div>
      ) : (
        <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => {
          e.preventDefault();
          const form = e.currentTarget;
          run(() => savePlatformMistralKey(String(new FormData(form).get("key"))), { onSuccess: () => { form.reset(); setEditing(false); router.refresh(); } });
        }}>
          <Field label={last4 ? "Nouvelle clé API Mistral" : "Clé API Mistral (La Plateforme)"} className="min-w-64 flex-1"><Input name="key" type="password" autoComplete="off" spellCheck={false} required /></Field>
          <Button disabled={pending}>Enregistrer la clé</Button>
          {last4 && <Button type="button" variant="ghost" onClick={() => setEditing(false)}>Annuler</Button>}
        </form>
      )}
      <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-border pt-4">
        <Button variant="secondary" size="sm" disabled={pending} onClick={() => run(testPlatformAi, { onSuccess: (r) => setTest((r as { ok: boolean; message: string } | undefined) ?? null) })}><PlugZap />Tester la connexion</Button>
        {test && <span className={`flex items-center gap-1.5 text-sm ${test.ok ? "text-success" : "text-danger"}`}>{test.ok ? <CheckCircle2 className="size-4" /> : <XCircle className="size-4" />}{test.message}</span>}
      </div>
    </Section>
  );
}

export type PlatformUsage = {
  calls: number; failed: number; inputTokens: number; outputTokens: number; cacheReadTokens: number; costUsd: number; projectedUsd: number; docsAnalysed: number;
  byMonth: { month: string; cost: number; calls: number }[];
  logs: { id: string; createdAt: string; org: string; model: string; purpose: string; inputTokens: number; outputTokens: number; costUsd: number; success: boolean; error: string | null }[];
  jobs: { id: string; createdAt: string; org: string; status: string; attempts: number; error: string | null }[];
};

const usd = (n: number) => new Intl.NumberFormat("fr-FR", { style: "currency", currency: "USD", currencyDisplay: "narrowSymbol", minimumFractionDigits: n > 0 && n < 1 ? 3 : 2, maximumFractionDigits: n > 0 && n < 1 ? 3 : 2 }).format(n);
const k = (n: number) => `${(n / 1000).toLocaleString("fr-FR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} k`;
const monthLabel = (m: string) => new Intl.DateTimeFormat("fr-FR", { month: "short", timeZone: "UTC" }).format(new Date(`${m}-01T00:00:00Z`));
const JOB_STATUS: Record<string, string> = { queued: "en file", running: "en cours", succeeded: "réussi", failed: "échoué", skipped: "suspendu" };
const PURPOSE: Record<string, string> = { extraction: "analyse", assistant: "assistant", insights: "analyses" };

export function PlatformAiUsage({ usage, budget, model }: { usage: PlatformUsage; budget: number; model: string }) {
  const pct = budget > 0 ? Math.min(100, (usage.costUsd / budget) * 100) : 100;
  return (
    <Section title="Consommation ce mois-ci" description={`Toutes organisations confondues · modèle ${model} · coûts estimés à partir des jetons consommés.`}>
      {pct >= 80 && (
        <div className="mb-4 flex gap-2 rounded-xl bg-warning-soft p-3 text-sm text-warning"><AlertTriangle className="size-4 shrink-0" />{pct >= 100 ? "Plafond mensuel atteint — les nouvelles analyses et l’assistant sont suspendus." : `${Math.round(pct)} % du plafond mensuel utilisé.`}</div>
      )}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Documents analysés" value={usage.docsAnalysed} />
        <Stat label="Appels API" value={usage.calls} hint={usage.failed ? `${usage.failed} en échec` : undefined} />
        <Stat label="Jetons (entrée / sortie)" value={`${k(usage.inputTokens)} / ${k(usage.outputTokens)}`} hint={usage.cacheReadTokens ? `${k(usage.cacheReadTokens)} en cache` : undefined} />
        <Stat label="Coût estimé" value={usd(usage.costUsd)} hint={`Projection ${usd(usage.projectedUsd)} · plafond ${usd(budget)}`} />
      </div>
      <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-surface-2"><div className={`h-full rounded-full ${pct >= 100 ? "bg-danger" : pct >= 80 ? "bg-warning" : "bg-brand"}`} style={{ width: `${pct}%` }} /></div>
      <div className="mt-6 h-44">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={usage.byMonth}>
            <XAxis dataKey="month" tickFormatter={monthLabel} tickLine={false} axisLine={false} fontSize={11} stroke="var(--fg-subtle)" />
            <YAxis tickLine={false} axisLine={false} fontSize={11} stroke="var(--fg-subtle)" tickFormatter={(v) => `${v} $`} width={44} />
            <Tooltip cursor={{ fill: "var(--surface-2)" }} contentStyle={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 10, fontSize: 12 }} labelFormatter={(l) => monthLabel(String(l))} formatter={(v) => [usd(Number(v)), "Coût"]} />
            <Bar dataKey="cost" fill="var(--brand)" radius={[6, 6, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <h3 className="mb-2 mt-6 text-sm font-medium">Analyses récentes</h3>
      {usage.jobs.length === 0 ? <p className="text-sm text-muted">Aucune analyse pour l’instant.</p> : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-muted"><th className="py-2 font-medium">Organisation</th><th className="font-medium">Statut</th><th className="font-medium">Tentatives</th><th className="font-medium">Date</th></tr></thead>
            <tbody className="divide-y divide-border">
              {usage.jobs.map((j) => (
                <tr key={j.id}>
                  <td className="max-w-56 py-2"><div className="truncate">{j.org}</div>{j.error && <div className="truncate text-xs text-danger" title={j.error}>{j.error}</div>}</td>
                  <td><Badge tone={j.status === "succeeded" ? "success" : j.status === "failed" ? "danger" : "brand"}>{JOB_STATUS[j.status] ?? j.status}</Badge></td>
                  <td className="tabular">{j.attempts}</td>
                  <td className="text-muted">{relativeTime(j.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <h3 className="mb-2 mt-6 text-sm font-medium">Journal des appels API</h3>
      {usage.logs.length === 0 ? <p className="text-sm text-muted">Aucun appel API pour l’instant.</p> : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-muted"><th className="py-2 font-medium">Date</th><th className="font-medium">Organisation</th><th className="font-medium">Usage</th><th className="font-medium">Modèle</th><th className="text-right font-medium">Jetons</th><th className="text-right font-medium">Coût</th></tr></thead>
            <tbody className="divide-y divide-border">
              {usage.logs.map((l) => (
                <tr key={l.id} className={l.success ? "" : "text-danger"}>
                  <td className="py-2 text-muted">{relativeTime(l.createdAt)}</td>
                  <td className="max-w-40 truncate">{l.org}</td>
                  <td>{PURPOSE[l.purpose] ?? l.purpose}{!l.success && <span className="block max-w-48 truncate text-xs" title={l.error ?? ""}>{l.error}</span>}</td>
                  <td className="font-mono text-xs">{l.model}</td>
                  <td className="tabular text-right">{(l.inputTokens + l.outputTokens).toLocaleString("fr-FR")}</td>
                  <td className="tabular text-right">{usd(l.costUsd)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Section>
  );
}
