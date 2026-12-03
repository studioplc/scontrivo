import { requireContext } from "@/server/tenancy";
import { route, rateLimit } from "@/server/api";
import { runExport, attachment } from "@/server/exports/run";

export const runtime = "nodejs";
export const maxDuration = 300;

/** GET /api/exports?format=csv|xlsx|json|zip|pdf&ids=a,b | filters (q, period, from, to, category, status, reimbursement, currency, project, min, max) &template=|columns= */
export const GET = route(async (req: Request) => {
  const ctx = await requireContext("expense:read:own");
  await rateLimit(`export:${ctx.userId}`, 20, 60);
  const { buffer, filename, contentType } = await runExport(ctx, new URL(req.url).searchParams);
  return attachment(buffer, filename, contentType);
});

/** POST with JSON { ids: string[], format, template?, columns? } for large selections. */
export const POST = route(async (req: Request) => {
  const ctx = await requireContext("expense:read:own");
  await rateLimit(`export:${ctx.userId}`, 20, 60);
  const body = (await req.json()) as { ids?: string[]; format?: string; template?: string; columns?: string[]; query?: string };
  const sp = new URLSearchParams(body.query ?? "");
  if (body.ids?.length) sp.set("ids", body.ids.join(","));
  if (body.format) sp.set("format", body.format);
  if (body.template) sp.set("template", body.template);
  if (body.columns?.length) sp.set("columns", body.columns.join(","));
  const { buffer, filename, contentType } = await runExport(ctx, sp);
  return attachment(buffer, filename, contentType);
});
