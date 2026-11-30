import { NextResponse } from "next/server";
import { parseEndpoint, parseReminder, parseSubscription, removeSubscription, saveSubscription } from "@/server/push";
import { badRequest, pushRequest } from "@/server/pushRoute";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Saves this browser's subscription and its workout reminder (null for none).
export async function POST(req: Request) {
  const r = await pushRequest(req);
  if (r instanceof NextResponse) return r;
  const sub = parseSubscription(r.body.subscription);
  const reminder = parseReminder(r.body.reminder ?? null);
  if (!sub || reminder === undefined) return badRequest();
  try {
    await saveSubscription(r.pool, r.userId, sub, reminder);
  } catch {
    return badRequest(); // e.g. a time zone Postgres doesn't know
  }
  return new NextResponse(null, { status: 204 });
}

export async function DELETE(req: Request) {
  const r = await pushRequest(req);
  if (r instanceof NextResponse) return r;
  const endpoint = parseEndpoint(r.body.endpoint);
  if (!endpoint) return badRequest();
  await removeSubscription(r.pool, r.userId, endpoint);
  return new NextResponse(null, { status: 204 });
}
