// Packaged-food lookup through Open Food Facts (open data, ODbL).
//
// The browser never talks to Open Food Facts directly: the page CSP only
// allows our own origin, and proxying keeps the user's IP and session away
// from a third party. Only the search text or the barcode leaves the server.

import type { FoodItem } from "@/domain/food";

const BASE = "https://world.openfoodfacts.org";
const FIELDS = "code,product_name,product_name_en,brands,nutriments,serving_size,serving_quantity";
const USER_AGENT = "Trainova/1.0 (food lookup)";
const TIMEOUT_MS = 6000;

export const BARCODE_RE = /^\d{8,14}$/;

const num = (v: unknown): number | null => {
  const n = typeof v === "string" ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) && n >= 0 ? n : null;
};
const r1 = (n: number) => Math.round(n * 10) / 10;

/** An Open Food Facts product as a FoodItem, or null without usable per-100 g data. */
export function productToFood(p: unknown): FoodItem | null {
  if (!p || typeof p !== "object") return null;
  const o = p as Record<string, unknown>;
  const code = typeof o.code === "string" ? o.code : null;
  if (!code || !BARCODE_RE.test(code)) return null;
  const name = String(o.product_name_en || o.product_name || "").trim().slice(0, 100);
  if (!name) return null;
  const n = (o.nutriments && typeof o.nutriments === "object" ? o.nutriments : {}) as Record<string, unknown>;
  let kcal = num(n["energy-kcal_100g"]);
  if (kcal === null) {
    const kj = num(n["energy_100g"]) ?? num(n["energy-kj_100g"]);
    kcal = kj === null ? null : kj / 4.184;
  }
  if (kcal === null || kcal > 950) return null;
  const p100 = num(n["proteins_100g"]) ?? 0;
  const c100 = num(n["carbohydrates_100g"]) ?? 0;
  const f100 = num(n["fat_100g"]) ?? 0;
  if (p100 > 100 || c100 > 100 || f100 > 100) return null;
  const brand = typeof o.brands === "string" ? o.brands.split(",")[0].trim().slice(0, 60) : "";
  const portions: [string, number][] = [];
  const sq = num(o.serving_quantity);
  if (sq && sq > 0 && sq <= 2000) {
    const label = typeof o.serving_size === "string" && o.serving_size.trim() ? o.serving_size.trim().slice(0, 40) : `${sq} g`;
    portions.push([`1 serving (${label})`, sq]);
  }
  portions.push(["100 g", 100]);
  return {
    id: `off:${code}`,
    name,
    ...(brand ? { brand } : {}),
    barcode: code,
    cat: "meal",
    kcal: Math.round(kcal),
    p: r1(p100),
    c: r1(c100),
    f: r1(f100),
    fib: num(n["fiber_100g"]) ?? undefined,
    portions,
  };
}

async function get(url: string): Promise<unknown> {
  const res = await fetch(url, { headers: { "User-Agent": USER_AGENT, Accept: "application/json" }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Open Food Facts ${res.status}`);
  return res.json();
}

export async function searchProducts(query: string): Promise<FoodItem[]> {
  const q = encodeURIComponent(query.trim().slice(0, 80));
  const data = (await get(`${BASE}/cgi/search.pl?search_terms=${q}&search_simple=1&action=process&json=1&page_size=20&fields=${FIELDS}`)) as { products?: unknown[] } | null;
  return (data?.products ?? []).map(productToFood).filter((f): f is FoodItem => f !== null);
}

export async function productByBarcode(code: string): Promise<FoodItem | null> {
  if (!BARCODE_RE.test(code)) return null;
  const data = (await get(`${BASE}/api/v2/product/${code}.json?fields=${FIELDS}`)) as { status?: number; product?: unknown } | null;
  if (!data || data.status === 0 || !data.product) return null;
  return productToFood({ code, ...(data.product as object) });
}
