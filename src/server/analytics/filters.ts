import { z } from "zod";

/** Filters understood by analytics, search and the /expenses list (query-string compatible). */
export const AnalyticsFiltersSchema = z.object({
  category: z.string().uuid().optional(),
  supplier: z.string().uuid().optional(),
  project: z.string().uuid().optional(),
  user: z.string().uuid().optional(),
  country: z.string().length(2).optional(),
  currency: z.string().length(3).optional(),
  payment: z.string().max(40).optional(),
  reimbursement: z.enum(["NOT_REIMBURSABLE", "PENDING", "IN_REPORT", "APPROVED", "PARTIALLY_PAID", "PAID", "REJECTED"]).optional(),
  costCenter: z.string().uuid().optional(),
  personal: z.enum(["0", "1"]).optional(),
});
export type AnalyticsFilters = z.infer<typeof AnalyticsFiltersSchema>;

export function parseFilters(sp: Record<string, string | string[] | undefined>): AnalyticsFilters {
  const flat: Record<string, string> = {};
  for (const k of Object.keys(AnalyticsFiltersSchema.shape)) {
    const v = sp[k];
    const s = Array.isArray(v) ? v[0] : v;
    if (s) flat[k] = s;
  }
  const r = AnalyticsFiltersSchema.safeParse(flat);
  if (r.success) return r.data;
  // Drop invalid keys individually instead of failing everything.
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(flat)) {
    const one = (AnalyticsFiltersSchema.shape as Record<string, z.ZodTypeAny>)[k].safeParse(v);
    if (one.success) out[k] = v;
  }
  return out as AnalyticsFilters;
}

const ymd = (d: Date) => d.toISOString().slice(0, 10);

/** Builds a drill-down link to /expenses with matching filters. */
export function expensesHref(params: { range?: { from: Date; to: Date } } & { [k: string]: unknown }) {
  const sp = new URLSearchParams();
  const { range, ...rest } = params as { range?: { from: Date; to: Date } } & Record<string, unknown>;
  if (range) {
    sp.set("from", ymd(range.from));
    sp.set("to", ymd(new Date(range.to.getTime() - 86400_000)));
  }
  for (const [k, v] of Object.entries(rest)) if ((typeof v === "string" && v) || typeof v === "number") sp.set(k, String(v));
  return `/expenses?${sp.toString()}`;
}
