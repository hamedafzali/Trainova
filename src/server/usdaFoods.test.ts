import { describe, expect, it } from "vitest";
import { searchTerms, searchUsda, usdaFood } from "./usdaFoods";

describe("USDA food list", () => {
  it("finds foods the built-in list lacks, with USDA values", async () => {
    const hits = await searchUsda("plums dried");
    const prunes = hits.find((f) => f.fdc === 167751);
    expect(prunes?.id).toBe("usda:167751");
    expect(prunes?.cat).toBe("fruit");
    expect(prunes?.portions.length).toBeGreaterThan(0);
  });

  it("leaves out records the client already has as built-in foods", async () => {
    expect((await usdaFood("usda:169949"))?.name).toBe("Plums, raw"); // the built-in "plum"
    expect((await searchUsda("plums raw")).some((f) => f.fdc === 169949)).toBe(false);
  });

  it("searches terms across both lists and retries a term with fewer words", async () => {
    const foods = await searchTerms(["plums raw", "cheese gouda zzz"]);
    expect(foods[0].id).toBe("plum");
    expect(foods.some((f) => /gouda/i.test(f.name))).toBe(true);
    expect(new Set(foods.map((f) => f.id)).size).toBe(foods.length);
  });
});

describe("resolveDishParts", () => {
  it("maps each ingredient to its best match and drops unmatched ones", async () => {
    const { resolveDishParts } = await import("./usdaFoods");
    const parts = await resolveDishParts([
      { term: "rice white cooked", pct: 70 },
      { term: "carrots cooked", pct: 20 },
      { term: "zzzz qqqq", pct: 10 },
    ]);
    expect(parts?.length).toBe(2);
    expect(parts?.[0].pct).toBe(70);
    expect(parts?.every((p) => p.food.kcal > 0)).toBe(true);
  });
});
