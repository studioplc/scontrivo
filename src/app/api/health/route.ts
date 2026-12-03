import { NextResponse } from "next/server";
import { db } from "@/server/db";

// Liveness/readiness for Docker & reverse proxy. Reveals nothing sensitive.
export async function GET() {
  try {
    await db.$queryRaw`SELECT 1`;
    return NextResponse.json({ status: "ok" });
  } catch {
    return NextResponse.json({ status: "degraded" }, { status: 503 });
  }
}
