"use client";

import { useStore } from "@/lib/store";
import { recommendToday } from "@/domain/adaptive";
import { buildTrainerContext, type TrainerContext } from "@/domain/trainer";
import { localDayKey } from "@/domain/streak";
import { pushState } from "@/lib/sync";

/** Snapshot of the local store for the AI trainer, for what the app shows itself (the server builds its own). */
export function currentTrainerContext(viewing: string | null = null): TrainerContext {
  const st = useStore.getState();
  const rec = recommendToday({ templates: st.templates, programs: st.programs, sessions: st.sessions, feedback: st.feedback });
  return buildTrainerContext({
    now: new Date(),
    units: st.units,
    profile: st.profile,
    programs: st.programs,
    templates: st.templates,
    sessions: st.sessions,
    sets: st.sets,
    prs: st.prs,
    feedback: st.feedback,
    exercises: st.exercises,
    nextTemplateId: rec?.templateId ?? null,
    viewing,
    checkIns: st.checkIns,
    foodLog: st.foodLog,
  });
}

/**
 * What a trainer or review request sends. The server builds the context from the synced log, so this pushes local
 * changes first (a workout just finished, food just logged), then sends only the local day and what's on screen.
 */
export async function trainerRequest(viewing: string | null = null): Promise<{ today: string; viewing: string | null }> {
  await pushState();
  return { today: localDayKey(new Date()), viewing };
}
