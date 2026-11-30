// Daily calorie and macro targets, or why there are none (src/components/CoachNutritionCard.tsx on the web).

import { useState } from "react";
import { View } from "react-native";
import { NUTRITION_LIMITS, type NutritionPlan } from "@/domain/nutrition";
import { ADJUSTMENT_NOTE, APPROACH_LABEL, DISCLAIMER, GATE_TEXT } from "@/lib/nutritionCopy";
import { useStore } from "@/lib/store";
import { Badge, Button, Card, Chip, Field, Row, Txt } from "~/ui/kit";
import { radius, usePalette } from "~/ui/theme";

const num = (v: string) => Number(v.replace(",", "."));

function useFlags() {
  const updateProfile = useStore((s) => s.updateProfile);
  const nutrition = useStore((s) => s.profile.nutrition);
  return {
    turnOn: () => updateProfile({ nutrition: { ...nutrition, optOut: false } }),
    // Opting out removes the body stats collected for this feature; weight belongs to the bodyweight log.
    optOut: () => updateProfile({ nutrition: { optOut: true }, sex: null, ageYears: null, heightCm: null }),
  };
}

function StatsForm({ invalid, onDone }: { invalid: string[]; onDone: () => void }) {
  const p = usePalette();
  const profile = useStore((s) => s.profile);
  const updateProfile = useStore((s) => s.updateProfile);
  const { optOut } = useFlags();
  const [sex, setSex] = useState<"male" | "female">(profile.sex ?? "male");
  const [age, setAge] = useState(profile.ageYears ? String(profile.ageYears) : "");
  const [height, setHeight] = useState(profile.heightCm ? String(profile.heightCm) : "");
  const [weight, setWeight] = useState(profile.weightKg ? String(Math.round(profile.weightKg * 10) / 10) : "");
  const [pregnancy, setPregnancy] = useState(!!profile.nutrition?.pregnancy);
  const [medical, setMedical] = useState(!!profile.nutrition?.medical);

  const fields = [
    { key: "ageYears", label: "Age", value: age, set: setAge, placeholder: "30", limits: { min: 1, max: NUTRITION_LIMITS.ageYears.max } },
    { key: "heightCm", label: "Height cm", value: height, set: setHeight, placeholder: "178", limits: NUTRITION_LIMITS.heightCm },
    { key: "weightKg", label: "Weight kg", value: weight, set: setWeight, placeholder: "80", limits: NUTRITION_LIMITS.weightKg },
  ] as const;
  const bad = (f: (typeof fields)[number]) => f.value !== "" && !(num(f.value) >= f.limits.min && num(f.value) <= f.limits.max);
  const canSave = fields.every((f) => f.value !== "" && !bad(f));

  return (
    <Card style={{ gap: 14 }}>
      <View style={{ gap: 4 }}>
        <Txt v="h2">Nutrition guidance</Txt>
        <Txt v="bodySm">Add a few details to estimate daily calorie and protein targets for your training. Optional, and you can turn it off any time.</Txt>
      </View>
      <Row>
        <Chip label="Male" on={sex === "male"} onPress={() => setSex("male")} />
        <Chip label="Female" on={sex === "female"} onPress={() => setSex("female")} />
      </Row>
      <Row gap={10}>
        {fields.map((f) => (
          <View key={f.key} style={{ flex: 1 }}>
            <Field
              label={f.label}
              keyboardType="decimal-pad"
              value={f.value}
              onChangeText={f.set}
              placeholder={f.placeholder}
              style={bad(f) || invalid.includes(f.key) ? { borderColor: p.error } : undefined}
            />
          </View>
        ))}
      </Row>
      {fields.some(bad) && (
        <Txt v="bodySm" color={p.error}>
          {`Check the numbers: height ${NUTRITION_LIMITS.heightCm.min}–${NUTRITION_LIMITS.heightCm.max} cm, weight ${NUTRITION_LIMITS.weightKg.min}–${NUTRITION_LIMITS.weightKg.max} kg.`}
        </Txt>
      )}
      <Txt v="eyebrow">Does any of this apply?</Txt>
      <Chip label="I’m pregnant or breastfeeding" on={pregnancy} onPress={() => setPregnancy((v) => !v)} />
      <Chip label="A medical condition affects my diet, or a history of disordered eating" on={medical} onPress={() => setMedical((v) => !v)} />
      <Button
        label="Calculate my targets"
        disabled={!canSave}
        onPress={() => {
          updateProfile({
            sex,
            ageYears: Math.round(num(age)),
            heightCm: num(height),
            weightKg: num(weight),
            nutrition: { ...profile.nutrition, optOut: false, pregnancy, medical },
          });
          onDone();
        }}
      />
      <Button variant="ghost" small label="Turn off nutrition guidance" onPress={optOut} />
    </Card>
  );
}

export function Targets({ plan }: { plan: NutritionPlan }) {
  const p = usePalette();
  const { turnOn, optOut } = useFlags();
  const [editing, setEditing] = useState(false);

  if (plan.status === "off") {
    return (
      <Card style={{ gap: 10 }}>
        <Txt v="h3">Nutrition guidance is off</Txt>
        <Txt v="bodySm">No calorie targets or meal plans are shown, and no body details are kept for it.</Txt>
        <Button variant="secondary" label="Turn it back on" onPress={turnOn} />
      </Card>
    );
  }

  if (editing || plan.status === "needs_stats") {
    return <StatsForm invalid={plan.status === "needs_stats" ? plan.invalid : []} onDone={() => setEditing(false)} />;
  }

  if (plan.status === "gated") {
    const text = GATE_TEXT[plan.reason];
    return (
      <Card style={{ gap: 10 }}>
        <Txt v="h3">{text.title}</Txt>
        <Txt v="bodySm">{text.body}</Txt>
        <Txt v="bodySm">Everything else in Trainova works as usual.</Txt>
        <Button variant="secondary" label="Update my details" onPress={() => setEditing(true)} />
        <Button variant="ghost" small label="Turn off nutrition guidance" onPress={optOut} />
      </Card>
    );
  }

  const t = plan.targets;
  const tiles = [
    { v: `${t.targetCalories}`, l: "kcal" },
    { v: `${t.proteinG}g`, l: "protein" },
    { v: `${t.fatG}g`, l: "fat" },
    { v: `${t.carbG}g`, l: "carbs" },
  ];
  return (
    <Card style={{ gap: 14 }}>
      <Row style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
        <View>
          <Txt v="h2">Daily targets</Txt>
          <Txt v="eyebrow">Estimate</Txt>
        </View>
        <Badge>{APPROACH_LABEL[t.approach]}</Badge>
      </Row>
      <Row gap={8}>
        {tiles.map((x) => (
          <View key={x.l} style={{ flex: 1, alignItems: "center", paddingVertical: 12, borderRadius: radius.control, backgroundColor: p.well }}>
            <Txt v="h2" style={{ fontVariant: ["tabular-nums"] }}>
              {x.v}
            </Txt>
            <Txt v="meta">{x.l}</Txt>
          </View>
        ))}
      </Row>
      {t.adjustments.map((a) => (
        <Txt key={a} v="bodySm">
          {ADJUSTMENT_NOTE[a]}
        </Txt>
      ))}
      <Row gap={8}>
        <Button variant="secondary" small label="Edit my details" onPress={() => setEditing(true)} style={{ flex: 1 }} />
        <Button variant="ghost" small label="Turn off" onPress={optOut} style={{ flex: 1 }} />
      </Row>
      <Txt v="meta">{DISCLAIMER}</Txt>
    </Card>
  );
}
