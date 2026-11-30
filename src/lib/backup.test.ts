import { describe, expect, it } from "vitest";
import { buildSetsCsv, CSV_HEADER } from "./backup";
import type { WorkoutSession, WorkoutSet } from "@/domain/types";

const session = (id: string, status: WorkoutSession["status"], notes: string | null = null): WorkoutSession => ({
  id,
  owner: "local",
  templateId: null,
  title: "Push, heavy",
  date: "2026-10-01",
  status,
  startedAt: `2026-10-01T10:00:00.000Z`,
  completedAt: null,
  reopenedAt: null,
  updatedAt: "",
  notes,
});

const set = (id: string, sessionId: string, completed = true): WorkoutSet => ({
  id,
  owner: "local",
  sessionId,
  exerciseId: "bench",
  deviceId: null,
  setIndex: 0,
  targetReps: 8,
  targetWeight: 60,
  actualReps: 8,
  actualWeight: 60,
  rpe: null,
  completed,
  completedAt: null,
});

describe("buildSetsCsv", () => {
  it("writes completed sets with escaped text and skips archived/open ones", () => {
    const csv = buildSetsCsv({
      sessions: [session("s1", "completed", 'felt "great"'), session("s2", "archived")],
      sets: [set("a", "s1"), set("b", "s1", false), set("c", "s2")],
      exercises: [{ id: "bench", name: "Bench Press", owner: null, defaultDeviceId: null, isCompound: true, primaryMuscle: "chest" }],
    });
    const lines = csv.trim().split("\n");
    expect(lines[0]).toBe(CSV_HEADER.join(","));
    expect(lines).toHaveLength(2);
    expect(lines[1]).toBe('2026-10-01,"Push, heavy",Bench Press,1,normal,60,8,,,,,"felt ""great"""');
  });
});

describe("buildBackup", () => {
  it("marks weights canonical so a lb user's re-import isn't converted twice", async () => {
    const { buildBackup } = await import("./backup");
    const { upgradeWeights, SCHEMA_VERSION } = await import("@/domain/legacy");
    const backup = buildBackup({ units: "lb", sets: [set("a", "s1")] }, SCHEMA_VERSION);
    const restored = upgradeWeights(JSON.parse(JSON.stringify(backup)));
    expect((restored.sets as WorkoutSet[])[0].actualWeight).toBe(60);
  });
});

describe("full backup", () => {
  it("carries everything the store keeps except the session", async () => {
    const { BACKUP_KEYS } = await import("./backup");
    const { useStore } = await import("./store");
    const kept = Object.keys(useStore.persist.getOptions().partialize!(useStore.getState()) as object).filter((k) => k !== "session");
    expect([...BACKUP_KEYS].sort()).toEqual(kept.sort());
  });

  it("round-trips the food diary and check-ins, and an older backup keeps them", async () => {
    const { backupSource, buildBackup } = await import("./backup");
    const { useStore } = await import("./store");
    const entry = { id: "f1", date: "2026-11-30", meal: "lunch", name: "Plums", foodId: null, grams: 100, kcal: 46, p: 1, c: 11, f: 0 };
    useStore.setState({ foodLog: [entry] as never, checkIns: [{ id: "c1", date: "2026-11-30" }] as never });
    const file = JSON.parse(JSON.stringify(buildBackup(backupSource(useStore.getState()), 99)));
    expect(file.foodLog).toHaveLength(1);
    useStore.setState({ foodLog: [], checkIns: [] });
    expect(useStore.getState().importBackup(file)).toBe(true);
    expect(useStore.getState().foodLog).toHaveLength(1);
    expect(useStore.getState().checkIns).toHaveLength(1);

    const older = { ...file };
    delete older.foodLog;
    delete older.checkIns;
    expect(useStore.getState().importBackup(older)).toBe(true);
    expect(useStore.getState().foodLog).toHaveLength(1);
  });
});
