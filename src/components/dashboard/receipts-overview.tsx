import Link from "next/link";
import { Camera, Upload } from "lucide-react";
import { db } from "@/server/db";
import type { requirePageContext } from "@/server/tenancy";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { ReceiptsTable, type ReceiptRow } from "./receipts-table";
import type { AnalysisStatus } from "@/generated/prisma/enums";

type Filter = "all" | "todo" | "processing" | "errors" | "validated";
const WHERE: Record<Filter, AnalysisStatus[] | null> = {
  all: null,
  todo: ["NEEDS_REVIEW", "READY", "DUPLICATE_SUSPECTED"],
  processing: ["RECEIVED", "PROCESSING"],
  errors: ["ERROR"],
  validated: ["VALIDATED"],
};
const LABELS: [Filter, string][] = [["all", "Tous"], ["todo", "À traiter"], ["processing", "En cours"], ["errors", "Erreurs"], ["validated", "Validés"]];

/** Dashboard head: every receipt in one table, with its status and actions, before any statistics. */
export async function ReceiptsOverview({ ctx, filter: raw, query }: { ctx: Awaited<ReturnType<typeof requirePageContext>>; filter?: string; query: Record<string, string | undefined> }) {
  const filter: Filter = raw && raw in WHERE ? (raw as Filter) : "all";
  const scope = { organizationId: ctx.orgId, isPrimary: true, ...(ctx.can("expense:read:all") ? {} : { uploadedById: ctx.userId }) };
  const statusIn = (f: Filter) => (WHERE[f] ? { status: { in: WHERE[f]! } } : {});
  const [docs, ...counts] = await Promise.all([
    db.document.findMany({
      where: { ...scope, ...statusIn(filter) },
      orderBy: { createdAt: "desc" },
      take: 25,
      select: {
        id: true, originalFilename: true, status: true, createdAt: true, thumbnailKey: true, expenseId: true,
        expense: { select: { merchantName: true, total: true, currency: true, transactionDate: true, validationStatus: true, category: { select: { name: true, color: true } } } },
      },
    }),
    ...LABELS.map(([f]) => db.document.count({ where: { ...scope, ...statusIn(f) } })),
  ]);
  const count = Object.fromEntries(LABELS.map(([f], i) => [f, counts[i]])) as Record<Filter, number>;

  const rows: ReceiptRow[] = docs.map((d) => {
    const v = d.expense?.validationStatus;
    const status: ReceiptRow["status"] =
      d.status === "VALIDATED" ? (v === "AUTO_VALIDATED" ? "auto" : "validated")
      : d.status === "READY" ? "todo"
      : d.status === "NEEDS_REVIEW" ? (v === "CORRECTION_REQUIRED" ? "fix" : "check")
      : d.status === "DUPLICATE_SUSPECTED" ? "duplicate"
      : d.status === "ERROR" ? "error"
      : "processing";
    return {
      id: d.id,
      name: d.expense?.merchantName ?? d.originalFilename,
      hasThumb: !!d.thumbnailKey,
      date: d.expense?.transactionDate.toISOString() ?? null,
      addedAt: d.createdAt.toISOString(),
      total: d.expense?.total.toString() ?? null,
      currency: d.expense?.currency ?? null,
      category: d.expense?.category ?? null,
      status,
      expenseId: d.expenseId,
    };
  });
  const link = (f: Filter) => {
    const p = new URLSearchParams(Object.entries(query).filter((e): e is [string, string] => !!e[1] && e[0] !== "f"));
    if (f !== "all") p.set("f", f);
    const s = p.toString();
    return `/dashboard${s ? `?${s}` : ""}`;
  };

  return (
    <Card className="overflow-hidden p-0">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
        <div className="flex items-baseline gap-2">
          <h2 className="text-base font-semibold">Justificatifs</h2>
          <span className="text-xs text-muted tabular">{count.all} au total</span>
        </div>
        <div className="flex gap-2">
          <Link href="/capture" className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border px-2.5 text-xs font-medium hover:bg-surface-2"><Camera className="size-3.5" />Photo</Link>
          <Link href="/inbox?upload=1" className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border px-2.5 text-xs font-medium hover:bg-surface-2"><Upload className="size-3.5" />Importer</Link>
        </div>
      </div>
      <nav aria-label="Filtrer les justificatifs" className="scrollbar-none flex gap-1 overflow-x-auto border-b border-border px-3 py-2">
        {LABELS.map(([f, label]) => (
          <Link key={f} href={link(f)} scroll={false} className={cn("flex h-7 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium transition", filter === f ? "bg-fg text-bg" : "text-muted hover:bg-surface-2 hover:text-fg", f === "todo" && count.todo > 0 && filter !== f && "text-warning", f === "errors" && count.errors > 0 && filter !== f && "text-danger")}>
            {label}
            <span className={cn("rounded-full px-1.5 text-[11px] tabular", filter === f ? "bg-bg/20" : "bg-surface-2")}>{count[f]}</span>
          </Link>
        ))}
      </nav>
      <ReceiptsTable rows={rows} canDelete={ctx.can("expense:delete")} />
      {count[filter] > rows.length && (
        <div className="border-t border-border px-4 py-2.5 text-right text-xs">
          <Link href={filter === "todo" ? "/inbox?tab=attention" : filter === "errors" ? "/inbox?tab=errors" : filter === "processing" ? "/inbox?tab=processing" : "/receipts"} className="font-medium text-brand">Voir les {count[filter]} justificatifs →</Link>
        </div>
      )}
    </Card>
  );
}
