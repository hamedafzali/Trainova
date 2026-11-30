"use client";

import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Plus, Trash2 } from "lucide-react";
import { useStore } from "@/lib/store";
import { localDayKey } from "@/domain/streak";
import { MEAL_LABEL, MEAL_SLOTS, dayLog, sumMacros, type MealSlot } from "@/domain/food";
import type { NutritionTargets } from "@/domain/coach";
import { ProgressRing } from "@/components/ui/ProgressRing";
import { FoodPicker } from "./FoodPicker";
import { dayLabel, shiftDay } from "./dates";

function MacroBar({ label, value, target }: { label: string; value: number; target: number | null }) {
  const pct = target ? Math.min(1, value / target) : 0;
  return (
    <div>
      <div className="flex items-baseline justify-between text-xs">
        <span className="font-medium text-inkSoft">{label}</span>
        <span className="tabular-nums text-muted">
          <span className="font-semibold text-ink">{Math.round(value)}</span>
          {target ? ` / ${target} g` : " g"}
        </span>
      </div>
      {target ? (
        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface2" aria-hidden>
          <div className="h-full rounded-full bg-accentFill transition-[width] duration-500" style={{ width: `${pct * 100}%` }} />
        </div>
      ) : null}
    </div>
  );
}

/** One day's food log against the targets, with a picker per meal. */
export function FoodLogView({ targets, onSetTargets }: { targets: NutritionTargets | null; onSetTargets: () => void }) {
  const today = localDayKey(new Date());
  const [date, setDate] = useState(today);
  const [adding, setAdding] = useState<MealSlot | null>(null);
  const log = useStore((s) => s.foodLog);
  const removeFoodLog = useStore((s) => s.removeFoodLog);
  const day = useMemo(() => dayLog(log, date), [log, date]);
  const eaten = day.total.kcal;
  const left = targets ? targets.targetCalories - eaten : null;

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-2">
        <button type="button" className="grid h-11 w-11 place-items-center rounded-control text-inkSoft hover:text-ink" onClick={() => setDate(shiftDay(date, -1))} aria-label="Previous day">
          <ChevronLeft className="h-5 w-5" aria-hidden />
        </button>
        <button type="button" className="min-h-11 px-3 text-[15px] font-semibold text-ink" onClick={() => setDate(today)} aria-live="polite" data-testid="log-date">
          {dayLabel(date, today)}
        </button>
        <button
          type="button"
          className="grid h-11 w-11 place-items-center rounded-control text-inkSoft hover:text-ink disabled:opacity-30"
          onClick={() => setDate(shiftDay(date, 1))}
          disabled={date >= today}
          aria-label="Next day"
        >
          <ChevronRight className="h-5 w-5" aria-hidden />
        </button>
      </div>

      <section className="card flex items-center gap-5 p-4 sm:p-5" aria-label="Calories today" data-testid="food-summary">
        {targets ? (
          <ProgressRing value={eaten / targets.targetCalories} size={104} label={`${eaten} of ${targets.targetCalories} kcal`} />
        ) : null}
        <div className="min-w-0 flex-1 space-y-3">
          <div>
            <p className="text-2xl font-bold tabular-nums text-ink">
              {eaten}
              <span className="ml-1 text-sm font-medium text-muted">{targets ? `/ ${targets.targetCalories} kcal` : "kcal"}</span>
            </p>
            {left !== null ? (
              <p className={`text-xs ${left < 0 ? "text-flame" : "text-muted"}`}>{left >= 0 ? `${left} kcal left` : `${-left} kcal over`}</p>
            ) : (
              <button type="button" onClick={onSetTargets} className="text-xs font-medium text-accent">
                Set daily targets
              </button>
            )}
          </div>
          <div className="space-y-2">
            <MacroBar label="Protein" value={day.total.p} target={targets?.proteinG ?? null} />
            <MacroBar label="Carbs" value={day.total.c} target={targets?.carbG ?? null} />
            <MacroBar label="Fat" value={day.total.f} target={targets?.fatG ?? null} />
          </div>
        </div>
      </section>

      {MEAL_SLOTS.map((slot) => {
        const entries = day.byMeal[slot];
        const total = sumMacros(entries).kcal;
        return (
          <section key={slot} aria-labelledby={`meal-${slot}`} data-testid={`meal-${slot}`}>
            <div className="mb-2 flex items-center justify-between gap-3 px-1">
              <h2 id={`meal-${slot}`} className="text-base font-semibold text-ink">
                {MEAL_LABEL[slot]}
                {total > 0 && <span className="ml-2 text-sm font-normal tabular-nums text-muted">{total} kcal</span>}
              </h2>
              <button type="button" className="-mr-2 inline-flex min-h-11 items-center gap-1 px-2 text-sm font-medium text-accent" onClick={() => setAdding(slot)}>
                <Plus className="h-4 w-4" aria-hidden /> Add<span className="sr-only"> to {MEAL_LABEL[slot]}</span>
              </button>
            </div>
            {entries.length > 0 ? (
              <ul className="card divide-y divide-border overflow-hidden p-0">
                {entries.map((e) => (
                  <li key={e.id} className="flex items-center gap-3 py-2 pl-4 pr-1">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-medium text-ink">{e.name}</span>
                      <span className="block truncate text-xs text-muted">
                        {e.grams ? `${e.grams} g · ` : ""}P {Math.round(e.p)} · C {Math.round(e.c)} · F {Math.round(e.f)}
                      </span>
                    </span>
                    <span className="text-sm font-semibold tabular-nums text-ink">{e.kcal}</span>
                    <button type="button" className="grid h-11 w-11 place-items-center rounded-control text-muted hover:text-danger" onClick={() => removeFoodLog(e.id)} aria-label={`Remove ${e.name}`}>
                      <Trash2 className="h-4 w-4" aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <button
                type="button"
                onClick={() => setAdding(slot)}
                className="w-full rounded-card border border-dashed border-border px-5 py-4 text-center text-sm text-muted transition-colors hover:text-ink"
              >
                Nothing logged
              </button>
            )}
          </section>
        );
      })}

      <FoodPicker open={adding !== null} date={date} meal={adding ?? "breakfast"} onClose={() => setAdding(null)} />
    </div>
  );
}
