// One day's food log against the daily targets (src/components/nutrition/FoodLogView.tsx on the web).

import { useMemo, useState } from "react";
import { Pressable, View } from "react-native";
import { ChevronLeft, ChevronRight, Plus, Trash2, Utensils } from "lucide-react-native";
import { MEAL_LABEL, MEAL_SLOTS, dayLog, type MealSlot } from "@/domain/food";
import type { NutritionTargets } from "@/domain/nutrition";
import { localDayKey } from "@/domain/streak";
import { dayLabel, shiftDay } from "@/components/nutrition/dates";
import { useStore } from "@/lib/store";
import { Button, Card, ListCard, ListRow, Row, SectionHeader, Txt } from "~/ui/kit";
import { alpha, radius, usePalette } from "~/ui/theme";
import { FoodSheet } from "./FoodSheet";

function Bar({ label, value, target, unit }: { label: string; value: number; target: number; unit: string }) {
  const p = usePalette();
  const pct = target > 0 ? Math.min(1, value / target) : 0;
  return (
    <View style={{ gap: 4 }}>
      <Row style={{ justifyContent: "space-between" }}>
        <Txt v="meta">{label}</Txt>
        <Txt v="meta" style={{ fontVariant: ["tabular-nums"] }}>{`${Math.round(value)} / ${target} ${unit}`}</Txt>
      </Row>
      <View style={{ height: 6, borderRadius: 3, backgroundColor: p.well, overflow: "hidden" }}>
        <View style={{ width: `${pct * 100}%`, height: 6, borderRadius: 3, backgroundColor: p.accentFill }} />
      </View>
    </View>
  );
}

export function FoodLog({ targets, onSetTargets }: { targets: NutritionTargets | null; onSetTargets: () => void }) {
  const p = usePalette();
  const today = localDayKey(new Date());
  const [date, setDate] = useState(today);
  const [picker, setPicker] = useState<MealSlot | null>(null);
  const log = useStore((s) => s.foodLog);
  const removeFoodLog = useStore((s) => s.removeFoodLog);
  const day = useMemo(() => dayLog(log, date), [log, date]);
  const totals = day.total;

  const open = (slot: MealSlot) => setPicker(slot);

  return (
    <View style={{ gap: 20 }}>
      <Row style={{ justifyContent: "space-between" }}>
        <Pressable onPress={() => setDate(shiftDay(date, -1))} accessibilityRole="button" accessibilityLabel="Previous day" hitSlop={10} style={{ padding: 8 }}>
          <ChevronLeft color={p.inkSoft} size={22} />
        </Pressable>
        <Txt v="h3">{dayLabel(date, today)}</Txt>
        <Pressable
          onPress={() => setDate(shiftDay(date, 1))}
          disabled={date >= today}
          accessibilityRole="button"
          accessibilityLabel="Next day"
          hitSlop={10}
          style={{ padding: 8, opacity: date >= today ? 0.3 : 1 }}
        >
          <ChevronRight color={p.inkSoft} size={22} />
        </Pressable>
      </Row>

      <Card style={{ gap: 12 }}>
        <Row style={{ justifyContent: "space-between", alignItems: "flex-end" }}>
          <View>
            <Txt v="eyebrow">Eaten</Txt>
            <Txt v="display">{`${totals.kcal} kcal`}</Txt>
          </View>
          {targets && (
            <Txt v="bodySm" color={totals.kcal > targets.targetCalories ? p.warning : p.inkSoft}>
              {totals.kcal > targets.targetCalories
                ? `${totals.kcal - targets.targetCalories} over`
                : `${targets.targetCalories - totals.kcal} left of ${targets.targetCalories}`}
            </Txt>
          )}
        </Row>
        {targets ? (
          <>
            <Bar label="Calories" value={totals.kcal} target={targets.targetCalories} unit="kcal" />
            <Bar label="Protein" value={totals.p} target={targets.proteinG} unit="g" />
            <Bar label="Carbs" value={totals.c} target={targets.carbG} unit="g" />
            <Bar label="Fat" value={totals.f} target={targets.fatG} unit="g" />
          </>
        ) : (
          <Button variant="secondary" small label="Set daily targets" onPress={onSetTargets} />
        )}
      </Card>

      {MEAL_SLOTS.map((slot) => {
        const entries = day.byMeal[slot];
        const kcal = entries.reduce((n, e) => n + e.kcal, 0);
        return (
          <View key={slot}>
            <SectionHeader title={kcal > 0 ? `${MEAL_LABEL[slot]} · ${kcal} kcal` : MEAL_LABEL[slot]} action={{ label: "Add", onPress: () => open(slot) }} />
            {entries.length > 0 ? (
              <ListCard>
                {entries.map((e, i) => (
                  <ListRow
                    key={e.id}
                    icon={Utensils}
                    title={e.name}
                    meta={[e.grams ? `${e.grams} g` : null, `${e.kcal} kcal`, `P ${Math.round(e.p)} g`].filter(Boolean).join(" · ")}
                    last={i === entries.length - 1}
                    trailing={
                      <Pressable
                        onPress={() => removeFoodLog(e.id)}
                        accessibilityRole="button"
                        accessibilityLabel={`Remove ${e.name}`}
                        hitSlop={8}
                        style={{ padding: 8, borderRadius: radius.control }}
                      >
                        <Trash2 color={p.muted} size={18} />
                      </Pressable>
                    }
                  />
                ))}
              </ListCard>
            ) : (
              <Pressable
                onPress={() => open(slot)}
                accessibilityRole="button"
                accessibilityLabel={`Add to ${MEAL_LABEL[slot].toLowerCase()}`}
                style={{ flexDirection: "row", alignItems: "center", gap: 8, padding: 14, borderRadius: radius.card, borderWidth: 1, borderStyle: "dashed", borderColor: alpha(p.inkSoft, 0.3) }}
              >
                <Plus color={p.muted} size={18} />
                <Txt v="bodySm" color={p.muted}>
                  Nothing logged
                </Txt>
              </Pressable>
            )}
          </View>
        );
      })}

      {picker && <FoodSheet open date={date} meal={picker} onClose={() => setPicker(null)} />}
    </View>
  );
}
