import { NextResponse } from "next/server";
import { cancelRest, MAX_REST_MS, parseEndpoint, scheduleRest } from "@/server/push";
import { badRequest, pushRequest } from "@/server/pushRoute";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// The app went to the background mid-rest: push "rest's over" at `at` (epoch ms).
export async function POST(req: Request) {
  const r = await pushRequest(req);
  if (r instanceof NextResponse) return r;
  const endpoint = parseEndpoint(r.body.endpoint);
  const at = r.body.at;
  const now = Date.now();
  if (!endpoint || typeof at !== "number" || !Number.isFinite(at) || at > now + MAX_REST_MS) return badRequest();
  if (at <= now) return new NextResponse(null, { status: 204 });
  if (!(await scheduleRest(r.pool, r.userId, endpoint, new Date(at)))) return NextResponse.json({ error: "Unknown subscription" }, { status: 404 });
  return new NextResponse(null, { status: 204 });
}

// Back in the app: the timer on screen takes over.
export async function DELETE(req: Request) {
  const r = await pushRequest(req);
  if (r instanceof NextResponse) return r;
  const endpoint = parseEndpoint(r.body.endpoint);
  if (!endpoint) return badRequest();
  await cancelRest(r.pool, r.userId, endpoint);
  return new NextResponse(null, { status: 204 });
}
