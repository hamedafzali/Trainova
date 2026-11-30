import { describe, expect, it } from "vitest";
import { trainerNutrition } from "./trainer";
import { parseTrainerContext } from "@/services/ai/trainer";
import { renderTrainerContext, TRAINER_SYSTEM_PROMPT } from "@/services/ai/prompts/trainer";
import type { FoodLogEntry } from "./food";
import type { UserProfile } from "./types";

const now = new Date(2026, 10, 30, 18, 0); // 2026-11-30 local
const profile: UserProfile = {
  displayName: null,
  role: "user" as UserProfile["role"],
  goal: "hypertrophy",
  experience: "intermediate",
  onboarded: true,
  sex: "male",
  ageYears: 30,
  heightCm: 180,
  weightKg: 80,
};

let n = 0;
const food = (date: string, kcal: number, p: number): FoodLogEntry => ({
  id: `f${n++}`,
  date,
  meal: "lunch",
  name: "Chicken and rice",
  foodId: null,
  grams: 300,
  kcal,
  p,
  c: 50,
  f: 10,
  createdAt: `${date}T12:00:00Z`,
  updatedAt: `${date}T12:00:00Z`,
} as FoodLogEntry);

const log = [
  food("2026-11-29", 1500, 80),
  food("2026-11-29", 700, 40),
  food("2026-11-27", 1800, 90),
  food("2026-11-20", 3000, 200), // older than a week: ignored
  food("2026-11-30", 600, 35),
];

describe("trainerNutrition", () => {
  it("averages the logged days of the last week and adds today and the targets", () => {
    const out = trainerNutrition({ now, profile, sessions: [], foodLog: log })!;
    expect(out).toMatchObject({ daysLogged: 2, avgKcal: 2000, avgProteinG: 105, todayKcal: 600, todayProteinG: 35 });
    expect(out.targetKcal).toBeGreaterThan(1500);
    expect(out.targetProteinG).toBeGreaterThan(0);
  });

  it("works without body stats, just without targets", () => {
    const out = trainerNutrition({ now, profile: { ...profile, heightCm: null }, sessions: [], foodLog: log })!;
    expect(out.avgKcal).toBe(2000);
    expect(out.targetKcal).toBeNull();
  });

  it("sends nothing when nothing was logged this week", () => {
    expect(trainerNutrition({ now, profile, sessions: [], foodLog: [] })).toBeNull();
    expect(trainerNutrition({ now, profile, sessions: [], foodLog: [food("2026-11-01", 500, 20)] })).toBeNull();
  });

  it("sends nothing when nutrition guidance is off or gated", () => {
    for (const nutrition of [{ optOut: true }, { medical: true }, { pregnancy: true }]) {
      expect(trainerNutrition({ now, profile: { ...profile, nutrition }, sessions: [], foodLog: log })).toBeNull();
    }
    expect(trainerNutrition({ now, profile: { ...profile, ageYears: 16 }, sessions: [], foodLog: log })).toBeNull();
  });
});

describe("nutrition in the coach prompt", () => {
  const base = { today: "2026-11-30", units: "kg", profile: {}, consistency: {}, workouts: [], recent: [], records: [], catalogue: [] };

  it("renders the summary, never single foods", () => {
    const nutrition = trainerNutrition({ now, profile, sessions: [], foodLog: log });
    const text = renderTrainerContext(parseTrainerContext({ ...base, nutrition })!);
    expect(text).toMatch(/NUTRITION \(food diary\): logged 2 of the last 7 days, averaging 2000 kcal, 105 g protein/);
    expect(text).toMatch(/today so far 600 kcal/);
    expect(text).not.toMatch(/Chicken/);
    expect(TRAINER_SYSTEM_PROMPT).toMatch(/Never suggest eating less than their calorie target/);
  });

  it("drops a missing or junk summary and clamps numbers", () => {
    expect(parseTrainerContext(base)!.nutrition).toBeNull();
    expect(parseTrainerContext({ ...base, nutrition: { daysLogged: 0, todayKcal: 0 } })!.nutrition).toBeNull();
    const ctx = parseTrainerContext({ ...base, nutrition: { daysLogged: 99, avgKcal: 1e9, avgProteinG: "x", todayKcal: 100, targetKcal: -5 } })!;
    expect(ctx.nutrition).toMatchObject({ daysLogged: 7, avgKcal: 10_000, avgProteinG: 0, targetKcal: null });
    expect(renderTrainerContext(parseTrainerContext(base)!)).not.toMatch(/NUTRITION/);
  });
});
