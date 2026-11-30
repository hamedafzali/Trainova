"use client";

// A mixed dish found by the AI: its USDA ingredients with the AI's rough share
// of each, for the user to check before logging it as one food.

import { useState } from "react";
import { Minus, Plus } from "lucide-react";
import { dishFood, type DishPart, type FoodItem } from "@/domain/food";

const STEP = 5;

export function DishEditor({ name, parts, onNext }: { name: string; parts: DishPart[]; onNext: (food: FoodItem) => void }) {
  const [pcts, setPcts] = useState(parts.map((p) => p.pct));
  const current = parts.map((p, i) => ({ food: p.food, pct: pcts[i] }));
  const food = dishFood(name, current);
  const total = pcts.reduce((n, v) => n + v, 0);
  const set = (i: number, v: number) => setPcts((xs) => xs.map((x, j) => (j === i ? Math.max(0, Math.min(100, v)) : x)));

  return (
    <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
      <p className="text-sm text-muted">
        The AI split this dish into ingredients from the USDA list. The shares are its rough guess, so change them to match your plate. Oil
        and butter make the biggest difference.
      </p>
      <ul className="divide-y divide-border rounded-card border border-border" data-testid="dish-parts">
        {current.map((p, i) => (
          <li key={p.food.id} className="flex items-center gap-3 px-4 py-2.5">
            <div className="min-w-0 flex-1">
              <p className={`truncate text-[15px] font-medium ${p.pct > 0 ? "text-ink" : "text-muted line-through"}`}>{p.food.name}</p>
              <p className="truncate text-xs text-muted">{p.food.kcal} kcal / 100 g</p>
            </div>
            <button type="button" className="grid h-11 w-11 place-items-center rounded-control text-inkSoft hover:text-ink disabled:opacity-30" onClick={() => set(i, p.pct - STEP)} disabled={p.pct <= 0} aria-label={`Less ${p.food.name}`}>
              <Minus className="h-4 w-4" aria-hidden />
            </button>
            <span className="w-11 text-center font-semibold tabular-nums text-ink" aria-live="polite">
              {total > 0 ? Math.round((p.pct / total) * 100) : 0}%
            </span>
            <button type="button" className="grid h-11 w-11 place-items-center rounded-control text-inkSoft hover:text-ink disabled:opacity-30" onClick={() => set(i, p.pct + STEP)} disabled={p.pct >= 100} aria-label={`More ${p.food.name}`}>
              <Plus className="h-4 w-4" aria-hidden />
            </button>
          </li>
        ))}
      </ul>
      <p className="text-sm text-muted" aria-live="polite">
        {food ? `${food.kcal} kcal · ${food.p} g protein · ${food.c} g carbs · ${food.f} g fat per 100 g` : "Give at least one ingredient a share."}
      </p>
      <button type="button" className="btn-primary w-full" disabled={!food} onClick={() => food && onNext(food)} data-testid="dish-next">
        Choose the amount
      </button>
    </div>
  );
}
