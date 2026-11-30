// Packaged-food lookup: GET /api/food?q=<text> or GET /api/food?barcode=<digits>.
// Proxies Open Food Facts (see src/server/openFoodFacts.ts); rate limited per
// client and cached, since product data barely changes.

import { NextRequest, NextResponse } from "next/server";
import { BARCODE_RE, productByBarcode, searchProducts } from "@/server/openFoodFacts";
import { checkRateLimit, clientIp } from "@/server/rateLimit";
import { cached } from "@/lib/cache/cacheMiddleware";

const DAY = 24 * 3600;

export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams.get("q")?.trim() ?? "";
  const barcode = request.nextUrl.searchParams.get("barcode")?.trim() ?? "";
  if (!barcode && q.length < 2) return NextResponse.json({ error: "Enter at least 2 characters", code: "INVALID_INPUT" }, { status: 400 });
  if (barcode && !BARCODE_RE.test(barcode)) return NextResponse.json({ error: "Not a barcode", code: "INVALID_INPUT" }, { status: 400 });

  if (await checkRateLimit(`food:${clientIp(request)}`, { windowMs: 60_000, max: 30 })) {
    return NextResponse.json({ error: "Too many lookups. Try again in a minute.", code: "RATE_LIMITED" }, { status: 429 });
  }

  try {
    if (barcode) {
      const food = await cached(`food:barcode:${barcode}`, () => productByBarcode(barcode), { ttl: 7 * DAY });
      return NextResponse.json({ food });
    }
    const key = q.toLowerCase().replace(/\s+/g, " ").slice(0, 80);
    const foods = await cached(`food:search:${key}`, () => searchProducts(key), { ttl: DAY });
    return NextResponse.json({ foods });
  } catch (error) {
    console.error("Food lookup failed:", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Packaged food search is unavailable right now.", code: "UPSTREAM" }, { status: 502 });
  }
}
