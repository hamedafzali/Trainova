import { useState } from "react";
import { useLocalSearchParams } from "expo-router";
import { useStore } from "@/lib/store";
import { useNutritionPlan } from "@/lib/useCoachData";
import { PageHeader, Screen, Segmented } from "~/ui/kit";
import { FoodLog } from "~/features/nutrition/FoodLog";
import { MealPlan } from "~/features/nutrition/MealPlan";
import { Targets } from "~/features/nutrition/Targets";

const TABS = [
  { key: "log", label: "Food log" },
  { key: "plan", label: "Meal plan" },
  { key: "targets", label: "Targets" },
] as const;
type Tab = (typeof TABS)[number]["key"];

/** Nutrition (src/app/nutrition/page.tsx): food log, weekly meal plan and daily targets. */
export default function NutritionScreen() {
  const params = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<Tab>(TABS.some((t) => t.key === params.tab) ? (params.tab as Tab) : "log");
  const profile = useStore((s) => s.profile);
  const { plan, body, sessionsPerWeek } = useNutritionPlan();
  const targets = plan.status === "ok" ? plan.targets : null;
  const toTargets = () => setTab("targets");

  return (
    <Screen>
      <PageHeader back title="Nutrition" subtitle="What you eat, against targets set from your training." />
      <Segmented label="Nutrition" options={TABS} value={tab} onChange={setTab} />
      {tab === "log" && <FoodLog targets={targets} onSetTargets={toTargets} />}
      {tab === "plan" && (
        <MealPlan targets={targets} onSetTargets={toTargets} coachBody={{ goal: profile.goal, ...body, sessionsPerWeek, nutrition: profile.nutrition ?? {} }} />
      )}
      {tab === "targets" && <Targets plan={plan} />}
    </Screen>
  );
}
