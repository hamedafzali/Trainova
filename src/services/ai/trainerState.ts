// The AI trainer's context, built on the server from the user's synced document (never from the request body),
// the same way the analyst and exercise coach build theirs. Only the client's day and what it has open on screen
// come from the request.

import { recommendToday } from "@/domain/adaptive";
import { buildTrainerContext, type TrainerContext } from "@/domain/trainer";
import type { Program, SessionFeedback, UserProfile, WorkoutSession, WorkoutTemplate } from "@/domain/types";
import { parseTrainerContext } from "./trainer";

const arr = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v.filter((x) => x && typeof x === "object") as T[]) : []);
const withList = <T,>(items: T[], key: keyof T): T[] => items.filter((x) => Array.isArray(x[key]));

const EMPTY_PROFILE: UserProfile = {
  displayName: null,
  role: "user" as UserProfile["role"],
  goal: null,
  experience: null,
  onboarded: false,
} as unknown as UserProfile;

/** The trainer's context from a stored `user_state.data` document, re-parsed so every limit still applies. */
export function trainerContextFromState(data: unknown, opts: { now: Date; viewing?: string | null }): TrainerContext {
  const d = data && typeof data === "object" ? (data as Record<string, unknown>) : {};
  const profile = d.profile && typeof d.profile === "object" ? ({ ...EMPTY_PROFILE, ...d.profile } as UserProfile) : EMPTY_PROFILE;
  const programs = withList(arr<Program>(d.programs), "dayTemplateIds");
  const templates = withList(arr<WorkoutTemplate>(d.templates), "exercises");
  const sessions = arr<WorkoutSession>(d.sessions);
  const feedback = arr<SessionFeedback>(d.feedback);
  const rec = recommendToday({ templates, programs, sessions, feedback });
  const ctx = buildTrainerContext({
    now: opts.now,
    units: d.units === "lb" ? "lb" : "kg",
    profile,
    programs,
    templates,
    sessions,
    sets: arr(d.sets),
    prs: arr(d.prs),
    feedback,
    exercises: arr(d.exercises),
    nextTemplateId: rec?.templateId ?? null,
    viewing: opts.viewing ?? null,
    checkIns: arr(d.checkIns),
    foodLog: arr(d.foodLog),
  });
  return parseTrainerContext(ctx)!;
}
