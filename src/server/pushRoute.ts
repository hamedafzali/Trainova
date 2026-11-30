import { NextResponse } from "next/server";
import type { Pool } from "pg";
import { getPool } from "@/server/db";
import { getSessionUser } from "@/server/session";
import { pushConfig } from "@/server/push";

/** Shared checks for the push routes: push configured, database up, signed in, JSON body. */
export async function pushRequest(req: Request): Promise<{ pool: Pool; userId: string; body: Record<string, unknown> } | NextResponse> {
  const pool = getPool();
  if (!pool || !pushConfig()) return NextResponse.json({ error: "Notifications are not configured." }, { status: 503 });
  const user = await getSessionUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    body = null;
  }
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Bad request" }, { status: 400 });
  return { pool, userId: user.userId, body: body as Record<string, unknown> };
}

export const badRequest = () => NextResponse.json({ error: "Bad request" }, { status: 400 });
