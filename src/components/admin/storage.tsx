"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatBytes } from "@/lib/utils";
import { updateOrgStoragePolicy } from "@/server/admin-actions";
import { useActionRunner } from "@/components/settings/kit";

type Org = { id: string; name: string; retentionYears: number; maxUploadMb: number; documents: number; storageBytes: number };

function PolicyRow({ org }: { org: Org }) {
  const router = useRouter();
  const [y, setY] = useState(org.retentionYears);
  const [mb, setMb] = useState(org.maxUploadMb);
  const { pending, run } = useActionRunner();
  const dirty = y !== org.retentionYears || mb !== org.maxUploadMb;
  return (
    <tr>
      <td className="px-5 py-2.5 font-medium">{org.name}</td>
      <td className="tabular py-2.5 text-right">{org.documents}</td>
      <td className="tabular py-2.5 text-right">{formatBytes(org.storageBytes)}</td>
      <td className="py-2.5 pl-6"><Input type="number" min={1} max={30} value={y} onChange={(e) => setY(Number(e.target.value))} className="tabular h-8 w-20" aria-label={`Conservation (années) · ${org.name}`} /></td>
      <td className="py-2.5"><Input type="number" min={1} max={100} value={mb} onChange={(e) => setMb(Number(e.target.value))} className="tabular h-8 w-20" aria-label={`Import max (Mo) · ${org.name}`} /></td>
      <td className="px-5 py-2.5 text-right">
        <Button size="sm" variant="secondary" disabled={!dirty || pending} onClick={() => run(() => updateOrgStoragePolicy({ orgId: org.id, retentionYears: y, maxUploadMb: mb }), { onSuccess: () => router.refresh() })}>Enregistrer</Button>
      </td>
    </tr>
  );
}

export function StoragePolicyTable({ orgs }: { orgs: Org[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[720px] text-sm">
        <thead className="bg-surface-2/50 text-left text-xs text-muted">
          <tr><th className="px-5 py-2 font-medium">Organisation</th><th className="text-right font-medium">Documents</th><th className="text-right font-medium">Originaux</th><th className="pl-6 font-medium">Conservation (années)</th><th className="font-medium">Import max (Mo)</th><th className="px-5" /></tr>
        </thead>
        <tbody className="divide-y divide-border">
          {orgs.map((o) => <PolicyRow key={`${o.id}-${o.retentionYears}-${o.maxUploadMb}`} org={o} />)}
          {!orgs.length && <tr><td colSpan={6} className="px-5 py-8 text-center text-muted">Aucune organisation.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}
