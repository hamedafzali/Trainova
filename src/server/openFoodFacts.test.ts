import { describe, expect, it } from "vitest";
import { productToFood } from "./openFoodFacts";

const base = {
  code: "3017620422003",
  product_name: "Hazelnut spread",
  brands: "Brand A, Brand B",
  serving_size: "15 g",
  serving_quantity: 15,
  nutriments: { "energy-kcal_100g": 539, proteins_100g: 6.3, carbohydrates_100g: 57.5, fat_100g: 30.9, fiber_100g: 0 },
};

describe("productToFood", () => {
  it("maps per-100 g values, the first brand and a serving portion", () => {
    const f = productToFood(base)!;
    expect(f).toMatchObject({ id: "off:3017620422003", barcode: "3017620422003", name: "Hazelnut spread", brand: "Brand A", kcal: 539, p: 6.3, c: 57.5, f: 30.9 });
    expect(f.portions).toEqual([
      ["1 serving (15 g)", 15],
      ["100 g", 100],
    ]);
  });

  it("falls back to kJ when kcal is missing", () => {
    const f = productToFood({ ...base, nutriments: { energy_100g: 418.4, proteins_100g: 1 } })!;
    expect(f.kcal).toBe(100);
    expect(f.portions.at(-1)).toEqual(["100 g", 100]);
  });

  it("rejects products without a name, a barcode or plausible energy", () => {
    expect(productToFood({ ...base, product_name: "" })).toBeNull();
    expect(productToFood({ ...base, code: "abc" })).toBeNull();
    expect(productToFood({ ...base, nutriments: {} })).toBeNull();
    expect(productToFood({ ...base, nutriments: { "energy-kcal_100g": 2000 } })).toBeNull();
    expect(productToFood({ ...base, nutriments: { "energy-kcal_100g": 100, fat_100g: 150 } })).toBeNull();
    expect(productToFood(null)).toBeNull();
  });
});
