import "server-only";
import ExcelJS from "exceljs";
import { ZipArchive } from "archiver";
import { PassThrough } from "node:stream";
import { storage } from "../storage";
import { currencyDecimals, dec, Decimal } from "@/lib/money";
import { cell, NUMERIC_COLUMNS, receiptFileName, type ExportExpense } from "./rows";
import { columnLabel, type ExportColumnKey } from "./columns";

function csvEscape(v: string | number | null) {
  if (v == null) return "";
  const s = String(v);
  // Neutralise spreadsheet formula injection.
  const safe = /^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s) ? `'${s}` : s;
  return /[",\n\r;]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function toCsv(rows: ExportExpense[], cols: ExportColumnKey[], base: string): Buffer {
  const lines = [cols.map((c) => csvEscape(columnLabel(c, base))).join(",")];
  for (const e of rows) lines.push(cols.map((c) => csvEscape(cell(e, c))).join(","));
  return Buffer.from("﻿" + lines.join("\r\n") + "\r\n", "utf8");
}

export function toJson(rows: ExportExpense[], cols: ExportColumnKey[], base: string, meta: Record<string, unknown>): Buffer {
  const data = rows.map((e) => Object.fromEntries(cols.map((c) => [c, cell(e, c)])));
  return Buffer.from(JSON.stringify({ ...meta, baseCurrency: base, columns: cols, count: rows.length, expenses: data }, null, 2), "utf8");
}

function numFmt(decimals: number) {
  return decimals === 0 ? "#,##0" : `#,##0.${"0".repeat(decimals)}`;
}

export async function toXlsx(rows: ExportExpense[], cols: ExportColumnKey[], base: string, title: string): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "DolceBazar";
  wb.created = new Date();
  const ws = wb.addWorksheet("Dépenses", { views: [{ state: "frozen", ySplit: 1 }] });
  ws.columns = cols.map((c) => ({ header: columnLabel(c, base), key: c, width: c === "description" || c === "supplier" ? 32 : c === "receiptFile" ? 44 : 16 }));
  const header = ws.getRow(1);
  header.font = { bold: true, color: { argb: "FFFFFFFF" } };
  header.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF101828" } };
  header.alignment = { vertical: "middle" };
  header.height = 20;
  for (const e of rows) {
    const values: Record<string, unknown> = {};
    for (const c of cols) {
      const v = cell(e, c);
      if (c === "date" && v) values[c] = new Date(`${v}T00:00:00Z`);
      else values[c] = NUMERIC_COLUMNS.has(c) && v != null ? Number(v) : v; // display only; source of truth stays decimal strings
    }
    const row = ws.addRow(values);
    for (const c of cols) {
      const cl = row.getCell(c);
      if (c === "originalAmount" || c === "taxes") cl.numFmt = numFmt(currencyDecimals(e.currency));
      if (c === "baseAmount") cl.numFmt = numFmt(currencyDecimals(base));
      if (c === "fxRate") cl.numFmt = "0.000000";
      if (c === "date") cl.numFmt = "yyyy-mm-dd";
    }
  }
  if (cols.length) ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: cols.length } };

  // Summary sheet: totals by category & currency in base currency (Decimal arithmetic).
  const s = wb.addWorksheet("Synthèse");
  s.columns = [{ header: "Catégorie", key: "k", width: 32 }, { header: "Nombre", key: "n", width: 10 }, { header: `Total ${base}`, key: "t", width: 18 }];
  s.getRow(1).font = { bold: true };
  const byCat = new Map<string, { n: number; t: Decimal }>();
  let grand = new Decimal(0);
  for (const e of rows) {
    const k = e.category?.name ?? "Sans catégorie";
    const cur = byCat.get(k) ?? { n: 0, t: new Decimal(0) };
    cur.n++;
    cur.t = cur.t.plus(dec(e.baseAmount.toString()));
    grand = grand.plus(dec(e.baseAmount.toString()));
    byCat.set(k, cur);
  }
  s.addRow({ k: title }).font = { italic: true };
  for (const [k, v] of [...byCat.entries()].sort((a, b) => b[1].t.comparedTo(a[1].t))) {
    const r = s.addRow({ k, n: v.n, t: Number(v.t.toFixed(currencyDecimals(base))) });
    r.getCell("t").numFmt = numFmt(currencyDecimals(base));
  }
  const tr = s.addRow({ k: "Total", n: rows.length, t: Number(grand.toFixed(currencyDecimals(base))) });
  tr.font = { bold: true };
  tr.getCell("t").numFmt = numFmt(currencyDecimals(base));
  const byCur = new Map<string, Decimal>();
  for (const e of rows) byCur.set(e.currency, (byCur.get(e.currency) ?? new Decimal(0)).plus(dec(e.total.toString())));
  s.addRow({});
  s.addRow({ k: "Totaux en devise d’origine" }).font = { bold: true };
  for (const [c, t] of byCur) {
    const r = s.addRow({ k: c, t: Number(t.toFixed(currencyDecimals(c))) });
    r.getCell("t").numFmt = numFmt(currencyDecimals(c));
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

/** ZIP: depenses.csv + depenses.json + justificatifs/<consistent names>. Missing files are listed in MANQUANTS.txt. */
export async function toZip(rows: ExportExpense[], cols: ExportColumnKey[], base: string, meta: Record<string, unknown>, extra?: { name: string; data: Buffer }[]): Promise<Buffer> {
  const { db } = await import("../db");
  const archive = new ZipArchive({ zlib: { level: 6 } });
  const out = new PassThrough();
  const chunks: Buffer[] = [];
  out.on("data", (c: Buffer) => chunks.push(c));
  const done = new Promise<void>((resolve, reject) => {
    out.on("end", () => resolve());
    archive.on("error", reject);
  });
  archive.pipe(out);
  archive.append(toCsv(rows, cols, base), { name: "depenses.csv" });
  archive.append(toJson(rows, cols, base, meta), { name: "depenses.json" });
  for (const x of extra ?? []) archive.append(x.data, { name: x.name });
  const store = storage();
  const missing: string[] = [];
  const used = new Set<string>();
  const docs = await db.document.findMany({
    where: { expenseId: { in: rows.map((r) => r.id) }, organizationId: rows[0]?.organizationId ?? "" },
    orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }],
    select: { expenseId: true, storageKey: true, mimeType: true, originalFilename: true },
  });
  const byExpense = new Map<string, typeof docs>();
  for (const d of docs) byExpense.set(d.expenseId!, [...(byExpense.get(d.expenseId!) ?? []), d]);
  for (const e of rows) {
    const list = byExpense.get(e.id) ?? [];
    for (let i = 0; i < list.length; i++) {
      const d = list[i];
      let name = `justificatifs/${receiptFileName(e, d, i ? `_${i + 1}` : "")}`;
      while (used.has(name)) name = name.replace(/(\.\w+)$/, "_dup$1");
      used.add(name);
      try {
        archive.append(await store.get(d.storageKey), { name });
      } catch {
        missing.push(name);
      }
    }
  }
  if (missing.length) archive.append(`Ces fichiers n’ont pas pu être lus depuis le stockage :\n${missing.join("\n")}\n`, { name: "MANQUANTS.txt" });
  await archive.finalize();
  await done;
  return Buffer.concat(chunks);
}
