"use client";

import { Suspense } from "react";
import { useHydrated, useStore } from "@/lib/store";
import { useNutritionPlan } from "@/lib/useCoachData";
import { useTabParam } from "@/lib/useTabParam";
import { PageHeader } from "@/components/kit";
import { Tabs } from "@/components/ui/Tabs";
import { CoachNutritionCard } from "@/components/CoachNutritionCard";
import { FoodLogView } from "@/components/nutrition/FoodLogView";
import { MealPlanView } from "@/components/nutrition/MealPlanView";

const TABS = ["log", "plan", "targets"] as const;
type Tab = (typeof TABS)[number];

function NutritionScreen() {
  const [tab, setTab] = useTabParam(TABS, "log");
  const profile = useStore((s) => s.profile);
  const { plan, body, sessionsPerWeek } = useNutritionPlan();
  const targets = plan.status === "ok" ? plan.targets : null;
  const toTargets = () => setTab("targets");

  return (
    <main className="mx-auto max-w-xl space-y-5 pb-24 md:pb-0">
      <PageHeader title="Nutrition" subtitle="What you eat, against targets set from your training." />
      <Tabs<Tab>
        label="Nutrition"
        idPrefix="nutrition"
        value={tab}
        onChange={setTab}
        tabs={[
          { key: "log", label: "Food log" },
          { key: "plan", label: "Meal plan" },
          { key: "targets", label: "Targets" },
        ]}
      />
      <div role="tabpanel" id={`nutrition-panel-${tab}`} aria-labelledby={`nutrition-tab-${tab}`}>
        {tab === "log" && <FoodLogView targets={targets} onSetTargets={toTargets} />}
        {tab === "plan" && (
          <MealPlanView
            targets={targets}
            onSetTargets={toTargets}
            coachBody={{ goal: profile.goal, ...body, sessionsPerWeek, nutrition: profile.nutrition ?? {} }}
          />
        )}
        {tab === "targets" && <CoachNutritionCard plan={plan} mealIdeas={null} mealsLoading={false} />}
      </div>
    </main>
  );
}

export default function NutritionPage() {
  const hydrated = useHydrated();
  if (!hydrated) return <main className="min-h-screen" />;
  return (
    <Suspense fallback={<main className="min-h-screen" />}>
      <NutritionScreen />
    </Suspense>
  );
}
