import { NextResponse } from "next/server";
import { getPool } from "@/server/db";
import { pushConfig } from "@/server/push";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// The public key browsers subscribe with; 503 while notifications aren't set up.
export async function GET() {
  const config = pushConfig();
  if (!config || !getPool()) return NextResponse.json({ error: "Notifications are not configured." }, { status: 503 });
  return NextResponse.json({ publicKey: config.publicKey });
}
