import "server-only";
import { db } from "../db";
import { audit } from "../audit";
import { HttpError, type Ctx } from "../tenancy";
import { buildExpenseWhere } from "./filters";
import { loadExportExpenses, MAX_EXPORT_ROWS } from "./rows";
import { toCsv, toJson, toXlsx, toZip } from "./formats";
import { DEFAULT_COLUMNS, EXPORT_COLUMNS, EXPORT_FORMATS, type ExportColumnKey, type ExportFormat } from "./columns";
import { buildExpensesPdf } from "../reports/pdf";
import { dec, Decimal } from "@/lib/money";
import { formatDate } from "@/lib/utils";
import { frAmount } from "../reports/pdf";
import { assertFeature } from "../billing/entitlements";

const MIME: Record<ExportFormat, string> = {
  csv: "text/csv; charset=utf-8",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  json: "application/json; charset=utf-8",
  zip: "application/zip",
  pdf: "application/pdf",
};

async function resolveColumns(ctx: Ctx, sp: URLSearchParams): Promise<ExportColumnKey[]> {
  const valid = new Set<string>(EXPORT_COLUMNS.map((c) => c.key));
  const tpl = sp.get("template");
  if (tpl && /^[0-9a-f-]{36}$/i.test(tpl)) {
    const t = await db.exportTemplate.findFirst({ where: { id: tpl, organizationId: ctx.orgId } });
    if (t) return t.columns.filter((c) => valid.has(c)) as ExportColumnKey[];
  }
  const cols = sp.get("columns")?.split(",").filter((c) => valid.has(c));
  return cols?.length ? (cols as ExportColumnKey[]) : DEFAULT_COLUMNS;
}

export async function runExport(ctx: Ctx, sp: URLSearchParams) {
  const format = (sp.get("format") ?? "csv") as ExportFormat;
  if (!EXPORT_FORMATS.includes(format)) throw new HttpError(400, "Format d’export inconnu");
  // XLSX is a Pro+ feature. CSV / JSON / PDF and the full ZIP archive stay available on every plan (data portability).
  if (format === "xlsx") await assertFeature(ctx.orgId, "xlsxAdvancedAnalytics");
  const where = buildExpenseWhere(ctx, sp);
  // Without "export" permission users may only export their own expenses.
  if (!ctx.can("export")) (where.AND as object[]).push({ ownerId: ctx.userId });
  const count = await db.expense.count({ where });
  if (count === 0) throw new HttpError(404, "Aucune dépense ne correspond à cet export");
  if (count > MAX_EXPORT_ROWS) throw new HttpError(413, `Trop de lignes (${count.toLocaleString("fr-FR")}). Affinez les filtres pour en obtenir ${MAX_EXPORT_ROWS.toLocaleString("fr-FR")} au maximum.`);
  if (format === "zip" && count > 2000) throw new HttpError(413, "Les exports ZIP avec justificatifs sont limités à 2 000 dépenses. Affinez les filtres.");
  if (format === "pdf" && count > 1000) throw new HttpError(413, "Les exports PDF sont limités à 1 000 dépenses.");

  const rows = await loadExportExpenses(where);
  const cols = await resolveColumns(ctx, sp);
  const base = ctx.org.baseCurrency;
  const stamp = new Date().toISOString().slice(0, 10);
  const meta = { organization: ctx.org.name, exportedAt: new Date().toISOString(), exportedBy: ctx.user.email };
  let buffer: Buffer;
  switch (format) {
    case "csv": buffer = toCsv(rows, cols, base); break;
    case "json": buffer = toJson(rows, cols, base, meta); break;
    case "xlsx": buffer = await toXlsx(rows, cols, base, `${ctx.org.name} — export du ${stamp}`); break;
    case "zip": buffer = await toZip(rows, cols, base, meta); break;
    case "pdf": {
      const total = rows.reduce((s, e) => s.plus(dec(e.baseAmount.toString())), new Decimal(0));
      buffer = await buildExpensesPdf({
        orgName: ctx.org.name,
        title: "Export des dépenses",
        baseCurrency: base,
        meta: [["Exporté par", `${ctx.user.name} <${ctx.user.email}>`], ["Date", formatDate(stamp, "fr-FR", { day: "numeric", month: "long", year: "numeric" })], ["Dépenses", String(rows.length)]],
        expenses: rows,
        totals: [{ label: "Total", value: `${frAmount(total, base)} ${base}`, strong: true }],
        includeReceipts: sp.get("receipts") === "1",
      });
      break;
    }
  }
  await audit({ orgId: ctx.orgId, userId: ctx.userId, action: "expenses.exported", entityType: "Expense", metadata: { format, count: rows.length, columns: cols.length, filters: Object.fromEntries([...sp.entries()].filter(([k]) => k !== "ids")) } });
  return { buffer, filename: `depenses_${ctx.org.slug}_${stamp}.${format}`, contentType: MIME[format] };
}

export function attachment(buffer: Buffer, filename: string, contentType: string) {
  const safe = filename.replace(/[^\w.\-]+/g, "_");
  return new Response(new Uint8Array(buffer), {
    headers: {
      "Content-Type": contentType,
      "Content-Length": String(buffer.length),
      "Content-Disposition": `attachment; filename="${safe}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
