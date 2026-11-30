// Wording for nutrition targets, shared by the web and the native app.

import type { NutritionAdjustment, NutritionGate, NutritionTargets } from "@/domain/nutrition";

export const APPROACH_LABEL: Record<NutritionTargets["approach"], string> = {
  deficit: "Moderate deficit",
  surplus: "Moderate surplus",
  maintenance: "Maintenance",
};

export const ADJUSTMENT_NOTE: Record<NutritionAdjustment, string> = {
  calorie_floor: "Calories are held at a safe minimum rather than cut further.",
  fat_reduced_for_carbs: "Fat is trimmed (still above its minimum) to keep enough carbs.",
  calories_raised_for_carbs: "Calories are raised a little to keep carbs and fat above their minimums.",
  protein_capped: "Protein is capped at a sensible maximum.",
};

export const GATE_TEXT: Record<NutritionGate, { title: string; body: string }> = {
  minor: {
    title: "Not available under 18",
    body: "Trainova doesn't calculate calorie or macro targets for anyone under 18. Growing bodies need more than a general formula can give; a doctor or registered dietitian can help you plan meals around training.",
  },
  pregnancy: {
    title: "Paused during pregnancy and breastfeeding",
    body: "Energy and nutrient needs change in ways a general calculator can't cover. Your midwife, doctor or a registered dietitian is the right person to set targets with you.",
  },
  medical: {
    title: "Targets aren't shown",
    body: "Because you told us about a condition that affects your diet, or a history of disordered eating, we don't show calorie targets. A doctor or registered dietitian can set them safely with you.",
  },
};

export const DISCLAIMER =
  "General guidance only, not medical or dietetic advice. These are moderate estimates based on your training; talk to a professional for a personal plan, especially with a medical condition.";
