"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Archive, Banknote, Building2, CreditCard, Landmark, Link2, Pencil, Plus, ScanLine, Smartphone, Star, Ticket, Trash2, Wallet, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, NativeSelect } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { formatMoney } from "@/lib/money";
import { PM_COLORS, PM_NETWORKS, PM_NETWORK_LABELS, PM_TYPES, PM_TYPE_LABELS, PM_TYPE_SHORT, isCardType, type PmType } from "@/lib/payment-methods";
import { assignPastByCard, deletePaymentMethod, savePaymentMethod, setDefaultPaymentMethod } from "@/server/settings/payment-method-actions";
import { Section, useActionRunner } from "./kit";

export type PmRow = {
  id: string; label: string; type: string; network: string | null; last4: string | null; isCompanyPaid: boolean; color: string; archived: boolean;
  scope: "personal" | "shared"; isDefault: boolean; count90: number; total90: string; pendingPast: number;
};

const TYPE_ICON: Record<string, typeof CreditCard> = {
  credit_card: CreditCard, debit_card: CreditCard, company_card: Building2, cash: Banknote, bank_transfer: Landmark,
  mobile_wallet: Smartphone, prepaid: Ticket, check: FileText, other: Wallet,
};

/** Small card-like swatch: colour, type icon and, for cards, network + last 4 digits. */
export function PaymentMethodSwatch({ type, color, last4, network, className }: { type: string; color: string; last4?: string | null; network?: string | null; className?: string }) {
  const Icon = TYPE_ICON[type] ?? Wallet;
  return (
    <span
      className={cn("relative inline-flex h-9 w-14 shrink-0 flex-col justify-between overflow-hidden rounded-lg p-1.5 text-white shadow-sm", className)}
      style={{ background: `linear-gradient(135deg, ${color}, color-mix(in srgb, ${color} 65%, #000))` }}
      aria-hidden
    >
      <span className="flex items-center justify-between">
        <Icon className="size-3 opacity-90" />
        {network && <span className="text-[7px] font-semibold uppercase tracking-wide opacity-80">{network === "mastercard" ? "MC" : network === "amex" ? "AMEX" : network}</span>}
      </span>
      {last4 ? <span className="font-mono text-[9px] leading-none tracking-wider">•• {last4}</span> : <span className="h-[9px]" />}
    </span>
  );
}

export function PaymentMethodsManager({ rows, canManageShared, currency }: { rows: PmRow[]; canManageShared: boolean; currency: string }) {
  const [editing, setEditing] = useState<Partial<PmRow> | null>(null);
  const personal = rows.filter((r) => r.scope === "personal");
  const shared = rows.filter((r) => r.scope === "shared");
  const hasDefault = rows.some((r) => r.isDefault);

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-3 rounded-2xl border border-brand/20 bg-brand/5 p-4 text-sm">
        <ScanLine className="mt-0.5 size-5 shrink-0 text-brand" />
        <div>
          <p className="font-medium">Reconnaissance automatique</p>
          <p className="mt-0.5 text-muted">
            Quand un reçu indique les 4 derniers chiffres d’une carte, la dépense est associée à la bonne carte. Sinon DolceBazar s’appuie sur le type de paiement lu (espèces, Alipay…) puis sur votre moyen <strong className="font-medium text-foreground">par défaut</strong>.
            Attribuez une carte sans numéro à un reçu qui en montre un : ses 4 chiffres sont retenus pour la suite.
          </p>
          {!hasDefault && <p className="mt-2 text-amber-700 dark:text-amber-300">Astuce : choisissez un moyen par défaut (étoile) pour que vos dépenses soient toujours rattachées.</p>}
        </div>
      </div>

      <Section
        title="Mes moyens de paiement"
        description="Visibles par vous seul (et par les administrateurs dans les exports et analyses)."
        footer={<Button size="sm" onClick={() => setEditing({ scope: "personal", type: "credit_card", color: PM_COLORS[0] })}><Plus />Ajouter</Button>}
      >
        <MethodList rows={personal} canEdit currency={currency} onEdit={setEditing} empty="Ajoutez votre carte, vos espèces ou votre portefeuille mobile." />
      </Section>

      <Section
        title="Partagés par l’organisation"
        description="Cartes société et moyens communs, disponibles pour tous les membres."
        footer={canManageShared ? <Button size="sm" variant="secondary" onClick={() => setEditing({ scope: "shared", type: "company_card", isCompanyPaid: true, color: PM_COLORS[1] })}><Plus />Ajouter un moyen partagé</Button> : undefined}
      >
        <MethodList rows={shared} canEdit={canManageShared} currency={currency} onEdit={setEditing} empty="Aucun moyen partagé." />
      </Section>

      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        {editing && <MethodDialog initial={editing} canManageShared={canManageShared} onDone={() => setEditing(null)} />}
      </Dialog>
    </div>
  );
}

