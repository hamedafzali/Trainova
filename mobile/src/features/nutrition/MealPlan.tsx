// A week of meals sized to the targets (src/components/nutrition/MealPlanView.tsx on the web).
// The foods come from the AI or the built-in planner; the amounts never come from the AI.

import { useMemo, useState } from "react";
import { Pressable, View } from "react-native";
import { Check, RefreshCw, ShoppingBasket, Sparkles } from "lucide-react-native";
import { BUILT_IN_FOODS } from "@/data/foods";
import { CATEGORY_LABEL, DIETS, DIET_LABEL, MEAL_LABEL, dayTotals, mealTotals, portionHint, shoppingList, weekStartOf, type Diet } from "@/domain/food";
import type { NutritionTargets } from "@/domain/nutrition";
import { localDayKey } from "@/domain/streak";
import { shiftDay, WEEKDAYS } from "@/components/nutrition/dates";
import { useAiStatus } from "@/lib/ai";
import { FOOD_BY_ID, createMealPlan, logPlanMeal, swapPlanMeal, type CoachBody } from "@/lib/nutritionActions";
import { useStore } from "@/lib/store";
import { Badge, Button, Card, Chip, Field, ListCard, Row, Segmented, Txt } from "~/ui/kit";
import { usePalette } from "~/ui/theme";

