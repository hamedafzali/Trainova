import { describe, expect, it } from "vitest";
import { LIBRARY_EXERCISES } from "@/data/exercises";
import { dayFrom, momentOn } from "@/server/clientDay";
import { localDayKey } from "@/domain/streak";
import type { Program, UserProfile, WorkoutSession, WorkoutTemplate } from "@/domain/types";
import { trainerContextFromState } from "./trainerState";

const profile: UserProfile = { displayName: null, role: "user", goal: "strength", experience: "beginner", onboarded: true };

const tpl = (id: string, name: string, exerciseIds: string[]): WorkoutTemplate => ({
  id,
  owner: "u",
  name,
  notes: null,
  exercises: exerciseIds.map((exerciseId, i) => ({
    id: `${id}-te${i}`,
    exerciseId,
    deviceId: null,
    position: i,
    restSeconds: 90,
    sets: [{ targetReps: 8, targetWeight: 60 }],
  })),
});

const programs: Program[] = [{ id: "p", owner: "u", name: "Starter", source: "library", notes: null, dayTemplateIds: ["dayA"] }];
const sessions: WorkoutSession[] = [
  {
    id: "s1",
    owner: "u",
    templateId: "dayA",
    title: "Day A",
    date: "2026-11-28",
    status: "completed",
    startedAt: "2026-11-28T10:00:00.000Z",
    completedAt: "2026-11-28T10:50:00.000Z",
    reopenedAt: null,
    updatedAt: "2026-11-28T10:50:00.000Z",
  },
];

const state = {
  units: "kg",
  profile,
  programs,
  templates: [tpl("solo", "Arms", ["e-curl"]), tpl("dayA", "Day A", ["e-squat", "e-bench"])],
  sessions,
  sets: [],
  prs: [],
  feedback: [],
  exercises: LIBRARY_EXERCISES,
  checkIns: [],
  foodLog: [],
};

const now = new Date(2026, 10, 30, 12, 0);

describe("trainerContextFromState", () => {
  it("builds the coach's context from the synced document", () => {
    const c = trainerContextFromState(state, { now, viewing: "Workout: Day A" });
    expect(c.workouts.map((w) => [w.ref, w.name, w.program])).toEqual([
      ["W1", "Day A", "Starter"],
      ["W2", "Arms", null],
    ]);
    expect(c.workouts[0].templateId).toBe("dayA");
    expect(c.recent).toHaveLength(1);
    expect(c.viewing).toBe("Workout: Day A");
    expect(c.profile.goal).toBe("strength");
    expect(c.nextWorkout).not.toBeNull();
  });

  it("copes with a missing or damaged document", () => {
    expect(trainerContextFromState(null, { now }).workouts).toEqual([]);
    const junk = { profile: "x", templates: [{ id: "t", name: "No list" }, 7], programs: [{ id: "p" }], sessions: "nope", units: "stone" };
    const c = trainerContextFromState(junk, { now });
    expect(c.workouts).toEqual([]);
    expect(c.units).toBe("kg");
  });

  it("caps what the client has open", () => {
    expect(trainerContextFromState(state, { now, viewing: "x".repeat(5000) }).viewing).toHaveLength(600);
  });
});

describe("client day", () => {
  const server = new Date("2026-11-30T12:00:00Z");

  it("takes the client's day within one day of the server's", () => {
    expect(dayFrom("2026-12-01", server)).toBe("2026-12-01");
    expect(dayFrom("2026-11-29", server)).toBe("2026-11-29");
    expect(dayFrom("2026-12-05", server)).toBe("2026-11-30");
    expect(dayFrom("junk", server)).toBe("2026-11-30");
    expect(dayFrom(undefined, server)).toBe("2026-11-30");
  });

  it("finds the moment on that day closest to now", () => {
    expect(momentOn(localDayKey(now), now)).toBe(now);
    const ahead = momentOn("2026-12-01", now);
    expect(localDayKey(ahead)).toBe("2026-12-01");
    expect(ahead.getHours()).toBe(0);
    const behind = momentOn("2026-11-29", now);
    expect(localDayKey(behind)).toBe("2026-11-29");
    expect(behind.getHours()).toBe(23);
  });
});
