"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { updateRetention, updateUploadLimit } from "@/server/settings/actions";
import { Section, useActionRunner } from "./kit";

export function StoragePolicies({ retentionYears, maxUploadMb, canEdit }: { retentionYears: number; maxUploadMb: number; canEdit: boolean }) {
  const [y, setY] = useState(retentionYears);
  const [mb, setMb] = useState(maxUploadMb);
  const { pending, run } = useActionRunner();
  return (
    <Section title="Politiques" description="À Hong Kong, les documents commerciaux doivent en général être conservés au moins 7 ans. Rien n’est jamais supprimé automatiquement.">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex items-end gap-2">
          <Field label="Durée de conservation (années)" className="flex-1"><Input type="number" min={1} max={30} value={y} disabled={!canEdit} onChange={(e) => setY(Number(e.target.value))} className="tabular" /></Field>
          {canEdit && <Button variant="secondary" disabled={pending} onClick={() => run(() => updateRetention(y))}>Enregistrer</Button>}
        </div>
        <div className="flex items-end gap-2">
          <Field label="Taille maximale d’import (Mo)" className="flex-1"><Input type="number" min={1} max={100} value={mb} disabled={!canEdit} onChange={(e) => setMb(Number(e.target.value))} className="tabular" /></Field>
          {canEdit && <Button variant="secondary" disabled={pending} onClick={() => run(() => updateUploadLimit(mb))}>Enregistrer</Button>}
        </div>
      </div>
    </Section>
  );
}
