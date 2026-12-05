import { llmsResponse } from "@/marketing/llms";

// SITE_URL is a runtime variable (Docker .env): render on request.
export const dynamic = "force-dynamic";

export function GET(req: Request) {
  return llmsResponse(req, false);
}
