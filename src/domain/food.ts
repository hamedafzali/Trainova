// Food data, food logging and the weekly meal plan.
//
// Every calorie and macro figure here is computed from per-100 g values: the
// built-in list (USDA SR Legacy) or a packaged product's label (Open Food
// Facts). The AI may choose which foods go into a plan, but portions and
// totals always come from this module.

export type FoodCategory =
  | "meat" | "fish" | "egg" | "dairy" | "legume" | "grain" | "veg" | "fruit" | "fat" | "sweet" | "snack" | "sauce" | "drink" | "meal";

/** Slots a food can fill in a generated meal plan. */
export type FoodRole = "protein" | "bprotein" | "carb" | "bcarb" | "veg" | "fruit" | "fat" | "snack";

/** A food with nutrients per 100 g. */
export interface FoodItem {
  id: string;
  name: string;
  cat: FoodCategory;
  roles?: FoodRole[];
  /** USDA FoodData Central id (built-in list only). */
  fdc?: number;
  kcal: number;
  p: number;
  c: number;
  f: number;
  fib?: number;
  /** Household portions: [label, grams]. */
  portions: [string, number][];
  /** Other names people search for, such as the German name. */
  aka?: string[];
  brand?: string;
  barcode?: string;
}

export interface Macros {
  kcal: number;
  p: number;
  c: number;
  f: number;
}

export const MEAL_SLOTS = ["breakfast", "lunch", "dinner", "snack"] as const;
export type MealSlot = (typeof MEAL_SLOTS)[number];
export const MEAL_LABEL: Record<MealSlot, string> = { breakfast: "Breakfast", lunch: "Lunch", dinner: "Dinner", snack: "Snacks" };

/** One logged food. Totals are stored so the entry stands on its own. */
export interface FoodLogEntry {
  id: string;
  date: string; // YYYY-MM-DD
  meal: MealSlot;
  name: string;
  /** Built-in food id, `off:<barcode>` for a packaged product, or null for a quick entry. */
  foodId: string | null;
  grams: number | null;
  kcal: number;
  p: number;
  c: number;
  f: number;
  /** When logged; orders entries within a meal. */
  createdAt: string;
  updatedAt: string;
}

export type Diet = "any" | "pescatarian" | "vegetarian" | "vegan";
export const DIETS: Diet[] = ["any", "pescatarian", "vegetarian", "vegan"];
export const DIET_LABEL: Record<Diet, string> = { any: "Everything", pescatarian: "Pescatarian", vegetarian: "Vegetarian", vegan: "Vegan" };

export interface PlanItem {
  foodId: string;
  grams: number;
}
export interface PlanMeal {
  slot: MealSlot;
  items: PlanItem[];
}
export interface PlanDay {
  meals: PlanMeal[];
}

/** A seven-day plan, Monday first. */
export interface MealPlan {
  id: string;
  /** Monday of the plan's week (YYYY-MM-DD). */
  weekStart: string;
  diet: Diet;
  /** Who chose the foods; portions are always computed. */
  source: "ai" | "auto";
  targetCalories: number;
  proteinG: number;
  days: PlanDay[];
  createdAt: string;
  updatedAt: string;
}

export const FOOD_LIMITS = {
  grams: { min: 1, max: 3000 },
  kcal: { min: 0, max: 5000 },
  macro: { min: 0, max: 500 },
  nameLength: 120,
} as const;

const r1 = (n: number) => Math.round(n * 10) / 10;

/** Nutrients for `grams` of a food. */
export function macrosFor(food: Pick<FoodItem, "kcal" | "p" | "c" | "f">, grams: number): Macros {
  const k = grams / 100;
  return { kcal: Math.round(food.kcal * k), p: r1(food.p * k), c: r1(food.c * k), f: r1(food.f * k) };
}

