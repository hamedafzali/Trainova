import { getPool } from "@/server/db";
import { dayFrom, momentOn } from "@/server/clientDay";
import { trainerContextFromState } from "@/services/ai/trainerState";
import type { TrainerContext } from "@/domain/trainer";

/**
 * The coach's context for a trainer or review request, built from the user's synced document. The client sends only
 * its day and, for the chat, what it has open ("viewing"); older clients sent a whole context, so those two are also
 * read from there and the rest of it is ignored. Null when accounts aren't configured.
 */
export async function serverTrainerContext(
  userId: string,
  body: { context?: unknown; today?: unknown; viewing?: unknown },
): Promise<TrainerContext | null> {
  const pool = getPool();
  if (!pool) return null;
  const legacy = (body.context && typeof body.context === "object" ? body.context : {}) as Record<string, unknown>;
  const today = dayFrom(body.today ?? legacy.today);
  const rawViewing = body.viewing === undefined ? legacy.viewing : body.viewing;
  const viewing = typeof rawViewing === "string" && rawViewing.trim() ? rawViewing : null;
  const row = (await pool.query("select data from user_state where user_id = $1", [userId])).rows[0];
  return trainerContextFromState(row?.data, { now: momentOn(today), viewing });
}
