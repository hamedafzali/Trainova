import { describe, expect, it } from "vitest";
import { BUILT_IN_FOODS as FOODS } from "@/data/foods";
import {
  autoChoices,
  dayLog,
  dishFood,
  dayTotals,
  DIETS,
  fitsDiet,
  macrosFor,
  planFromChoices,
  portionHint,
  recentFoods,
  searchFoods,
  shoppingList,
  swapMeal,
  validateChoices,
  weekStartOf,
  type FoodLogEntry,
  type MealPlan,
} from "./food";

const byId = new Map(FOODS.map((f) => [f.id, f]));

describe("food data", () => {
  it("has unique ids and sane values", () => {
    expect(new Set(FOODS.map((f) => f.id)).size).toBe(FOODS.length);
    for (const f of FOODS) {
      expect(f.kcal).toBeGreaterThanOrEqual(0);
      expect(f.kcal).toBeLessThan(950);
      // Atwater check: energy roughly matches the macros (drinks with alcohol excepted).
      if (f.cat !== "drink") expect(Math.abs(f.p * 4 + f.c * 4 + f.f * 9 - f.kcal)).toBeLessThan(Math.max(40, f.kcal * 0.15));
      expect(f.portions.length).toBeGreaterThan(0);
    }
  });

  it("computes macros for a portion", () => {
    expect(macrosFor(byId.get("chicken-breast")!, 200)).toEqual({ kcal: 330, p: 62, c: 0, f: 7.2 });
  });

  it("describes portions", () => {
    expect(portionHint(byId.get("egg")!, 100)).toBe("2 × large egg");
    expect(portionHint(byId.get("banana")!, 118)).toBe("1 × medium");
    expect(portionHint(byId.get("rice-white")!, 50)).toBeNull();
  });

  it("searches by every word", () => {
    expect(searchFoods(FOODS, "greek yog").map((f) => f.id)).toContain("greek-yogurt");
    expect(searchFoods(FOODS, "chicken")[0].id).toMatch(/^chicken/);
    expect(searchFoods(FOODS, "")).toEqual([]);
    // Other names, without caring about case or umlauts.
    expect(searchFoods(FOODS, "zwetschgen")[0].id).toBe("plum");
    expect(searchFoods(FOODS, "Pflaume")[0].id).toBe("plum");
    expect(searchFoods(FOODS, "dorrpflaumen")[0].id).toBe("prunes");
    expect(searchFoods(FOODS, "plum").map((f) => f.id)).toEqual(expect.arrayContaining(["plum", "prunes"]));
  });
});

