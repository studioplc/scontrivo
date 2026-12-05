import Link from "next/link";
import { FileText, Receipt as ReceiptIcon } from "lucide-react";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/server/db";
import { requirePageContext } from "@/server/tenancy";
import { PageHeader, EmptyState, Money } from "@/components/ui/misc";
import { AnalysisBadge } from "@/components/ui/status";
import { Button } from "@/components/ui/button";
import { resolveRange } from "@/components/shell/period";
import { formatDate, cn } from "@/lib/utils";
import { Suspense } from "react";
import { PeriodPicker } from "@/components/shell/period-picker";

export const metadata = { title: "Justificatifs" };
const PAGE = 60;
const SOURCES = ["CAMERA", "GALLERY", "UPLOAD", "EMAIL_FORWARD"] as const;
const SOURCE_LABEL: Record<string, string> = { CAMERA: "Appareil photo", GALLERY: "Galerie", UPLOAD: "Import", EMAIL_FORWARD: "E-mail" };

export default async function ReceiptsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const ctx = await requirePageContext();
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page ?? 1) || 1);
  const range = resolveRange(sp, "all");
  const where: Prisma.DocumentWhereInput = {
    organizationId: ctx.orgId,
    ...(ctx.can("expense:read:all") ? {} : { uploadedById: ctx.userId }),
    ...(range.id !== "all" ? { createdAt: { gte: range.from, lt: range.to } } : {}),
    ...(sp.source && (SOURCES as readonly string[]).includes(sp.source) ? { source: sp.source as (typeof SOURCES)[number] } : {}),
    ...(sp.unlinked === "1" ? { expenseId: null } : {}),
  };
  const [docs, total] = await Promise.all([
    db.document.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * PAGE, take: PAGE, include: { expense: { select: { id: true, merchantName: true, total: true, currency: true, transactionDate: true } } } }),
    db.document.count({ where }),
  ]);
  const qs = (patch: Record<string, string | undefined>) => {
    const p = new URLSearchParams(Object.entries({ ...sp, ...patch }).filter(([, v]) => v) as [string, string][]);
    return `/receipts?${p}`;
  };
  const chip = (label: string, active: boolean, href: string) => <Link key={label} href={href} className={cn("rounded-full border px-3 py-1 text-xs font-medium transition-colors", active ? "border-brand bg-brand-soft text-brand" : "border-border text-muted hover:text-fg")}>{label}</Link>;

  return (
    <div>
      <PageHeader title="Justificatifs" description={`${total.toLocaleString("fr-FR")} document${total > 1 ? "s" : ""} · ${range.label}`} actions={<><Suspense><PeriodPicker defaultPeriod="all" /></Suspense><Button asChild><Link href="/inbox?upload=1">Importer</Link></Button></>} />
      <div className="mb-5 flex flex-wrap gap-2">
        {chip("Toutes les sources", !sp.source, qs({ source: undefined, page: undefined }))}
        {SOURCES.map((s) => chip(SOURCE_LABEL[s], sp.source === s, qs({ source: s, page: undefined })))}
        <span className="mx-1 w-px bg-border" />
        {chip("Non rattachés", sp.unlinked === "1", qs({ unlinked: sp.unlinked === "1" ? undefined : "1", page: undefined }))}
      </div>
      {docs.length === 0 ? (
        <EmptyState icon={ReceiptIcon} title="Aucun justificatif ici" description="Capturez un justificatif avec votre téléphone ou importez des fichiers PDF et images." action={<Button asChild><Link href="/capture">Capturer un justificatif</Link></Button>} />
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6">
          {docs.map((d) => (
            <li key={d.id}>
              <Link href={d.expense ? `/expenses/${d.expense.id}` : `/inbox?doc=${d.id}`} className="group block overflow-hidden rounded-xl border border-border bg-surface shadow-card transition hover:-translate-y-0.5 hover:shadow-pop focus-visible:outline-2 focus-visible:outline-brand">
                <div className="relative aspect-[3/4] bg-surface-2">
                  {d.thumbnailKey ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={`/api/documents/${d.id}/file?variant=thumb`} alt={`Justificatif ${d.expense?.merchantName ?? d.originalFilename}`} loading="lazy" className="size-full object-cover object-top" />
                  ) : <div className="grid size-full place-items-center text-muted"><FileText className="size-8" /></div>}
                  <div className="absolute left-2 top-2"><AnalysisBadge status={d.status} /></div>
                  {d.pageCount > 1 && <span className="absolute right-2 top-2 rounded bg-black/60 px-1.5 text-[10px] text-white">{d.pageCount} p</span>}
                </div>
                <div className="space-y-0.5 p-2.5">
                  <div className="truncate text-sm font-medium">{d.expense?.merchantName ?? d.originalFilename}</div>
                  <div className="flex items-center justify-between gap-2 text-xs text-muted">
                    <span>{formatDate(d.expense?.transactionDate ?? d.createdAt)}</span>
                    {d.expense && <Money value={d.expense.total.toString()} currency={d.expense.currency} className="text-fg" />}
                  </div>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {total > PAGE && (
        <div className="mt-6 flex items-center justify-center gap-2 text-sm">
          {page > 1 && <Button variant="secondary" asChild><Link href={qs({ page: String(page - 1) })}>Précédent</Link></Button>}
          <span className="text-muted tabular">Page {page} sur {Math.ceil(total / PAGE)}</span>
          {page * PAGE < total && <Button variant="secondary" asChild><Link href={qs({ page: String(page + 1) })}>Suivant</Link></Button>}
        </div>
      )}
    </div>
  );
}