export function sumMacros(list: Macros[]): Macros {
  const t = list.reduce((a, m) => ({ kcal: a.kcal + m.kcal, p: a.p + m.p, c: a.c + m.c, f: a.f + m.f }), { kcal: 0, p: 0, c: 0, f: 0 });
  return { kcal: Math.round(t.kcal), p: r1(t.p), c: r1(t.c), f: r1(t.f) };
}

/** "1 medium (118 g)"-style hint for a gram amount, when a portion fits it. */
export function portionHint(food: FoodItem, grams: number): string | null {
  for (const [label, g] of food.portions) {
    const n = grams / g;
    const rounded = Math.round(n * 2) / 2;
    if (rounded >= 0.5 && rounded <= 8 && Math.abs(n - rounded) / n < 0.12) {
      const m = label.match(/^1\s+(.*)$/);
      return m ? `${rounded === 1 ? "1" : rounded} × ${m[1]}` : `${rounded} × ${label}`;
    }
  }
  return null;
}

// ── Mixed dishes ────────────────────────────────────────────────────────────

/** One ingredient of a mixed dish and its share of the dish's weight, in percent. */
export type DishPart = { food: FoodItem; pct: number };

/** Portion sizes for a mixed dish. App estimates, not from the AI. */
export const DISH_PORTIONS: [string, number][] = [
  ["1 plate", 350],
  ["1 bowl", 250],
  ["1 cup", 200],
];

/**
 * A mixed dish as one food: per-100 g values are its ingredients' values
 * weighted by their shares (normalized, so they need not add up to 100).
 * Null when no ingredient has a share.
 */
export function dishFood(name: string, parts: DishPart[]): FoodItem | null {
  const used = parts.filter((x) => x.pct > 0);
  const total = used.reduce((n, x) => n + x.pct, 0);
  if (total <= 0) return null;
  const avg = (k: "kcal" | "p" | "c" | "f" | "fib") => used.reduce((n, x) => n + (x.food[k] ?? 0) * x.pct, 0) / total;
  const clean = name.replace(/\s+/g, " ").trim().slice(0, FOOD_LIMITS.nameLength) || "Mixed dish";
  return {
    id: `dish:${norm(clean)}`,
    name: clean,
    cat: "meal",
    kcal: Math.round(avg("kcal")),
    p: r1(avg("p")),
    c: r1(avg("c")),
    f: r1(avg("f")),
    fib: r1(avg("fib")),
    portions: DISH_PORTIONS,
  };
}

// ── Search ──────────────────────────────────────────────────────────────────

const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "");

/** Foods whose name matches every word of the query, best matches first. */
export function searchFoods(foods: FoodItem[], query: string, limit = 20): FoodItem[] {
  const words = norm(query).split(/[^a-z0-9%]+/).filter(Boolean);
  if (words.length === 0) return [];
  const scored: [number, FoodItem][] = [];
  for (const f of foods) {
    const name = norm(f.name + (f.brand ? ` ${f.brand}` : "") + (f.aka?.length ? ` ${f.aka.join(" ")}` : ""));
    if (!words.every((w) => name.includes(w))) continue;
    let score = 0;
    if ([f.name, ...(f.aka ?? [])].some((n) => norm(n).startsWith(words[0]))) score += 4;
    for (const w of words) if (new RegExp(`\\b${w.replace(/[^a-z0-9]/g, "")}`).test(name)) score += 2;
    score -= name.length / 100;
    scored.push([score, f]);
  }
  return scored.sort((a, b) => b[0] - a[0]).slice(0, limit).map(([, f]) => f);
}

// ── Logging ─────────────────────────────────────────────────────────────────

/** A day's entries and totals per meal. */
export function dayLog(log: FoodLogEntry[], date: string) {
  const entries = log.filter((e) => e.date === date).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const byMeal = Object.fromEntries(MEAL_SLOTS.map((m) => [m, entries.filter((e) => e.meal === m)])) as Record<MealSlot, FoodLogEntry[]>;
  return { entries, byMeal, total: sumMacros(entries) };
}

