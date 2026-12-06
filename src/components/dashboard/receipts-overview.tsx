import Link from "next/link";
import { AlertTriangle, ArrowRight, Camera, CheckCircle2, FileText, Loader2, Upload } from "lucide-react";
import { db } from "@/server/db";
import type { requirePageContext } from "@/server/tenancy";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { AnalysisBadge } from "@/components/ui/status";
import { formatMoney } from "@/lib/money";
import { cn, formatDate, relativeTime } from "@/lib/utils";
import type { AnalysisStatus } from "@/generated/prisma/enums";

const ATTENTION: AnalysisStatus[] = ["NEEDS_REVIEW", "READY", "DUPLICATE_SUSPECTED"];

/** Dashboard head: what still needs the user (to validate, errors) and the latest receipts, before any statistics. */
export async function ReceiptsOverview({ ctx }: { ctx: Awaited<ReturnType<typeof requirePageContext>> }) {
  const scope = { organizationId: ctx.orgId, isPrimary: true, ...(ctx.can("expense:read:all") ? {} : { uploadedById: ctx.userId }) };
  const select = {
    id: true, originalFilename: true, status: true, createdAt: true, thumbnailKey: true, errorMessage: true, expenseId: true,
    expense: { select: { id: true, merchantName: true, total: true, currency: true, transactionDate: true, validationStatus: true } },
  } as const;
  const [todo, latest, attention, processing, errors] = await Promise.all([
    db.document.findMany({ where: { ...scope, status: { in: [...ATTENTION, "ERROR"] } }, orderBy: { createdAt: "desc" }, take: 6, select }),
    db.document.findMany({ where: scope, orderBy: { createdAt: "desc" }, take: 6, select }),
    db.document.count({ where: { ...scope, status: { in: ATTENTION } } }),
    db.document.count({ where: { ...scope, status: { in: ["RECEIVED", "PROCESSING"] } } }),
    db.document.count({ where: { ...scope, status: "ERROR" } }),
  ]);
  type Row = (typeof todo)[number];
  const href = (d: Row) => (d.expenseId ? `/expenses/${d.expenseId}` : d.status === "ERROR" ? "/inbox?tab=errors" : "/inbox");

  const Item = ({ d }: { d: Row }) => (
    <li>
      <Link href={href(d)} className="-mx-2 flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-surface-2">
        <span className="relative size-11 shrink-0 overflow-hidden rounded-lg bg-surface-2">
          {d.thumbnailKey ? <img src={`/api/documents/${d.id}/file?variant=thumb`} alt="" loading="lazy" className="size-full object-cover" /> : <span className="grid size-full place-items-center"><FileText className="size-5 text-muted" /></span>}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">{d.expense?.merchantName ?? d.originalFilename}</span>
          <span className="block truncate text-xs text-muted">{d.expense ? formatDate(d.expense.transactionDate.toISOString()) : relativeTime(d.createdAt.toISOString())}</span>
        </span>
        <span className="flex shrink-0 flex-col items-end gap-1">
          {d.expense && <span className="text-sm tabular">{formatMoney(d.expense.total.toString(), d.expense.currency)}</span>}
          {d.status === "VALIDATED" && d.expense?.validationStatus === "AUTO_VALIDATED" ? <Badge tone="success">Validée par l’IA</Badge> : <AnalysisBadge status={d.status} />}
        </span>
      </Link>
    </li>
  );

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-3">
        <Counter href="/inbox?tab=attention" label="À valider" value={attention} tone={attention ? "warning" : "ok"} icon={attention ? AlertTriangle : CheckCircle2} />
        <Counter href="/inbox?tab=processing" label="En cours d’analyse" value={processing} tone="brand" icon={Loader2} spin={processing > 0} />
        <Counter href="/inbox?tab=errors" label="En erreur" value={errors} tone={errors ? "danger" : "ok"} icon={errors ? AlertTriangle : CheckCircle2} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-5">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">À traiter</h2>
            <Link href="/inbox" className="inline-flex items-center gap-1 text-xs font-medium text-brand">Boîte de réception <ArrowRight className="size-3.5" /></Link>
          </div>
          {todo.length ? (
            <ul className="divide-y divide-border">{todo.map((d) => <Item key={d.id} d={d} />)}</ul>
          ) : (
            <div className="flex flex-col items-center gap-2 py-8 text-center">
              <CheckCircle2 className="size-8 text-success" />
              <p className="text-sm font-medium">Tout est à jour</p>
              <p className="text-xs text-muted">Aucun justificatif n’attend votre validation.</p>
            </div>
          )}
        </Card>
        <Card className="p-5">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">Derniers justificatifs</h2>
            <span className="flex gap-3 text-xs font-medium">
              <Link href="/capture" className="inline-flex items-center gap-1 text-brand"><Camera className="size-3.5" />Photo</Link>
              <Link href="/inbox?upload=1" className="inline-flex items-center gap-1 text-brand"><Upload className="size-3.5" />Importer</Link>
            </span>
          </div>
          <ul className="divide-y divide-border">{latest.map((d) => <Item key={d.id} d={d} />)}</ul>
        </Card>
      </div>
    </div>
  );
}

function Counter({ href, label, value, tone, icon: Icon, spin }: { href: string; label: string; value: number; tone: "warning" | "danger" | "brand" | "ok"; icon: typeof FileText; spin?: boolean }) {
  return (
    <Link href={href} className={cn("rounded-2xl border p-4 shadow-card transition hover:shadow-pop", tone === "warning" && value ? "border-warning/40 bg-warning-soft" : tone === "danger" && value ? "border-danger/30 bg-danger-soft" : "border-border bg-surface")}>
      <div className="flex items-center gap-1.5 text-xs font-medium text-muted"><Icon className={cn("size-3.5", spin && "animate-spin", tone === "warning" && value ? "text-warning" : tone === "danger" && value ? "text-danger" : tone === "brand" ? "text-brand" : "text-success")} />{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular">{value}</div>
    </Link>
  );
}
