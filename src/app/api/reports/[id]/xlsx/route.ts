import { requireContext } from "@/server/tenancy";
import { route } from "@/server/api";
import { reportXlsx } from "@/server/reports/outputs";
import { attachment } from "@/server/exports/run";
import { assertFeature } from "@/server/billing/entitlements";

export const runtime = "nodejs";

export const GET = route(async (_req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const ctx = await requireContext();
  await assertFeature(ctx.orgId, "xlsxAdvancedAnalytics");
  const { id } = await params;
  const { buffer, filename } = await reportXlsx(ctx, id);
  return attachment(buffer, filename, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
});
