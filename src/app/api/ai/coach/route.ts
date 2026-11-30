// AI Coach mentor endpoint. Three actions:
//   - "intro":  a short, number-free motivational line above the (already
//               client-computed) insight cards.
//   - "meals":  meal ideas fit to macro targets the server recomputes from
//               the body stats sent, through the same floors and gates as
//               the app (src/domain/nutrition.ts). Opted-out or gated users
//               (minors, pregnancy, medical) never reach the model.
//   - "meal_plan": a week of food choices (built-in food ids only) behind
//               the same gates; the client sizes every portion itself.
//   - "food_find": English USDA search terms for a food typed in any
//               language; the server searches the built-in and USDA lists
//               with them, so the foods and their values come from USDA.
//               A mixed dish also comes back as USDA ingredients with the
//               model's rough share of each, for the user to check.
// The route returns text or food ids only, never a training or nutrition
// figure it made up; meal_plan echoes the server-computed targets.

import { NextRequest, NextResponse } from "next/server";
import { getCoachIntro, getMealIdeas, mealIdeasInputFor, staticMealIdeas, CoachError } from "@/services/ai/coach";
import type { CoachIntroInput } from "@/services/ai/prompts/coach";
import type { NutritionSettings } from "@/domain/nutrition";
import { getPool } from "@/server/db";
import { authorizeAiRequest, isAuthorizedAiRequest } from "@/server/aiGuard";
import { aiConfigured, aiDisabledResponse } from "@/server/aiConfig";
import { meteredAi } from "@/server/aiRuns";
import { cached } from "@/lib/cache/cacheMiddleware";
import { getMealPlanChoices } from "@/services/ai/mealPlan";
import { FoodFindUnavailable, getFoodMatch } from "@/services/ai/foodFind";
import { resolveDishParts, searchTerms } from "@/server/usdaFoods";
import { DIETS, type Diet } from "@/domain/food";
import { CACHE_KEYS, CACHE_TTL } from "@/lib/cache/cacheKeys";

/** The nutrition settings in the user's synced profile, if any. */
async function syncedNutrition(userId: string): Promise<NutritionSettings | null> {
  const pool = getPool();
  if (!pool) return null;
  try {
    const row = (await pool.query("select data->'profile'->'nutrition' as n from user_state where user_id = $1", [userId])).rows[0];
    return row?.n && typeof row.n === "object" ? (row.n as NutritionSettings) : null;
  } catch {
    return null;
  }
}

export async function POST(request: NextRequest) {
  if (!aiConfigured()) return aiDisabledResponse();

  const body = await request.json().catch(() => null);

  try {
    const authorization = await authorizeAiRequest(request);
    if (!isAuthorizedAiRequest(authorization)) return authorization.response;

    const { action, data, contextHash } = (body ?? {}) as {
      action: string;
      data: unknown;
      contextHash: string;
    };
    if (!contextHash) {
      return NextResponse.json({ error: "Missing contextHash", code: "INVALID_INPUT" }, { status: 400 });
    }

    switch (action) {
      case "intro": {
        const intro = await cached(
          CACHE_KEYS.AI_COACH_INTRO(authorization.user.userId, contextHash),
          () => meteredAi({ userId: authorization.user.userId, task: "coach.intro" }, () => getCoachIntro(data as CoachIntroInput)),
          { ttl: CACHE_TTL.AI_COACH }
        );
        return NextResponse.json({ intro });
      }
      case "meals": {
        const built = mealIdeasInputFor(data, await syncedNutrition(authorization.user.userId));
        if (!built.ok) return NextResponse.json({ mealIdeas: null, nutrition: built.status });
        const input = built.input;
        const result = await cached(
          CACHE_KEYS.AI_COACH_MEALS(authorization.user.userId, contextHash),
          () => meteredAi({ userId: authorization.user.userId, task: "coach.meals" }, () => getMealIdeas(input)),
          { ttl: CACHE_TTL.AI_COACH }
        );
        return NextResponse.json(result);
      }
      case "meal_plan": {
        // Same gates as meal ideas: no targets, no plan.
        const built = mealIdeasInputFor(data, await syncedNutrition(authorization.user.userId));
        if (!built.ok) return NextResponse.json({ choices: null, nutrition: built.status });
        const d = (data ?? {}) as { diet?: unknown; note?: unknown };
        const diet: Diet = DIETS.find((x) => x === d.diet) ?? "any";
        const note = typeof d.note === "string" ? d.note.slice(0, 200) : "";
        const choices = await cached(
          CACHE_KEYS.AI_COACH_MEAL_PLAN(authorization.user.userId, contextHash),
          () => meteredAi({ userId: authorization.user.userId, task: "coach.meal_plan" }, () => getMealPlanChoices(diet, note)),
          { ttl: CACHE_TTL.AI_COACH }
        );
        return NextResponse.json({ choices, targets: { targetCalories: built.input.targetCalories, proteinG: built.input.proteinG } });
      }
      case "food_find": {
        const raw = (data as { query?: unknown } | null)?.query;
        const query = typeof raw === "string" ? raw.toLowerCase().replace(/\s+/g, " ").trim().slice(0, 80) : "";
        if (query.length < 2) return NextResponse.json({ error: "Enter at least 2 characters", code: "INVALID_INPUT" }, { status: 400 });
        try {
          const match = await cached(
            CACHE_KEYS.AI_FOOD_FIND(query),
            () => meteredAi({ userId: authorization.user.userId, task: "food.find" }, () => getFoodMatch(query)),
            { ttl: CACHE_TTL.AI_COACH }
          );
          if (!match) return NextResponse.json({ foods: null, dish: null, error: "The AI's answer couldn't be used. Try other words, or a quick add." });
          const dishParts = match.dish ? await resolveDishParts(match.dish.parts) : null;
          return NextResponse.json({
            foods: match.terms.length ? await searchTerms(match.terms) : [],
            dish: dishParts && match.dish ? { name: match.dish.name, parts: dishParts } : null,
          });
        } catch (error) {
          console.error("Food find error:", error instanceof Error ? error.message : error);
          const msg = error instanceof FoodFindUnavailable ? "The AI service didn't answer. Try again later, or use a quick add." : "The food search failed on the server. Try again, or use a quick add.";
          return NextResponse.json({ foods: null, dish: null, error: msg });
        }
      }
      default:
        return NextResponse.json(
          { error: "Invalid action", validActions: ["intro", "meals", "meal_plan", "food_find"] },
          { status: 400 }
        );
    }
  } catch (error) {
    console.error("Coach API error:", error);
    if (error instanceof CoachError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.code === "AI_UNAVAILABLE" ? 503 : 400 }
      );
    }
    // Meal ideas has a safe static fallback — never fail the request outright.
    if ((body as any)?.action === "meals" && mealIdeasInputFor((body as any)?.data, null).ok) {
      return NextResponse.json(staticMealIdeas((body as any)?.data?.goal ?? null));
    }
    return NextResponse.json({ intro: null });
  }
}
