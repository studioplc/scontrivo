"use client";
import { ExportMenu } from "@/components/exports/export-menu";

/** Thin adapter so the list keeps working while the export module evolves. */
export function ExportMenuSlot(props: { expenseIds?: string[]; query?: string }) {
  return <ExportMenu {...props} />;
}
