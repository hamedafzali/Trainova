// Nutrition actions shared by the web and the native app: food lookup
// (the full USDA list and packaged foods, or the AI finder), building and editing a week's meal plan, and logging from it.

import { BUILT_IN_FOODS } from "@/data/foods";
import {
  MEAL_LABEL,
  type DishPart,
  autoChoices,
  macrosFor,
  planFromChoices,
  swapMeal,
  type Diet,
  type FoodItem,
  type FoodLogEntry,
  type MealChoice,
  type MealPlan,
  type MealSlot,
} from "@/domain/food";
import type { NutritionTargets } from "@/domain/coach";
import { apiFetch, isSignedIn } from "@/lib/auth";
import { stableHash } from "@/lib/hash";
import { uid } from "@/lib/id";
import { useStore } from "@/lib/store";
import { toast } from "@/lib/toast";
import { postCoach } from "@/lib/useCoachData";

export const BARCODE_RE = /^\d{8,14}$/;
export const FOOD_BY_ID = new Map(BUILT_IN_FOODS.map((f) => [f.id, f]));

export type LookupResult = { food?: FoodItem | null; foods?: FoodItem[]; packagedError?: string | null; error?: string };

/** True for a food from the full USDA list (rather than the built-in list or a package). */
export const isUsdaFood = (f: FoodItem) => f.id.startsWith("usda:");

/** Foods by search text (the full USDA list, then packaged foods) or a product by barcode, through our server. */
export async function lookupFood(query: { q: string } | { barcode: string }): Promise<LookupResult> {
  const params = "barcode" in query ? `barcode=${query.barcode}` : `q=${encodeURIComponent(query.q)}`;
  try {
    const res = await apiFetch(`/api/food?${params}`);
    const body = (await res.json().catch(() => ({}))) as LookupResult;
    if (!res.ok) return { error: body.error ?? "Lookup failed." };
    return body;
  } catch {
    return { error: "You're offline. The built-in foods still work." };
  }
}

/**
 * Foods for text the searches didn't find, in any language: the AI turns it
 * into search terms and the server searches the built-in and USDA lists, so
 * the values are USDA's. `foods` is null when the AI couldn't help.
 */
export type AiDish = { name: string; parts: DishPart[] };

export async function aiFindFood(q: string): Promise<{ foods: FoodItem[] | null; dish: AiDish | null; error?: string }> {
  const query = q.trim().toLowerCase();
  const fail = (error: string) => ({ foods: null, dish: null, error });
  if (!isSignedIn()) return fail("Sign in to use the AI food finder.");
  try {
    const res = await apiFetch("/api/ai/coach", {
      method: "POST",
      body: JSON.stringify({ action: "food_find", data: { query }, contextHash: stableHash({ food: query }) }),
    });
    const body = (await res.json().catch(() => null)) as { foods?: unknown; dish?: AiDish | null; error?: unknown } | null;
    const reason = typeof body?.error === "string" ? body.error : null;
    if (!res.ok || !Array.isArray(body?.foods)) return fail(reason ?? `The AI couldn't search right now (error ${res.status}). Try a quick add.`);
    const dish = body.dish && Array.isArray(body.dish.parts) && body.dish.parts.length >= 2 ? body.dish : null;
    return { foods: body.foods as FoodItem[], dish };
  } catch {
    return fail("No connection to the AI. Try again, or use a quick add.");
  }
}

/** "هویج پلو (Carrot rice)": what the user typed, with the English name when it differs. */
export function dishName(typed: string, english: string): string {
  const t = typed.trim();
  return t.toLowerCase() === english.trim().toLowerCase() ? english.trim() : `${t} (${english.trim()})`;
}

/** A recent log entry as a food again, so it can be logged with a new amount. */
export function foodFromEntry(e: FoodLogEntry): FoodItem | null {
  const built = e.foodId ? FOOD_BY_ID.get(e.foodId) : undefined;
  if (built) return built;
  if (!e.grams || e.grams <= 0) return null;
  const k = 100 / e.grams;
  return {
    id: e.foodId ?? `q:${e.name}`,
    name: e.name,
    cat: "meal",
    kcal: Math.round(e.kcal * k),
    p: Math.round(e.p * k * 10) / 10,
    c: Math.round(e.c * k * 10) / 10,
    f: Math.round(e.f * k * 10) / 10,
    portions: [
      [`${e.grams} g (last time)`, e.grams],
      ["100 g", 100],
    ],
  };
}

/** Log `grams` of a food. */
export function logFoodItem(food: FoodItem, grams: number, date: string, meal: MealSlot) {
  useStore.getState().logFood({
    date,
    meal,
    name: food.brand ? `${food.name} (${food.brand})` : food.name,
    foodId: food.id,
    grams,
    ...macrosFor(food, grams),
  });
}

/** Body stats and settings the server needs to recompute the targets itself. */
export type CoachBody = { goal: unknown; sex: unknown; ageYears: unknown; heightCm: unknown; weightKg: unknown; sessionsPerWeek: number; nutrition: unknown };

/**
 * A new plan for the week: the AI picks foods when it's available, else the
 * built-in planner does. Either way the app sizes every portion.
 */
export async function createMealPlan(opts: {
  weekStart: string;
  diet: Diet;
  note: string;
  targets: NutritionTargets;
  aiOn: boolean;
  coachBody: CoachBody;
}): Promise<MealPlan> {
  const { weekStart, diet, targets } = opts;
  const t = { targetCalories: targets.targetCalories, proteinG: targets.proteinG };
  let choices: Record<MealSlot, MealChoice>[] | null = null;
  let source: MealPlan["source"] = "auto";
  if (opts.aiOn) {
    const note = opts.note.trim().slice(0, 200);
    const res = await postCoach<{ choices: Record<MealSlot, MealChoice>[] | null }>(
      "meal_plan",
      { ...opts.coachBody, diet, note },
      stableHash({ weekStart, diet, note, t, n: Date.now() }),
    );
    if (res?.choices?.length === 7) {
      choices = res.choices;
      source = "ai";
    }
  }
  if (!choices) choices = autoChoices(BUILT_IN_FOODS, diet, `${weekStart}:${diet}:${Date.now()}`);
  const at = new Date().toISOString();
  const plan: MealPlan = { id: uid(), weekStart, diet, source, ...t, days: planFromChoices(BUILT_IN_FOODS, choices, t), createdAt: at, updatedAt: at };
  useStore.getState().saveMealPlan(plan);
  return plan;
}

/** Different foods for one meal of a plan. */
export function swapPlanMeal(plan: MealPlan, dayIndex: number, slot: MealSlot) {
  const days = swapMeal(BUILT_IN_FOODS, plan, dayIndex, slot, `${plan.id}:${dayIndex}:${slot}:${Date.now()}`);
  useStore.getState().saveMealPlan({ ...plan, days });
}

/** Log a planned meal as eaten on `date`. */
export function logPlanMeal(plan: MealPlan, dayIndex: number, slot: MealSlot, date: string) {
  const meal = plan.days[dayIndex]?.meals.find((m) => m.slot === slot);
  if (!meal) return;
  for (const it of meal.items) {
    const f = FOOD_BY_ID.get(it.foodId);
    if (f) logFoodItem(f, it.grams, date, slot);
  }
  toast(`Logged ${MEAL_LABEL[slot].toLowerCase()}`);
}