/** Foods logged recently, newest first, one per food (for quick re-logging). */
export function recentFoods(log: FoodLogEntry[], limit = 8): FoodLogEntry[] {
  const seen = new Set<string>();
  const out: FoodLogEntry[] = [];
  for (const e of [...log].sort((a, b) => b.createdAt.localeCompare(a.createdAt))) {
    const key = e.foodId ?? `q:${e.name}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(e);
    if (out.length >= limit) break;
  }
  return out;
}

// ── Meal plan ───────────────────────────────────────────────────────────────

/** Share of the day's calories per meal. */
export const SLOT_SHARE: Record<MealSlot, number> = { breakfast: 0.25, lunch: 0.3, dinner: 0.32, snack: 0.13 };

/** Which slots a meal is built from, in order. */
const SLOT_SHAPE: Record<MealSlot, FoodRole[]> = {
  breakfast: ["bprotein", "bcarb", "fruit"],
  lunch: ["protein", "carb", "veg", "fat"],
  dinner: ["protein", "carb", "veg", "fat"],
  snack: ["snack", "fruit"],
};

const MEAT: FoodCategory[] = ["meat"];
const ANIMAL: FoodCategory[] = ["meat", "fish", "egg", "dairy"];
const ANIMAL_IDS = new Set(["honey", "butter", "cream", "ice-cream", "whey", "egg-noodles", "croissant", "pancakes", "cookie", "pizza", "mayonnaise", "beef-jerky"]);

/** Whether a food fits a diet. */
export function fitsDiet(food: FoodItem, diet: Diet): boolean {
  if (diet === "any") return true;
  if (diet === "pescatarian" || diet === "vegetarian") {
    if (MEAT.includes(food.cat) || food.id === "beef-jerky") return false;
    return diet === "pescatarian" || food.cat !== "fish";
  }
  if (ANIMAL.includes(food.cat) && !["almond-milk", "soy-milk"].includes(food.id)) return false;
  return !ANIMAL_IDS.has(food.id);
}

/** Foods that can fill a role under a diet; breakfast proteins fall back to main proteins. */
export function candidates(foods: FoodItem[], role: FoodRole, diet: Diet): FoodItem[] {
  const fit = foods.filter((f) => f.roles?.includes(role) && fitsDiet(f, diet));
  if (fit.length > 0) return fit;
  if (role === "bprotein") return candidates(foods, "protein", diet);
  if (role === "bcarb") return candidates(foods, "carb", diet);
  return [];
}

/** Default grams for side items; proteins and starches are solved. */
function sideGrams(food: FoodItem, role: FoodRole): number {
  if (role === "veg") return Math.min(150, Math.max(80, (food.portions[0]?.[1] ?? 50) * 3));
  if (role === "fruit") return Math.min(180, food.portions[0]?.[1] ?? 120);
  if (role === "fat") return food.id === "avocado" ? 70 : food.kcal > 800 ? 10 : 20;
  if (role === "snack") return food.portions[0]?.[1] ?? 30;
  return 100;
}

const roundG = (g: number) => (g < 20 ? Math.max(1, Math.round(g)) : Math.round(g / 5) * 5);
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

/**
 * Portions for one meal: sides get fixed amounts, the protein food is sized
 * toward the meal's protein share and the starch fills the remaining
 * calories. Bounded so no portion is silly.
 */
export function solveMeal(
  picks: { food: FoodItem; role: FoodRole }[],
  budget: { kcal: number; p: number },
): PlanItem[] {
  const grams = new Map<number, number>();
  let kcal = 0;
  let protein = 0;
  picks.forEach((x, i) => {
    if (x.role === "protein" || x.role === "bprotein" || x.role === "carb" || x.role === "bcarb") return;
    const g = sideGrams(x.food, x.role);
    grams.set(i, g);
    kcal += (x.food.kcal * g) / 100;
    protein += (x.food.p * g) / 100;
  });
  const pi = picks.findIndex((x) => x.role === "protein" || x.role === "bprotein");
  if (pi >= 0) {
    const f = picks[pi].food;
    const breakfast = picks[pi].role === "bprotein";
    const max = f.cat === "egg" ? (breakfast ? 150 : 200) : f.cat === "dairy" ? 300 : breakfast ? 200 : 300;
    const g = f.p > 0 ? clamp(((budget.p - protein) * 100) / f.p, 40, max) : 100;
    // Never let the protein food eat most of the calories on its own.
    const capped = Math.min(g, ((budget.kcal * 0.65) * 100) / Math.max(f.kcal, 1));
    grams.set(pi, Math.max(40, capped));
    kcal += (f.kcal * grams.get(pi)!) / 100;
  }
  const ci = picks.findIndex((x) => x.role === "carb" || x.role === "bcarb");
  if (ci >= 0) {
    const f = picks[ci].food;
    const dense = f.kcal > 200; // dry oats, bread
    const g = clamp(((budget.kcal - kcal) * 100) / Math.max(f.kcal, 1), dense ? 25 : 60, dense ? 100 : 450);
    grams.set(ci, g);
  }
  return picks.map((x, i) => ({ foodId: x.food.id, grams: roundG(grams.get(i) ?? 100) }));
}

/** Small deterministic PRNG so a week's plan is stable for the same seed. */
function rng(seed: string) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

export interface PlanTargets {
  targetCalories: number;
  proteinG: number;
}

/** Foods per slot, as ids, before portions are solved. */
export type MealChoice = Partial<Record<FoodRole, string>>;

/** Pick foods for one meal, avoiding the ids in `avoid` where possible. */
export function pickMeal(foods: FoodItem[], slot: MealSlot, diet: Diet, rand: () => number, avoid: Set<string> = new Set()): MealChoice {
  const choice: MealChoice = {};
  const used = new Set<string>();
  for (const role of SLOT_SHAPE[slot]) {
    const all = candidates(foods, role, diet).filter((f) => !used.has(f.id));
    const fresh = all.filter((f) => !avoid.has(f.id));
    const pool = fresh.length > 0 ? fresh : all;
    if (pool.length === 0) continue;
    const f = pool[Math.floor(rand() * pool.length)];
    choice[role] = f.id;
    used.add(f.id);
  }
  return choice;
}

/** Portions for a chosen meal against the day's targets. */
export function buildMeal(foods: FoodItem[], slot: MealSlot, choice: MealChoice, t: PlanTargets): PlanMeal {
  const byId = new Map(foods.map((f) => [f.id, f]));
  const picks = SLOT_SHAPE[slot]
    .map((role) => ({ role, food: choice[role] ? byId.get(choice[role]!) : undefined }))
    .filter((x): x is { role: FoodRole; food: FoodItem } => Boolean(x.food));
  const share = SLOT_SHARE[slot];
  return { slot, items: solveMeal(picks, { kcal: t.targetCalories * share, p: t.proteinG * (slot === "snack" ? 0.1 : share * 1.03) }) };
}

/**
 * Close the gap between a day's computed total and the target by scaling
 * the lunch and dinner starches (bounded), so totals land near the target.
 */
export function balanceDay(foods: FoodItem[], day: PlanDay, t: PlanTargets): PlanDay {
  const byId = new Map(foods.map((f) => [f.id, f]));
  const total = dayTotals(foods, day).kcal;
  const gap = t.targetCalories - total;
  if (Math.abs(gap) < t.targetCalories * 0.02) return day;
  const starches: { meal: number; item: number; food: FoodItem }[] = [];
  day.meals.forEach((m, mi) => {
    if (m.slot !== "lunch" && m.slot !== "dinner") return;
    m.items.forEach((it, ii) => {
      const f = byId.get(it.foodId);
      if (f?.roles?.includes("carb")) starches.push({ meal: mi, item: ii, food: f });
    });
  });
  const meals = day.meals.map((m) => ({ ...m, items: m.items.map((i) => ({ ...i })) }));
  const per = starches.length > 0 ? gap / starches.length : 0;
  for (const s of starches) {
    const it = meals[s.meal].items[s.item];
    it.grams = roundG(clamp(it.grams + (per * 100) / Math.max(s.food.kcal, 1), 60, 500));
  }
  // Still off (very low or high targets): scale every portion except the
  // vegetables, within bounds, so the day as a whole meets the target.
  for (let pass = 0; pass < 3; pass++) {
    const now = dayTotals(foods, { meals }).kcal;
    if (Math.abs(t.targetCalories - now) < t.targetCalories * 0.03) break;
    let fixed = 0;
    for (const m of meals) for (const it of m.items) {
      const f = byId.get(it.foodId);
      if (f?.cat === "veg" && !f.roles?.includes("carb")) fixed += (f.kcal * it.grams) / 100;
    }
    const k = clamp((t.targetCalories - fixed) / Math.max(now - fixed, 1), 0.6, 1.6);
    for (const m of meals) for (const it of m.items) {
      const f = byId.get(it.foodId);
      if (!f || (f.cat === "veg" && !f.roles?.includes("carb"))) continue;
      it.grams = roundG(clamp(it.grams * k, 1, 500));
    }
  }
  return { meals };
}

export function dayTotals(foods: FoodItem[], day: PlanDay): Macros {
  const byId = new Map(foods.map((f) => [f.id, f]));
  return sumMacros(day.meals.flatMap((m) => m.items.map((i) => (byId.get(i.foodId) ? macrosFor(byId.get(i.foodId)!, i.grams) : { kcal: 0, p: 0, c: 0, f: 0 }))));
}

export function mealTotals(foods: FoodItem[], meal: PlanMeal): Macros {
  return dayTotals(foods, { meals: [meal] });
}

/** Turn food choices for seven days into a portioned, balanced plan. */
export function planFromChoices(foods: FoodItem[], choices: Record<MealSlot, MealChoice>[], t: PlanTargets): PlanDay[] {
  return choices.map((day) => balanceDay(foods, { meals: MEAL_SLOTS.map((slot) => buildMeal(foods, slot, day[slot] ?? {}, t)) }, t));
}

/** Deterministic seven-day choices: varied, avoiding yesterday's foods per slot. */
export function autoChoices(foods: FoodItem[], diet: Diet, seed: string): Record<MealSlot, MealChoice>[] {
  const rand = rng(seed);
  const days: Record<MealSlot, MealChoice>[] = [];
  for (let d = 0; d < 7; d++) {
    const prev = days[d - 1];
    const day = {} as Record<MealSlot, MealChoice>;
    const usedToday = new Set<string>();
    for (const slot of MEAL_SLOTS) {
      const avoid = new Set([...usedToday, ...Object.values(prev?.[slot] ?? {})]);
      day[slot] = pickMeal(foods, slot, diet, rand, avoid);
      // Later meals the same day prefer foods not eaten yet.
      for (const id of Object.values(day[slot])) if (id) usedToday.add(id);
    }
    days.push(day);
  }
  return days;
}

/** The choices behind an existing plan day (inverse of planFromChoices). */
export function choicesOf(foods: FoodItem[], day: PlanDay): Record<MealSlot, MealChoice> {
  const byId = new Map(foods.map((f) => [f.id, f]));
  const out = {} as Record<MealSlot, MealChoice>;
  for (const m of day.meals) {
    const c: MealChoice = {};
    const shape = SLOT_SHAPE[m.slot];
    m.items.forEach((it, i) => {
      const role = shape[i];
      if (role && byId.has(it.foodId)) c[role] = it.foodId;
    });
    out[m.slot] = c;
  }
  return out;
}

/** Swap one meal for different foods, keeping the rest of the day. */
export function swapMeal(foods: FoodItem[], plan: MealPlan, dayIndex: number, slot: MealSlot, seed: string): PlanDay[] {
  const t = { targetCalories: plan.targetCalories, proteinG: plan.proteinG };
  const day = plan.days[dayIndex];
  if (!day) return plan.days;
  const current = choicesOf(foods, day);
  const avoid = new Set(Object.values(current[slot] ?? {}).filter(Boolean) as string[]);
  const choice = pickMeal(foods, slot, plan.diet, rng(seed), avoid);
  const meals = day.meals.map((m) => (m.slot === slot ? buildMeal(foods, slot, choice, t) : m));
  const next = balanceDay(foods, { meals }, t);
  return plan.days.map((d, i) => (i === dayIndex ? next : d));
}

export interface ShoppingRow {
  food: FoodItem;
  grams: number;
  hint: string | null;
}

/** Everything in a plan, summed per food and grouped by category. */
export function shoppingList(foods: FoodItem[], days: PlanDay[]): { cat: FoodCategory; rows: ShoppingRow[] }[] {
  const byId = new Map(foods.map((f) => [f.id, f]));
  const totals = new Map<string, number>();
  for (const d of days) for (const m of d.meals) for (const it of m.items) totals.set(it.foodId, (totals.get(it.foodId) ?? 0) + it.grams);
  const groups = new Map<FoodCategory, ShoppingRow[]>();
  for (const [id, grams] of totals) {
    const food = byId.get(id);
    if (!food) continue;
    const rows = groups.get(food.cat) ?? [];
    rows.push({ food, grams: Math.round(grams), hint: portionHint(food, grams) });
    groups.set(food.cat, rows);
  }
  const order: FoodCategory[] = ["meat", "fish", "egg", "dairy", "legume", "grain", "veg", "fruit", "fat", "snack", "sweet", "sauce", "drink", "meal"];
  return order.filter((c) => groups.has(c)).map((cat) => ({ cat, rows: groups.get(cat)!.sort((a, b) => a.food.name.localeCompare(b.food.name)) }));
}

export const CATEGORY_LABEL: Record<FoodCategory, string> = {
  meat: "Meat", fish: "Fish & seafood", egg: "Eggs", dairy: "Dairy & alternatives", legume: "Beans, lentils & tofu", grain: "Bread, grains & pasta",
  veg: "Vegetables", fruit: "Fruit", fat: "Nuts, seeds & oils", snack: "Snacks", sweet: "Sweets", sauce: "Sauces", drink: "Drinks", meal: "Ready meals",
};

/** Monday of the week containing `date` (YYYY-MM-DD, local). */
export function weekStartOf(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dow = (dt.getUTCDay() + 6) % 7;
  dt.setUTCDate(dt.getUTCDate() - dow);
  return dt.toISOString().slice(0, 10);
}

/** Validates AI-chosen foods: every id must exist, fit the role and the diet. */
export function validateChoices(foods: FoodItem[], raw: unknown, diet: Diet): Record<MealSlot, MealChoice>[] | null {
  if (!Array.isArray(raw) || raw.length !== 7) return null;
  const byId = new Map(foods.map((f) => [f.id, f]));
  const out: Record<MealSlot, MealChoice>[] = [];
  for (const day of raw) {
    if (!day || typeof day !== "object") return null;
    const clean = {} as Record<MealSlot, MealChoice>;
    for (const slot of MEAL_SLOTS) {
      const meal = (day as Record<string, unknown>)[slot];
      if (!meal || typeof meal !== "object") return null;
      const c: MealChoice = {};
      for (const role of SLOT_SHAPE[slot]) {
        const id = (meal as Record<string, unknown>)[role];
        if (typeof id !== "string") continue;
        const f = byId.get(id);
        if (!f || !fitsDiet(f, diet)) continue;
        if (!candidates(foods, role, diet).some((x) => x.id === id)) continue;
        c[role] = id;
      }
      // A main meal needs its protein and starch; a breakfast its protein.
      if ((slot === "lunch" || slot === "dinner") && (!c.protein || !c.carb)) return null;
      clean[slot] = c;
    }
    out.push(clean);
  }
  return out;
}

export { SLOT_SHAPE };
