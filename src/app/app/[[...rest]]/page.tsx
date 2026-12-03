import { redirect } from "next/navigation";

/** Spec URLs `/app` and `/app/<path>` map to the existing app routes: `/app` → `/dashboard`, `/app/x` → `/x`. */
export default async function AppAlias({ params, searchParams }: { params: Promise<{ rest?: string[] }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { rest } = await params;
  const sp = await searchParams;
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) for (const x of Array.isArray(v) ? v : v != null ? [v] : []) qs.append(k, x);
  const path = rest?.length ? `/${rest.map(encodeURIComponent).join("/")}` : "/dashboard";
  redirect(`${path}${qs.size ? `?${qs}` : ""}`);
}
