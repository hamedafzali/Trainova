import { NextRequest, NextResponse } from "next/server";
import { authorizeAiRequest, isAuthorizedAiRequest } from "@/server/aiGuard";
import { aiConfigured } from "@/server/aiConfig";
import { meteredAi } from "@/server/aiRuns";
import { getPool } from "@/server/db";
import { getSessionUser } from "@/server/session";
import { dayFrom } from "@/server/clientDay";
import { ANALYST_PERIODS, ANALYST_SCHEMA } from "@/domain/analyst";
import { analyse, analystInputFromState } from "@/services/ai/analyst";
import { getAnalysis, saveAnalysis } from "@/server/analystCache";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST { weeks, today } → { evidence, interpretation, fallback, dataVersion }.
 * The evidence is built here from the synced document, never from the request.
 */
export async function POST(request: NextRequest) {
  const pool = getPool();
  if (!pool) return NextResponse.json({ error: "Accounts are not configured.", code: "AI_DISABLED" }, { status: 503 });

  const ai = aiConfigured();
  let userId: string;
  if (ai) {
    const auth = await authorizeAiRequest(request);
    if (!isAuthorizedAiRequest(auth)) return auth.response;
    userId = auth.user.userId;
  } else {
    const user = await getSessionUser(request);
    if (!user) return NextResponse.json({ error: "Sign in to use the analyst.", code: "UNAUTHORIZED" }, { status: 401 });
    userId = user.userId;
  }

  const body = (await request.json().catch(() => null)) as { weeks?: unknown; today?: unknown } | null;
  const weeks = ANALYST_PERIODS.find((p) => p === body?.weeks);
  if (!weeks) return NextResponse.json({ error: "Choose 4, 8 or 12 weeks.", code: "INVALID_INPUT" }, { status: 400 });
  const today = dayFrom(body?.today);

  const row = (await pool.query("select data, version from user_state where user_id = $1", [userId])).rows[0];
  const dataVersion = row ? Number(row.version) : 0;
  const key = `${userId}:${dataVersion}:${weeks}:${today}:${ANALYST_SCHEMA}:${ai ? "ai" : "rules"}`;

  // One analysis per user, synced-data version, period and day (shared across instances).
  let result = await getAnalysis(key);
  const cached = Boolean(result);
  if (!result) {
    try {
      const input = analystInputFromState(row?.data);
      result = await meteredAi({ userId, task: "analyst", inputVersion: ANALYST_SCHEMA }, () =>
        analyse(input, weeks, today, { ai }),
      );
    } catch (e) {
      console.error("Analyst error:", e instanceof Error ? e.message : e);
      return NextResponse.json({ error: "Something went wrong. Try again.", code: "INTERNAL" }, { status: 500 });
    }
    // An outage is retried on the next request rather than remembered.
    if (result.fallback !== "unavailable") await saveAnalysis(key, result);
  }
  return NextResponse.json({ ...result, dataVersion, cached });
}
