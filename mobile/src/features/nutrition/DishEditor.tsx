// A mixed dish found by the AI (src/components/nutrition/DishEditor.tsx on the web): its USDA ingredients with the AI's
// rough share of each, for the user to check before logging it as one food.

import { useState } from "react";
import { Pressable, View } from "react-native";
import { Minus, Plus } from "lucide-react-native";
import { dishFood, type DishPart, type FoodItem } from "@/domain/food";
import { Button, ListCard, Row, Txt } from "~/ui/kit";
import { radius, usePalette } from "~/ui/theme";

const STEP = 5;

export function DishEditor({ name, parts, onNext }: { name: string; parts: DishPart[]; onNext: (food: FoodItem) => void }) {
  const p = usePalette();
  const [pcts, setPcts] = useState(parts.map((x) => x.pct));
  const current = parts.map((x, i) => ({ food: x.food, pct: pcts[i] }));
  const food = dishFood(name, current);
  const total = pcts.reduce((n, v) => n + v, 0);
  const set = (i: number, v: number) => setPcts((xs) => xs.map((x, j) => (j === i ? Math.max(0, Math.min(100, v)) : x)));

  const stepper = (label: string, icon: typeof Plus, onPress: () => void, disabled: boolean) => {
    const Icon = icon;
    return (
      <Pressable
        onPress={onPress}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={label}
        hitSlop={4}
        style={{ width: 40, height: 40, alignItems: "center", justifyContent: "center", borderRadius: radius.control, backgroundColor: p.well, opacity: disabled ? 0.3 : 1 }}
      >
        <Icon color={p.ink} size={16} />
      </Pressable>
    );
  };

  return (
    <>
      <Txt v="bodySm">
        The AI split this dish into ingredients from the USDA list. The shares are its rough guess, so change them to match your plate. Oil and
        butter make the biggest difference.
      </Txt>
      <ListCard>
        {current.map((x, i) => (
          <Row
            key={x.food.id}
            gap={10}
            style={{ paddingHorizontal: 14, paddingVertical: 10, borderBottomWidth: i === current.length - 1 ? 0 : 1, borderBottomColor: p.border }}
          >
            <View style={{ flex: 1 }}>
              <Txt v="bodySm" color={x.pct > 0 ? p.ink : p.muted} lines={2} style={x.pct > 0 ? undefined : { textDecorationLine: "line-through" }}>
                {x.food.name}
              </Txt>
              <Txt v="meta">{`${x.food.kcal} kcal per 100 g`}</Txt>
            </View>
            {stepper(`Less ${x.food.name}`, Minus, () => set(i, x.pct - STEP), x.pct <= 0)}
            <Txt v="h3" style={{ width: 44, textAlign: "center", fontVariant: ["tabular-nums"] }}>
              {`${total > 0 ? Math.round((x.pct / total) * 100) : 0}%`}
            </Txt>
            {stepper(`More ${x.food.name}`, Plus, () => set(i, x.pct + STEP), x.pct >= 100)}
          </Row>
        ))}
      </ListCard>
      <Txt v="bodySm">
        {food ? `${food.kcal} kcal · ${food.p} g protein · ${food.c} g carbs · ${food.f} g fat per 100 g` : "Give at least one ingredient a share."}
      </Txt>
      <Button label="Choose the amount" disabled={!food} onPress={() => food && onNext(food)} />
    </>
  );
}
