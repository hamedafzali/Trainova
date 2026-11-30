"use client";

import { useMemo, useState } from "react";
import { Check, RefreshCw, ShoppingBasket, Sparkles, Utensils } from "lucide-react";
import { useStore } from "@/lib/store";
import { useAiStatus } from "@/lib/ai";
import { postCoach } from "@/lib/useCoachData";
import { stableHash } from "@/lib/hash";
import { uid } from "@/lib/id";
import { toast } from "@/lib/toast";
import { localDayKey } from "@/domain/streak";
import { BUILT_IN_FOODS } from "@/data/foods";
import {
  CATEGORY_LABEL,
  DIETS,
  DIET_LABEL,
  MEAL_LABEL,
  autoChoices,
  dayTotals,
  macrosFor,
  mealTotals,
  planFromChoices,
  portionHint,
  shoppingList,
  swapMeal,
  weekStartOf,
  type Diet,
  type MealChoice,
  type MealPlan,
  type MealSlot,
} from "@/domain/food";
import type { NutritionTargets } from "@/domain/coach";
import { Segmented } from "@/components/ui/Segmented";
import { shiftDay, WEEKDAYS } from "./dates";

const byId = new Map(BUILT_IN_FOODS.map((f) => [f.id, f]));

type CoachBody = { goal: unknown; sex: unknown; ageYears: unknown; heightCm: unknown; weightKg: unknown; sessionsPerWeek: number; nutrition: unknown };

