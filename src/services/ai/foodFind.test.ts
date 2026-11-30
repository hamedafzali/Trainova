import { describe, expect, it } from "vitest";
import { parseFoodTerms } from "./foodFind";

describe("parseFoodTerms", () => {
  it("keeps short English terms", () => {
    expect(parseFoodTerms('{"terms":["Plums, raw","plums dried"]}')).toEqual(["plums raw", "plums dried"]);
  });
  it("drops terms with numbers or odd characters, and caps at three", () => {
    expect(parseFoodTerms('{"terms":["bread 300 kcal","bread rye","<b>x</b>","a b","c d","e f"]}')).toEqual(["bread rye", "a b", "c d"]);
  });
  it("returns [] for no terms and null for unusable replies", () => {
    expect(parseFoodTerms('{"terms":[]}')).toEqual([]);
    expect(parseFoodTerms("sure! bread")).toBeNull();
    expect(parseFoodTerms('{"foods":["bread"]}')).toBeNull();
  });
});
