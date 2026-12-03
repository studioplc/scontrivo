import "server-only";
import { NextResponse } from "next/server";
import { z, ZodError } from "zod";
import { HttpError } from "./tenancy";
import { IngestError } from "./documents/ingest";
import { PlanLimitError } from "./billing/entitlements";

// Default validation messages in French for every schema parsed on the server.
z.config(z.locales.fr());

/** Wraps a route handler: consistent JSON errors, no stack traces or secrets leaked to clients. */
export function route<A extends unknown[]>(fn: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    try {
      return await fn(...args);
    } catch (e) {
      if (e instanceof HttpError) return NextResponse.json({ error: e.message }, { status: e.status });
      if (e instanceof ZodError) return NextResponse.json({ error: "Données invalides", issues: e.issues.map((i) => ({ path: i.path.join("."), message: i.message })) }, { status: 400 });
      if (e instanceof IngestError) return NextResponse.json({ error: e.message }, { status: 422 });
      if (e instanceof PlanLimitError) return NextResponse.json({ error: e.message, code: e.code }, { status: 402 });
      console.error("[api]", (e as Error).message);
      return NextResponse.json({ error: "Une erreur est survenue. Veuillez réessayer." }, { status: 500 });
    }
  };
}

/** Server-action result shape used across the app. */
export type ActionResult<T = undefined> = { ok: true; data?: T; message?: string } | { ok: false; error: string };

export async function action<T>(fn: () => Promise<T>, okMessage?: string): Promise<ActionResult<T>> {
  try {
    const data = await fn();
    return { ok: true, data, message: okMessage };
  } catch (e) {
    if (e instanceof HttpError) return { ok: false, error: e.message };
    if (e instanceof ZodError) return { ok: false, error: e.issues[0]?.message ?? "Données invalides" };
    if (e instanceof IngestError) return { ok: false, error: e.message };
    if (e instanceof PlanLimitError) return { ok: false, error: e.message };
    const msg = (e as Error).message;
    console.error("[action]", msg);
    // Surface business-rule messages (thrown as plain Error with user-facing text) but never internals.
    return { ok: false, error: msg && msg.length < 200 && !/prisma|ECONN|stack|sql/i.test(msg) ? msg : "Une erreur est survenue" };
  }
}

/** Basic fixed-window rate limit backed by Redis (per key). */
export async function rateLimit(key: string, limit: number, windowSec: number) {
  const { redis } = await import("./jobs/connection");
  const k = `rl:${key}:${Math.floor(Date.now() / 1000 / windowSec)}`;
  const n = await redis().incr(k);
  if (n === 1) await redis().expire(k, windowSec);
  if (n > limit) throw new HttpError(429, "Trop de requêtes — veuillez patienter un instant");
}
