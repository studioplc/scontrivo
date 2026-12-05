"use client";
import { useState } from "react";
import { Copy, LogOut, MailPlus, MoreHorizontal, UserCheck, UserX, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Dropdown, DropdownContent, DropdownItem, DropdownTrigger } from "@/components/ui/dropdown";
import { Field, Input, NativeSelect } from "@/components/ui/input";
import { initials, relativeTime } from "@/lib/utils";
import { changeMemberRole, inviteUser, revokeInvitation, revokeUserSessions, setMemberActive } from "@/server/settings/actions";
import { Section, useActionRunner } from "./kit";

type Member = { id: string; userId: string; name: string; email: string; image: string | null; role: string; isActive: boolean; twoFactor: boolean; lastSeen: string | null; sessions: number; isMe: boolean };
type Invite = { id: string; email: string; role: string; expiresAt: string; createdAt: string };

export function UsersManager({ members, invites, roles, canAssignOwner }: { members: Member[]; invites: Invite[]; roles: Record<string, string>; canAssignOwner: boolean }) {
  const { pending, run } = useActionRunner();
  const [open, setOpen] = useState(false);
  const [link, setLink] = useState<string | null>(null);
  const [emailed, setEmailed] = useState(false);
  const roleOptions = Object.entries(roles).filter(([r]) => canAssignOwner || r !== "OWNER");
  return (
    <div className="space-y-6">
      <Section title={`Membres (${members.filter((m) => m.isActive).length})`} footer={<Button size="sm" onClick={() => { setLink(null); setOpen(true); }}><MailPlus />Inviter des personnes</Button>}>
        <ul className="-my-3 divide-y divide-border">
          {members.map((m) => (
            <li key={m.id} className={`flex flex-wrap items-center gap-3 py-3 ${m.isActive ? "" : "opacity-55"}`}>
              <div className="grid size-9 shrink-0 place-items-center overflow-hidden rounded-full bg-gradient-to-br from-brand to-[#9b8cff] text-xs font-semibold text-white">
                {m.image ? <img src={m.image} alt="" className="size-full object-cover" /> : initials(m.name)}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 truncate text-sm font-medium">{m.name}{m.isMe && <Badge tone="brand">Vous</Badge>}{!m.isActive && <Badge tone="danger">Désactivé</Badge>}</div>
                <div className="truncate text-xs text-muted">{m.email} · {m.twoFactor ? "A2F activée" : "A2F désactivée"} · {m.lastSeen ? `actif ${relativeTime(m.lastSeen)}` : "jamais connecté"} · {m.sessions} session{m.sessions > 1 ? "s" : ""}</div>
              </div>
              <NativeSelect className="w-44" value={m.role} disabled={pending || !m.isActive || (m.role === "OWNER" && !canAssignOwner)} onChange={(e) => run(() => changeMemberRole(m.id, e.target.value))}>
                {(m.role === "OWNER" && !canAssignOwner ? [["OWNER", roles.OWNER]] : roleOptions).map(([r, l]) => <option key={r} value={r}>{l}</option>)}
              </NativeSelect>
              {!m.isMe && (
                <Dropdown>
                  <DropdownTrigger asChild><Button variant="ghost" size="icon-sm" aria-label="Plus d’actions"><MoreHorizontal /></Button></DropdownTrigger>
                  <DropdownContent>
                    <DropdownItem onSelect={() => run(() => revokeUserSessions(m.id), { onSuccess: (n) => { const k = n ?? 0; toast.success(`${k} session${k > 1 ? "s" : ""} révoquée${k > 1 ? "s" : ""}`); } })}><LogOut />Déconnecter partout</DropdownItem>
                    {m.isActive
                      ? <DropdownItem className="text-danger" onSelect={() => confirm(`Désactiver ${m.name}\u00a0? Cette personne perdra immédiatement l’accès.`) && run(() => setMemberActive(m.id, false))}><UserX />Désactiver</DropdownItem>
                      : <DropdownItem onSelect={() => run(() => setMemberActive(m.id, true))}><UserCheck />Réactiver</DropdownItem>}
                  </DropdownContent>
                </Dropdown>
              )}
            </li>
          ))}
        </ul>
      </Section>

      {invites.length > 0 && (
        <Section title="Invitations en attente">
          <ul className="-my-3 divide-y divide-border">
            {invites.map((i) => (
              <li key={i.id} className="flex items-center gap-3 py-3">
                <div className="min-w-0 flex-1"><div className="truncate text-sm">{i.email}</div><div className="text-xs text-muted">{roles[i.role]} · expire {relativeTime(i.expiresAt)}</div></div>
                <Button variant="ghost" size="sm" onClick={() => run(() => revokeInvitation(i.id))}><X />Révoquer</Button>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section title="Rôles">
        <div className="grid gap-2 text-sm sm:grid-cols-2">
          {[
            ["OWNER", "Tous les droits, y compris la propriété et la facturation."],
            ["ADMINISTRATOR", "Tous les droits, sauf le transfert de propriété."],
            ["FINANCE_MANAGER", "Toutes les dépenses, approbations, paiements, catégories et exports."],
            ["ACCOUNTANT", "Consulte et corrige toutes les dépenses, exporte."],
            ["APPROVER", "Approuve les notes de frais ; gère ses propres dépenses."],
            ["EMPLOYEE", "Saisit et soumet ses propres dépenses."],
            ["READ_ONLY", "Accès aux dépenses en lecture seule."],
          ].map(([r, d]) => <div key={r} className="rounded-xl bg-surface-2 p-3"><div className="font-medium">{roles[r]}</div><div className="text-xs text-muted">{d}</div></div>)}
        </div>
      </Section>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent title="Inviter un collègue" description="Cette personne recevra un lien valable 7 jours. Partagez-le de manière sécurisée.">
          {link ? (
            <div className="space-y-3">
              <div className="flex gap-2"><Input readOnly value={link} className="font-mono text-xs" onFocus={(e) => e.target.select()} /><Button variant="secondary" onClick={() => { navigator.clipboard.writeText(link); toast.success("Lien copié"); }}><Copy /></Button></div>
              {emailed && <p className="rounded-lg bg-success-soft p-2.5 text-sm text-success">Invitation envoyée par e-mail. Vous pouvez aussi partager ce lien directement.</p>}
              <p className="text-xs text-muted">Ce lien n’est affiché qu’une seule fois. Révoquez l’invitation s’il a été partagé par erreur.</p>
              <div className="flex justify-end"><Button onClick={() => setOpen(false)}>Terminé</Button></div>
            </div>
          ) : (
            <form className="space-y-4" onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              run(() => inviteUser({ email: String(f.get("email")), role: String(f.get("role")) }), { onSuccess: (d) => { setLink(d?.link ?? null); setEmailed(!!d?.emailed); } });
            }}>
              <Field label="E-mail"><Input name="email" type="email" required autoFocus /></Field>
              <Field label="Rôle"><NativeSelect name="role" defaultValue="EMPLOYEE">{roleOptions.map(([r, l]) => <option key={r} value={r}>{l}</option>)}</NativeSelect></Field>
              <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={() => setOpen(false)}>Annuler</Button><Button disabled={pending}>Créer l’invitation</Button></div>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