/** A week of meals sized to the targets: the foods come from the AI or the built-in planner, the amounts never do. */
export function MealPlanView({ targets, coachBody, onSetTargets }: { targets: NutritionTargets | null; coachBody: CoachBody; onSetTargets: () => void }) {
  const today = localDayKey(new Date());
  const weekStart = weekStartOf(today);
  const plans = useStore((s) => s.mealPlans);
  const saveMealPlan = useStore((s) => s.saveMealPlan);
  const logFood = useStore((s) => s.logFood);
  const ai = useAiStatus();
  const aiOn = ai.available === true && ai.signedIn && ai.consented === true;

  const plan = plans.find((p) => p.weekStart === weekStart) ?? null;
  const lastDiet = plans[0]?.diet ?? "any";
  const [diet, setDiet] = useState<Diet>(lastDiet);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const todayIndex = Math.max(0, Math.min(6, Math.round((Date.parse(today) - Date.parse(weekStart)) / 86_400_000)));
  const [dayIndex, setDayIndex] = useState(todayIndex);
  const [showList, setShowList] = useState(false);

  const list = useMemo(() => (plan ? shoppingList(BUILT_IN_FOODS, plan.days) : []), [plan]);

  if (!targets) {
    return (
      <div className="card space-y-3 p-5 text-center" data-testid="plan-needs-targets">
        <Utensils className="mx-auto h-8 w-8 text-muted" aria-hidden />
        <p className="font-semibold text-ink">A meal plan needs your daily targets</p>
        <p className="text-sm text-inkSoft">Portions are sized to your calories and protein, so add your details first.</p>
        <button type="button" className="btn-secondary w-full" onClick={onSetTargets}>
          Set targets
        </button>
      </div>
    );
  }

  const generate = async () => {
    setBusy(true);
    const t = { targetCalories: targets.targetCalories, proteinG: targets.proteinG };
    let choices: Record<MealSlot, MealChoice>[] | null = null;
    let source: MealPlan["source"] = "auto";
    if (aiOn) {
      const cleanNote = note.trim().slice(0, 200);
      const res = await postCoach<{ choices: Record<MealSlot, MealChoice>[] | null }>(
        "meal_plan",
        { ...coachBody, diet, note: cleanNote },
        stableHash({ weekStart, diet, note: cleanNote, t, n: Date.now() })
      );
      if (res?.choices?.length === 7) {
        choices = res.choices;
        source = "ai";
      }
    }
    if (!choices) choices = autoChoices(BUILT_IN_FOODS, diet, `${weekStart}:${diet}:${Date.now()}`);
    const at = new Date().toISOString();
    saveMealPlan({ id: uid(), weekStart, diet, source, ...t, days: planFromChoices(BUILT_IN_FOODS, choices, t), createdAt: at, updatedAt: at });
    setBusy(false);
    setEditing(false);
    setDayIndex(todayIndex);
  };

  if (!plan || editing) {
    return (
      <div className="card space-y-4 p-4 sm:p-5" data-testid="plan-setup">
        <div>
          <h2 className="text-h3 text-ink">Plan this week&apos;s meals</h2>
          <p className="mt-1 text-body-sm text-inkSoft">
            Seven days of simple meals with portions sized to {targets.targetCalories} kcal and {targets.proteinG} g protein a day, plus a shopping list.
          </p>
        </div>
        <div className="space-y-2">
          <p className="section-label">Diet</p>
          <Segmented label="Diet" variant="choice" options={DIETS.map((d) => ({ key: d, label: DIET_LABEL[d] }))} value={diet} onChange={setDiet} />
        </div>
        {aiOn && (
          <label className="block">
            <span className="section-label">Likes and dislikes (optional)</span>
            <input className="input mt-1" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} placeholder="No fish, love rice dishes" />
          </label>
        )}
        <button type="button" className="btn-primary w-full" onClick={generate} disabled={busy} data-testid="plan-generate">
          {aiOn && <Sparkles className="h-4 w-4" aria-hidden />}
          {busy ? "Planning…" : "Create my plan"}
        </button>
        {plan && (
          <button type="button" className="btn-ghost w-full" onClick={() => setEditing(false)}>
            Keep the current plan
          </button>
        )}
      </div>
    );
  }

  const day = plan.days[dayIndex];
  const dayDate = shiftDay(plan.weekStart, dayIndex);
  const totals = day ? dayTotals(BUILT_IN_FOODS, day) : null;

  const swap = (slot: MealSlot) => {
    const days = swapMeal(BUILT_IN_FOODS, plan, dayIndex, slot, `${plan.id}:${dayIndex}:${slot}:${Date.now()}`);
    saveMealPlan({ ...plan, days });
  };

  const logMeal = (slot: MealSlot) => {
    const meal = day?.meals.find((m) => m.slot === slot);
    if (!meal) return;
    for (const it of meal.items) {
      const f = byId.get(it.foodId);
      if (!f) continue;
      logFood({ date: dayDate, meal: slot, name: f.name, foodId: f.id, grams: it.grams, ...macrosFor(f, it.grams) });
    }
    toast(`Logged ${MEAL_LABEL[slot].toLowerCase()}`);
  };

  return (
    <div className="space-y-5" data-testid="plan-view">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted">
          {DIET_LABEL[plan.diet]} · {plan.targetCalories} kcal · {plan.proteinG} g protein
          {plan.source === "ai" && (
            <span className="ml-2 inline-flex items-center gap-1 text-ai">
              <Sparkles className="h-3 w-3" aria-hidden /> AI picks
            </span>
          )}
        </p>
        <button type="button" className="-mr-2 inline-flex min-h-11 items-center gap-1.5 px-2 text-sm font-medium text-accent" onClick={() => setEditing(true)}>
          <RefreshCw className="h-4 w-4" aria-hidden /> New plan
        </button>
      </div>

      {(plan.targetCalories !== targets.targetCalories || plan.proteinG !== targets.proteinG) && (
        <p className="rounded-control bg-surface2 px-4 py-3 text-sm text-inkSoft">
          Your targets changed since this plan was made.{" "}
          <button type="button" className="font-medium text-accent" onClick={() => setEditing(true)}>
            Make a new one
          </button>
        </p>
      )}

      <Segmented
        label="Day"
        options={WEEKDAYS.map((d, i) => ({ key: String(i), label: d }))}
        value={String(dayIndex)}
        onChange={(k) => setDayIndex(Number(k))}
        className="grid grid-cols-7 gap-1"
        itemClassName="px-0"
      />

      {totals && (
        <p className="px-1 text-sm tabular-nums text-inkSoft" data-testid="plan-day-totals">
          <span className="font-semibold text-ink">{totals.kcal} kcal</span> · P {Math.round(totals.p)} g · C {Math.round(totals.c)} g · F {Math.round(totals.f)} g
        </p>
      )}

      {day?.meals.map((meal) => {
        const mt = mealTotals(BUILT_IN_FOODS, meal);
        return (
          <section key={meal.slot} className="card space-y-3 p-4" aria-labelledby={`plan-${meal.slot}`}>
            <div className="flex items-baseline justify-between gap-3">
              <h3 id={`plan-${meal.slot}`} className="font-semibold text-ink">
                {MEAL_LABEL[meal.slot]}
              </h3>
              <span className="text-sm tabular-nums text-muted">{mt.kcal} kcal</span>
            </div>
            <ul className="space-y-1.5">
              {meal.items.map((it) => {
                const f = byId.get(it.foodId);
                if (!f) return null;
                const hint = portionHint(f, it.grams);
                return (
                  <li key={it.foodId} className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="min-w-0 truncate text-ink">{f.name}</span>
                    <span className="shrink-0 tabular-nums text-muted">{hint ?? `${it.grams} g`}</span>
                  </li>
                );
              })}
            </ul>
            <div className="flex gap-2 border-t border-border pt-2">
              <button type="button" className="btn-ghost min-h-11 flex-1 text-sm" onClick={() => swap(meal.slot)}>
                <RefreshCw className="h-4 w-4" aria-hidden /> Swap
              </button>
              {dayDate <= today && (
                <button type="button" className="btn-ghost min-h-11 flex-1 text-sm" onClick={() => logMeal(meal.slot)}>
                  <Check className="h-4 w-4" aria-hidden /> I ate this
                </button>
              )}
            </div>
          </section>
        );
      })}

      <section aria-labelledby="shopping-list">
        <button
          type="button"
          className="card flex w-full items-center gap-3 p-4 text-left"
          aria-expanded={showList}
          aria-controls="shopping-list-body"
          onClick={() => setShowList((v) => !v)}
          data-testid="shopping-toggle"
        >
          <ShoppingBasket className="h-5 w-5 text-accent" aria-hidden />
          <span id="shopping-list" className="flex-1 font-semibold text-ink">
            Shopping list for the week
          </span>
          <span className="text-sm text-muted">{showList ? "Hide" : "Show"}</span>
        </button>
        {showList && (
          <div id="shopping-list-body" className="mt-3 space-y-4">
            <p className="px-1 text-xs text-muted">Weights are as eaten: cooked for rice, pasta and meat, so buy a little less of dry grains and a little more of raw meat.</p>
            {list.map((g) => (
              <div key={g.cat}>
                <h4 className="section-label mb-1.5 px-1">{CATEGORY_LABEL[g.cat]}</h4>
                <ul className="card divide-y divide-border p-0">
                  {g.rows.map((r) => (
                    <li key={r.food.id} className="flex items-baseline justify-between gap-3 px-4 py-2.5 text-sm">
                      <span className="min-w-0 truncate text-ink">{r.food.name}</span>
                      <span className="shrink-0 tabular-nums text-muted">{r.grams >= 1000 ? `${(r.grams / 1000).toFixed(1)} kg` : `${r.grams} g`}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </section>

      <p className="text-[11px] leading-relaxed text-muted">
        General guidance only, not medical or dietetic advice. Nutrition values are from USDA FoodData Central; portions are estimates.
      </p>
    </div>
  );
}