export function MealPlan({ targets, coachBody, onSetTargets }: { targets: NutritionTargets | null; coachBody: CoachBody; onSetTargets: () => void }) {
  const p = usePalette();
  const today = localDayKey(new Date());
  const weekStart = weekStartOf(today);
  const plans = useStore((s) => s.mealPlans);
  const ai = useAiStatus();
  const aiOn = ai.available === true && ai.signedIn && ai.consented === true;

  const plan = plans.find((x) => x.weekStart === weekStart) ?? null;
  const [diet, setDiet] = useState<Diet>(plans[0]?.diet ?? "any");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const todayIndex = Math.max(0, Math.min(6, Math.round((Date.parse(today) - Date.parse(weekStart)) / 86_400_000)));
  const [dayIndex, setDayIndex] = useState(todayIndex);
  const [showList, setShowList] = useState(false);
  const list = useMemo(() => (plan ? shoppingList(BUILT_IN_FOODS, plan.days) : []), [plan]);

  if (!targets) {
    return (
      <Card style={{ gap: 10 }}>
        <Txt v="h3">A meal plan needs your daily targets</Txt>
        <Txt v="bodySm">Portions are sized to your calories and protein, so add your details first.</Txt>
        <Button variant="secondary" label="Set targets" onPress={onSetTargets} />
      </Card>
    );
  }

  const generate = async () => {
    setBusy(true);
    try {
      await createMealPlan({ weekStart, diet, note, targets, aiOn, coachBody });
    } finally {
      setBusy(false);
    }
    setEditing(false);
    setDayIndex(todayIndex);
  };

  if (!plan || editing) {
    return (
      <Card style={{ gap: 14 }}>
        <View style={{ gap: 4 }}>
          <Txt v="h2">Plan this week’s meals</Txt>
          <Txt v="bodySm">
            {`Seven days of simple meals with portions sized to ${targets.targetCalories} kcal and ${targets.proteinG} g protein a day, plus a shopping list.`}
          </Txt>
        </View>
        <Txt v="eyebrow">Diet</Txt>
        <Row style={{ flexWrap: "wrap" }}>
          {DIETS.map((d) => (
            <Chip key={d} label={DIET_LABEL[d]} on={diet === d} onPress={() => setDiet(d)} />
          ))}
        </Row>
        {aiOn && <Field label="Likes and dislikes (optional)" value={note} maxLength={200} onChangeText={setNote} placeholder="No fish, love rice dishes" />}
        <Button icon={aiOn ? Sparkles : undefined} label={busy ? "Planning…" : "Create my plan"} busy={busy} onPress={generate} />
        {plan && <Button variant="ghost" label="Keep the current plan" onPress={() => setEditing(false)} />}
      </Card>
    );
  }

  const day = plan.days[dayIndex];
  const dayDate = shiftDay(plan.weekStart, dayIndex);
  const totals = day ? dayTotals(BUILT_IN_FOODS, day) : null;
  const stale = plan.targetCalories !== targets.targetCalories || plan.proteinG !== targets.proteinG;

  return (
    <View style={{ gap: 16 }}>
      <Row style={{ justifyContent: "space-between" }}>
        <Row gap={8} style={{ flex: 1, flexWrap: "wrap" }}>
          <Txt v="meta">{`${DIET_LABEL[plan.diet]} · ${plan.targetCalories} kcal · ${plan.proteinG} g protein`}</Txt>
          {plan.source === "ai" && <Badge tone="ai">AI picks</Badge>}
        </Row>
        <Button variant="ghost" small icon={RefreshCw} label="New plan" onPress={() => setEditing(true)} />
      </Row>

      {stale && (
        <Card style={{ gap: 8 }}>
          <Txt v="bodySm">Your targets changed since this plan was made.</Txt>
          <Button variant="secondary" small label="Make a new one" onPress={() => setEditing(true)} />
        </Card>
      )}

      <Segmented label="Day" options={WEEKDAYS.map((d, i) => ({ key: String(i), label: d.slice(0, 2) }))} value={String(dayIndex)} onChange={(k) => setDayIndex(Number(k))} />

      {totals && (
        <Txt v="bodySm" style={{ paddingHorizontal: 4, fontVariant: ["tabular-nums"] }}>
          {`${totals.kcal} kcal · P ${Math.round(totals.p)} g · C ${Math.round(totals.c)} g · F ${Math.round(totals.f)} g`}
        </Txt>
      )}

      {day?.meals.map((meal) => {
        const mt = mealTotals(BUILT_IN_FOODS, meal);
        return (
          <Card key={meal.slot} style={{ gap: 10 }}>
            <Row style={{ justifyContent: "space-between" }}>
              <Txt v="h3">{MEAL_LABEL[meal.slot]}</Txt>
              <Txt v="meta">{`${mt.kcal} kcal`}</Txt>
            </Row>
            {meal.items.map((it) => {
              const f = FOOD_BY_ID.get(it.foodId);
              if (!f) return null;
              return (
                <Row key={it.foodId} style={{ justifyContent: "space-between" }} gap={12}>
                  <Txt v="bodySm" color={p.ink} lines={1} style={{ flex: 1 }}>
                    {f.name}
                  </Txt>
                  <Txt v="meta" style={{ fontVariant: ["tabular-nums"] }}>
                    {portionHint(f, it.grams) ?? `${it.grams} g`}
                  </Txt>
                </Row>
              );
            })}
            <Row gap={8} style={{ borderTopWidth: 1, borderTopColor: p.border, paddingTop: 8 }}>
              <Button variant="ghost" small icon={RefreshCw} label="Swap" onPress={() => swapPlanMeal(plan, dayIndex, meal.slot)} style={{ flex: 1 }} />
              {dayDate <= today && (
                <Button variant="ghost" small icon={Check} label="I ate this" onPress={() => logPlanMeal(plan, dayIndex, meal.slot, dayDate)} style={{ flex: 1 }} />
              )}
            </Row>
          </Card>
        );
      })}

      <Pressable
        onPress={() => setShowList((v) => !v)}
        accessibilityRole="button"
        accessibilityState={{ expanded: showList }}
        style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 16, borderRadius: 16, borderWidth: 1, borderColor: p.border, backgroundColor: p.card }}
      >
        <ShoppingBasket color={p.accent} size={20} />
        <Txt v="h3" style={{ flex: 1 }}>
          Shopping list for the week
        </Txt>
        <Txt v="meta">{showList ? "Hide" : "Show"}</Txt>
      </Pressable>
      {showList && (
        <View style={{ gap: 12 }}>
          <Txt v="meta">Weights are as eaten: cooked for rice, pasta and meat, so buy a little less of dry grains and a little more of raw meat.</Txt>
          {list.map((g) => (
            <View key={g.cat} style={{ gap: 6 }}>
              <Txt v="eyebrow">{CATEGORY_LABEL[g.cat]}</Txt>
              <ListCard>
                {g.rows.map((r, i) => (
                  <Row
                    key={r.food.id}
                    gap={12}
                    style={{ justifyContent: "space-between", paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: i === g.rows.length - 1 ? 0 : 1, borderBottomColor: p.border }}
                  >
                    <Txt v="bodySm" color={p.ink} lines={1} style={{ flex: 1 }}>
                      {r.food.name}
                    </Txt>
                    <Txt v="meta" style={{ fontVariant: ["tabular-nums"] }}>
                      {r.grams >= 1000 ? `${(r.grams / 1000).toFixed(1)} kg` : `${r.grams} g`}
                    </Txt>
                  </Row>
                ))}
              </ListCard>
            </View>
          ))}
        </View>
      )}

      <Txt v="meta">General guidance only, not medical or dietetic advice. Nutrition values are from USDA FoodData Central; portions are estimates.</Txt>
    </View>
  );
}
