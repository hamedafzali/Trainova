import { describe, expect, it } from "vitest";
import { parseFoodMatch } from "./foodFind";

describe("parseFoodMatch", () => {
  it("keeps short English terms", () => {
    expect(parseFoodMatch('{"terms":["Plums, raw","plums dried"],"dish":null}')).toEqual({ terms: ["plums raw", "plums dried"], dish: null });
  });
  it("drops terms with numbers or odd characters, and caps at three", () => {
    expect(parseFoodMatch('{"terms":["bread 300 kcal","bread rye","<b>x</b>","a b","c d","e f"]}')?.terms).toEqual(["bread rye", "a b", "c d"]);
  });
  it("returns no terms for a non-food and null for unusable replies", () => {
    expect(parseFoodMatch('{"terms":[],"dish":null}')).toEqual({ terms: [], dish: null });
    expect(parseFoodMatch("sure! bread")).toBeNull();
    expect(parseFoodMatch('{"foods":["bread"]}')).toBeNull();
  });
  it("keeps a dish with valid parts and drops bad ones", () => {
    const m = parseFoodMatch(
      JSON.stringify({
        terms: ["rice white cooked"],
        dish: { name: "Carrot rice", parts: [{ term: "rice white cooked", pct: 65.4 }, { term: "carrots cooked", pct: 20 }, { term: "oil 5g", pct: 5 }, { term: "sugar", pct: 0 }] },
      }),
    );
    expect(m?.dish).toEqual({ name: "Carrot rice", parts: [{ term: "rice white cooked", pct: 65 }, { term: "carrots cooked", pct: 20 }] });
  });
  it("drops a dish with numbers in its name or fewer than two parts", () => {
    expect(parseFoodMatch('{"terms":["x y"],"dish":{"name":"Salad 400 kcal","parts":[{"term":"lettuce","pct":50},{"term":"oil","pct":50}]}}')?.dish).toBeNull();
    expect(parseFoodMatch('{"terms":["x y"],"dish":{"name":"Salad","parts":[{"term":"lettuce","pct":100}]}}')?.dish).toBeNull();
  });
});
