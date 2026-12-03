import { requireContext } from "@/server/tenancy";
import { route, rateLimit } from "@/server/api";
import { reportPdf } from "@/server/reports/outputs";
import { attachment } from "@/server/exports/run";

export const runtime = "nodejs";
export const maxDuration = 300;

export const GET = route(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const ctx = await requireContext();
  await rateLimit(`report-pdf:${ctx.userId}`, 30, 60);
  const { id } = await params;
  const receipts = new URL(req.url).searchParams.get("receipts") !== "0";
  const { buffer, filename } = await reportPdf(ctx, id, receipts);
  return attachment(buffer, filename, "application/pdf");
});
