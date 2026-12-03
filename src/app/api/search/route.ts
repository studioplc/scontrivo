import { NextResponse } from "next/server";
import { requireContext } from "@/server/tenancy";
import { route, rateLimit } from "@/server/api";
import { universalSearch } from "@/server/search/query";

export const GET = route(async (req: Request) => {
  const ctx = await requireContext();
  await rateLimit(`search:${ctx.userId}`, 120, 60);
  const q = (new URL(req.url).searchParams.get("q") ?? "").slice(0, 200);
  if (q.trim().length < 2) return NextResponse.json({ hits: [] });
  return NextResponse.json({ hits: await universalSearch(ctx, q) });
});
