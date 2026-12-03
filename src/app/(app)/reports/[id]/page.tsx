import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ImageOff, MessageSquare, CircleDot } from "lucide-react";
import { requirePageContext, HttpError } from "@/server/tenancy";
import { db } from "@/server/db";
import { availableExpenses, getReportDetail } from "@/server/reports/service";
import { reportRef, expenseRef } from "@/server/expenses/service";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Money } from "@/components/ui/misc";
import { ReportBadge } from "@/components/ui/status";
import { Badge } from "@/components/ui/badge";
import { toPickable } from "@/components/reports/pickable";
import { ReportActions } from "@/components/reports/report-actions";
import { AddExpensesButton, RemoveExpenseButton, EditDetails } from "@/components/reports/draft-editing";
import { CommentForm } from "@/components/reports/comment-form";
import { dec, formatMoney } from "@/lib/money";
import { formatDate, relativeTime } from "@/lib/utils";

export default async function ReportPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requirePageContext();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const r = await getReportDetail(ctx, id).catch((e) => {
    if (e instanceof HttpError) notFound();
    throw e;
  });
  const isOwner = r.ownerId === ctx.userId;
  const editable = r.status === "DRAFT" && isOwner;
  const [available, users] = await Promise.all([
    editable ? availableExpenses(ctx, { ownerId: r.ownerId }) : Promise.resolve([]),
    db.user.findMany({ where: { id: { in: [...new Set(r.history.map((h) => h.userId).filter(Boolean) as string[])] } }, select: { id: true, name: true } }),
  ]);
  const userName = new Map(users.map((u) => [u.id, u.name]));
  const outstanding = dec(r.reimbursable.toString()).minus(dec(r.paidAmount.toString()));
  const nonReimb = dec(r.total.toString()).minus(dec(r.reimbursable.toString()));
  const memberCount = await db.organizationMember.count({ where: { organizationId: ctx.orgId, isActive: true } });
  const canApprove = ctx.can("report:approve") && (!isOwner || (memberCount === 1 && ctx.role === "OWNER"));

  return (
    <div className="space-y-5">
      <Link href="/reports" className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-fg"><ArrowLeft className="size-4" />Notes de frais</Link>
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
            <span className="tabular">{reportRef(r.number)}</span>
            <ReportBadge status={r.status} />
          </div>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">{r.title}</h1>
          <p className="mt-1 text-sm text-muted">
            {r.owner.name}
            {r.project && <> · {r.project.name}</>}
            {(r.periodStart || r.periodEnd) && <> · {r.periodStart ? formatDate(r.periodStart) : "…"} – {r.periodEnd ? formatDate(r.periodEnd) : "…"}</>}
          </p>
          {editable && <EditDetails reportId={r.id} title={r.title} comments={r.comments} />}
        </div>
        <ReportActions
          reportId={r.id}
          status={r.status}
          isOwner={isOwner}
          canApprove={canApprove}
          canPay={ctx.can("report:pay")}
          outstanding={outstanding.toFixed(2)}
          currency={r.currency}
          itemCount={r.items.length}
          emailConfigured={!!process.env.SMTP_URL}
        />
      </div>

      {r.status === "REJECTED" && r.rejectionReason && (
        <div className="rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 text-sm text-danger"><span className="font-medium">Refusée :</span> {r.rejectionReason}</div>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          ["Total", r.total, "text-fg"],
          ["Non remboursable", nonReimb, "text-muted"],
          ["Remboursé", r.paidAmount, "text-success"],
          ["Restant dû", outstanding, outstanding.gt(0) ? "text-warning" : "text-fg"],
        ].map(([label, v, cls]) => (
          <Card key={label as string} className="p-4">
            <div className="text-[13px] text-muted">{label as string}</div>
            <div className={`tabular mt-1 text-xl font-semibold tracking-tight ${cls}`}>{formatMoney(v as { toString(): string }, r.currency)}</div>
          </Card>
        ))}
      </div>

      <div className="grid gap-5 xl:grid-cols-[1fr_360px]">
        <Card className="overflow-hidden">
          <CardHeader className="items-center pb-3">
            <CardTitle className="text-sm text-fg">Dépenses <span className="text-muted">({r.items.length})</span></CardTitle>
            {editable && <AddExpensesButton reportId={r.id} expenses={available.map(toPickable)} baseCurrency={r.currency} />}
          </CardHeader>
          {r.items.length === 0 ? (
            <p className="px-5 pb-8 pt-2 text-sm text-muted">Aucune dépense pour le moment.{editable && " Utilisez « Ajouter des dépenses » pour en inclure."}</p>
          ) : (
            <ul className="divide-y divide-border border-t border-border">
              {r.items.map(({ expense: e }) => {
                const doc = e.documents[0];
                const reimb = !e.isPersonal && !e.isCompanyPaid;
                return (
                  <li key={e.id} className="flex items-center gap-3 px-4 py-3 sm:px-5">
                    <Link href={`/expenses/${e.id}`} className="grid size-11 shrink-0 place-items-center overflow-hidden rounded-lg border border-border bg-surface-2">
                      {doc?.thumbnailKey ? <img src={`/api/documents/${doc.id}/file?variant=thumb`} alt="" loading="lazy" className="size-full object-cover" /> : <ImageOff className="size-4 text-subtle" />}
                    </Link>
                    <Link href={`/expenses/${e.id}`} className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium">{e.merchantName ?? "Fournisseur inconnu"}</div>
                      <div className="flex flex-wrap items-center gap-x-2 text-xs text-muted">
                        <span className="tabular">{expenseRef(e.number)}</span>
                        <span>{formatDate(e.transactionDate)}</span>
                        {e.category && <span className="hidden sm:inline">{e.category.name}</span>}
                        {!reimb && <Badge>{e.isPersonal ? "Personnelle" : "Payée par l’entreprise"}</Badge>}
                      </div>
                    </Link>
                    <Money value={e.total} currency={e.currency} base={e.baseAmount} baseCurrency={r.currency} className="text-sm" />
                    {editable && <RemoveExpenseButton reportId={r.id} expenseId={e.id} />}
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <div className="space-y-5">
          {r.reimbursements.length > 0 && (
            <Card>
              <CardHeader><CardTitle className="text-sm text-fg">Remboursements</CardTitle></CardHeader>
              <CardContent>
                <ul className="space-y-2">
                  {r.reimbursements.map((p) => (
                    <li key={p.id} className="flex items-center justify-between text-sm">
                      <span><span className="block">{formatDate(p.paidAt)}</span>{p.reference && <span className="text-xs text-muted">{p.reference}</span>}</span>
                      <span className="tabular font-medium text-success">{formatMoney(p.amount, p.currency)}</span>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}
          {r.comments && (
            <Card><CardHeader><CardTitle className="text-sm text-fg">Commentaires</CardTitle></CardHeader><CardContent><p className="whitespace-pre-wrap text-sm text-muted">{r.comments}</p></CardContent></Card>
          )}
          <Card>
            <CardHeader><CardTitle className="text-sm text-fg">Historique</CardTitle></CardHeader>
            <CardContent>
              <ol className="relative space-y-4 border-l border-border pl-5">
                {r.history.map((h) => {
                  const isComment = h.fromStatus === h.toStatus;
                  return (
                    <li key={h.id} className="relative">
                      <span className="absolute -left-[27px] top-0.5 grid size-3.5 place-items-center rounded-full bg-surface">
                        {isComment ? <MessageSquare className="size-3.5 text-muted" /> : <CircleDot className="size-3.5 text-brand" />}
                      </span>
                      <div className="text-sm">
                        <span className="font-medium">{h.userId ? userName.get(h.userId) ?? "Quelqu’un" : "Système"}</span>{" "}
                        <span className="text-muted">{isComment ? "a commenté" : <>a changé le statut en <ReportBadge status={h.toStatus} /></>}</span>
                      </div>
                      {h.note && <p className="mt-1 whitespace-pre-wrap rounded-lg bg-surface-2 px-3 py-2 text-sm">{h.note}</p>}
                      <div className="mt-0.5 text-xs text-subtle">{relativeTime(h.createdAt)}</div>
                    </li>
                  );
                })}
              </ol>
              <CommentForm reportId={r.id} />
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