describe("meal plan", () => {
  for (const diet of DIETS) {
    for (const kcal of [1500, 2200, 3200]) {
      it(`lands near ${kcal} kcal for a ${diet} week`, () => {
        const t = { targetCalories: kcal, proteinG: Math.round(kcal / 16) };
        const days = planFromChoices(FOODS, autoChoices(FOODS, diet, `w-${diet}-${kcal}`), t);
        expect(days).toHaveLength(7);
        for (const d of days) {
          const total = dayTotals(FOODS, d);
          expect(Math.abs(total.kcal - kcal) / kcal).toBeLessThan(0.12);
          for (const m of d.meals) for (const it of m.items) {
            expect(fitsDiet(byId.get(it.foodId)!, diet)).toBe(true);
            expect(it.grams).toBeGreaterThan(0);
            expect(it.grams).toBeLessThanOrEqual(500);
          }
        }
      });
    }
  }

  it("is stable for the same seed", () => {
    expect(autoChoices(FOODS, "any", "a")).toEqual(autoChoices(FOODS, "any", "a"));
    expect(autoChoices(FOODS, "any", "a")).not.toEqual(autoChoices(FOODS, "any", "b"));
  });

  it("swaps one meal and leaves the rest", () => {
    const t = { targetCalories: 2200, proteinG: 140 };
    const days = planFromChoices(FOODS, autoChoices(FOODS, "any", "s"), t);
    const plan: MealPlan = { id: "p", weekStart: "2026-11-30", diet: "any", source: "auto", ...t, days, createdAt: "", updatedAt: "" };
    const next = swapMeal(FOODS, plan, 2, "dinner", "x");
    expect(next[0]).toEqual(days[0]);
    const before = days[2].meals.find((m) => m.slot === "dinner")!.items.map((i) => i.foodId);
    const after = next[2].meals.find((m) => m.slot === "dinner")!.items.map((i) => i.foodId);
    expect(after).not.toEqual(before);
    expect(next[2].meals.find((m) => m.slot === "breakfast")).toEqual(days[2].meals.find((m) => m.slot === "breakfast"));
  });

  it("sums the shopping list", () => {
    const days = planFromChoices(FOODS, autoChoices(FOODS, "any", "shop"), { targetCalories: 2000, proteinG: 130 });
    const total = days.flatMap((d) => d.meals.flatMap((m) => m.items)).reduce((a, i) => a + i.grams, 0);
    const listed = shoppingList(FOODS, days).flatMap((g) => g.rows).reduce((a, r) => a + r.grams, 0);
    expect(Math.abs(listed - total)).toBeLessThan(10);
  });

  it("validates AI choices", () => {
    const good = autoChoices(FOODS, "vegetarian", "v");
    expect(validateChoices(FOODS, good, "vegetarian")).toEqual(good);
    const meat = good.map((d) => ({ ...d, lunch: { ...d.lunch, protein: "chicken-breast" } }));
    expect(validateChoices(FOODS, meat, "vegetarian")).toBeNull();
    expect(validateChoices(FOODS, good.slice(0, 3), "vegetarian")).toBeNull();
    const unknown = good.map((d) => ({ ...d, snack: { snack: "made-up" } }));
    expect(validateChoices(FOODS, unknown, "vegetarian")![0].snack).toEqual({});
  });

  it("finds the week's Monday", () => {
    expect(weekStartOf("2026-11-30")).toBe("2026-11-30");
    expect(weekStartOf("2026-12-06")).toBe("2026-11-30");
    expect(weekStartOf("2026-12-07")).toBe("2026-12-07");
  });
});

describe("food log", () => {
  const e = (id: string, date: string, meal: FoodLogEntry["meal"], kcal: number, at: string, foodId: string | null = id): FoodLogEntry => ({
    id, date, meal, name: id, foodId, grams: 100, kcal, p: 10, c: 10, f: 1, createdAt: at, updatedAt: at,
  });
  it("totals a day by meal", () => {
    const log = [e("a", "2026-11-30", "breakfast", 300, "1"), e("b", "2026-11-30", "lunch", 500, "2"), e("c", "2026-11-29", "lunch", 900, "0")];
    const d = dayLog(log, "2026-11-30");
    expect(d.total.kcal).toBe(800);
    expect(d.byMeal.lunch.map((x) => x.id)).toEqual(["b"]);
  });
  it("lists recent foods once each", () => {
    const log = [e("a", "d", "lunch", 1, "1", "egg"), e("b", "d", "lunch", 1, "3", "egg"), e("c", "d", "lunch", 1, "2", "banana")];
    expect(recentFoods(log).map((x) => x.id)).toEqual(["b", "c"]);
  });
});

describe("dishFood", () => {
  const rice = FOODS.find((f) => f.id === "rice-white")!;
  const oil = FOODS.find((f) => f.cat === "fat" && f.kcal > 800)!;

  it("weights each ingredient by its share", () => {
    const d = dishFood("هویج پلو (Carrot rice)", [
      { food: rice, pct: 90 },
      { food: oil, pct: 10 },
    ])!;
    expect(d.kcal).toBe(Math.round(rice.kcal * 0.9 + oil.kcal * 0.1));
    expect(d.name).toBe("هویج پلو (Carrot rice)");
    expect(d.id.startsWith("dish:")).toBe(true);
    expect(d.portions.length).toBeGreaterThan(0);
  });

  it("normalizes shares that don't add up to 100 and ignores zero shares", () => {
    const a = dishFood("x", [{ food: rice, pct: 45 }, { food: oil, pct: 5 }])!;
    const b = dishFood("x", [{ food: rice, pct: 90 }, { food: oil, pct: 10 }, { food: oil, pct: 0 }])!;
    expect(a.kcal).toBe(b.kcal);
    expect(dishFood("x", [{ food: rice, pct: 0 }])).toBeNull();
  });
});