function MethodList({ rows, canEdit, currency, onEdit, empty }: { rows: PmRow[]; canEdit: boolean; currency: string; onEdit: (r: PmRow) => void; empty: string }) {
  const router = useRouter();
  const { run, pending } = useActionRunner();
  if (!rows.length) return <p className="text-sm text-muted">{empty}</p>;
  return (
    <ul className="-my-2 divide-y divide-border">
      {rows.map((r) => (
        <li key={r.id} className={cn("py-3", r.archived && "opacity-55")}>
          <div className="flex items-center gap-3">
            <PaymentMethodSwatch type={r.type} color={r.color} last4={r.last4} network={r.network} />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="truncate text-sm font-medium">{r.label}</span>
                {r.isDefault && <Badge tone="brand">Par défaut</Badge>}
                {r.isCompanyPaid && <Badge>Payé par la société</Badge>}
                {r.archived && <Badge>Archivé</Badge>}
              </div>
              <div className="truncate text-xs text-muted">
                {PM_TYPE_SHORT[r.type as PmType] ?? r.type}{r.last4 ? ` · •••• ${r.last4}` : ""}
                {" · "}{r.count90 ? `${r.count90} dépense${r.count90 > 1 ? "s" : ""} · ${formatMoney(r.total90, currency)} sur 90 j` : "pas utilisé ces 90 derniers jours"}
              </div>
            </div>
            <div className="flex shrink-0 gap-0.5">
              {!r.archived && (
                <Button variant="ghost" size="icon-sm" aria-label={r.isDefault ? "Retirer le moyen par défaut" : "Définir par défaut"} title={r.isDefault ? "Retirer le moyen par défaut" : "Définir par défaut"} disabled={pending}
                  onClick={() => run(() => setDefaultPaymentMethod(r.isDefault ? null : r.id), { onSuccess: () => router.refresh() })}>
                  <Star className={cn(r.isDefault && "fill-brand text-brand")} />
                </Button>
              )}
              {canEdit && <Button variant="ghost" size="icon-sm" aria-label="Modifier" onClick={() => onEdit(r)}><Pencil /></Button>}
              {canEdit && (
                <Button variant="ghost" size="icon-sm" aria-label="Supprimer" disabled={pending}
                  onClick={() => confirm(`Supprimer « ${r.label} » ? S’il est déjà utilisé, il sera archivé pour conserver l’historique.`) && run(() => deletePaymentMethod(r.id), { silent: true, onSuccess: () => router.refresh() })}>
                  {r.count90 ? <Archive /> : <Trash2 />}
                </Button>
              )}
            </div>
          </div>
          {canEdit && r.pendingPast > 0 && (
            <div className="ml-[68px] mt-2 flex flex-wrap items-center gap-2 rounded-xl bg-surface-2 px-3 py-2 text-xs">
              <Link2 className="size-3.5 text-brand" />
              <span className="flex-1">{r.pendingPast} dépense{r.pendingPast > 1 ? "s" : ""} déjà importée{r.pendingPast > 1 ? "s" : ""} montre{r.pendingPast > 1 ? "nt" : ""} •••• {r.last4} sans moyen de paiement.</span>
              <Button size="sm" variant="secondary" disabled={pending} onClick={() => run(() => assignPastByCard(r.id), { onSuccess: () => router.refresh() })}>Associer</Button>
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

function MethodDialog({ initial, canManageShared, onDone }: { initial: Partial<PmRow>; canManageShared: boolean; onDone: () => void }) {
  const router = useRouter();
  const { pending, run } = useActionRunner();
  const [type, setType] = useState<string>(initial.type ?? "credit_card");
  const [scope, setScope] = useState<"personal" | "shared">(initial.scope ?? "personal");
  const [color, setColor] = useState(initial.color ?? PM_COLORS[0]);
  const [companyPaid, setCompanyPaid] = useState(initial.isCompanyPaid ?? type === "company_card");
  const [archived, setArchived] = useState(!!initial.archived);
  const [makeDefault, setMakeDefault] = useState(false);
  const [last4, setLast4] = useState(initial.last4 ?? "");
  const [network, setNetwork] = useState(initial.network ?? "");
  const card = isCardType(type);
  const editing = !!initial.id;

  return (
    <DialogContent title={editing ? "Modifier le moyen de paiement" : "Nouveau moyen de paiement"}>
      <form className="space-y-4" onSubmit={(e) => {
        e.preventDefault();
        const label = String(new FormData(e.currentTarget).get("label") ?? "");
        run(() => savePaymentMethod({ id: initial.id, scope, label, type: type as PmType, network: card && network ? (network as (typeof PM_NETWORKS)[number]) : null, last4: card ? last4 : null, isCompanyPaid: companyPaid, color, archived, makeDefault }), {
          onSuccess: () => { onDone(); router.refresh(); },
        });
      }}>
        <div className="flex items-center gap-3">
          <PaymentMethodSwatch type={type} color={color} last4={card ? last4 || null : null} network={card ? network || null : null} className="h-12 w-[76px]" />
          <Field label="Nom" className="flex-1"><Input name="label" defaultValue={initial.label ?? ""} placeholder="Ma carte pro" required autoFocus maxLength={60} /></Field>
        </div>
        {!editing && canManageShared && (
          <Field label="Pour qui ?">
            <NativeSelect value={scope} onChange={(e) => setScope(e.target.value as "personal" | "shared")}>
              <option value="personal">Moi uniquement</option>
              <option value="shared">Toute l’organisation (ex. carte société)</option>
            </NativeSelect>
          </Field>
        )}
        <Field label="Type">
          <NativeSelect value={type} onChange={(e) => { setType(e.target.value); if (e.target.value === "company_card") setCompanyPaid(true); }}>
            {PM_TYPES.map((t) => <option key={t} value={t}>{PM_TYPE_LABELS[t]}</option>)}
          </NativeSelect>
        </Field>
        {card && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Réseau (facultatif)">
              <NativeSelect value={network} onChange={(e) => setNetwork(e.target.value)}>
                <option value="">—</option>
                {PM_NETWORKS.map((n) => <option key={n} value={n}>{PM_NETWORK_LABELS[n]}</option>)}
              </NativeSelect>
            </Field>
            <Field label="4 derniers chiffres" hint="Pour reconnaître la carte sur les reçus. Jamais le numéro complet.">
              <Input value={last4} onChange={(e) => setLast4(e.target.value.replace(/\D/g, "").slice(0, 4))} inputMode="numeric" pattern="\d{4}" maxLength={4} placeholder="4242" className="tabular" autoComplete="off" />
            </Field>
          </div>
        )}
        <Field label="Couleur">
          <div className="flex flex-wrap gap-2">
            {PM_COLORS.map((c) => (
              <button key={c} type="button" onClick={() => setColor(c)} aria-label={`Couleur ${c}`} className={cn("size-7 rounded-full ring-offset-2 ring-offset-surface transition", color === c && "ring-2 ring-brand")} style={{ background: c }} />
            ))}
          </div>
        </Field>
        <label className="flex items-center justify-between gap-3 text-sm"><span>Payé directement par la société<span className="block text-xs text-muted">Les dépenses ne seront pas à rembourser.</span></span><Switch checked={companyPaid} onCheckedChange={setCompanyPaid} /></label>
        {!editing && <label className="flex items-center justify-between gap-3 text-sm"><span>Utiliser par défaut<span className="block text-xs text-muted">Quand le reçu n’indique pas comment il a été payé.</span></span><Switch checked={makeDefault} onCheckedChange={setMakeDefault} /></label>}
        {editing && <label className="flex items-center justify-between gap-3 text-sm"><span>Archivé<span className="block text-xs text-muted">N’est plus proposé ; l’historique est conservé.</span></span><Switch checked={archived} onCheckedChange={setArchived} /></label>}
        <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={onDone}>Annuler</Button><Button disabled={pending}>Enregistrer</Button></div>
      </form>
    </DialogContent>
  );
}
