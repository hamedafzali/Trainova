"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Barcode, Camera, Package, Search, Sparkles, X } from "lucide-react";
import { useAiStatus } from "@/lib/ai";
import { useStore } from "@/lib/store";
import { useDialogA11y } from "@/lib/useDialogA11y";
import { toast } from "@/lib/toast";
import { BUILT_IN_FOODS } from "@/data/foods";
import { BARCODE_RE, aiFindFood, dishName, foodFromEntry, isUsdaFood, lookupFood, type AiDish } from "@/lib/nutritionActions";
import { DishEditor } from "./DishEditor";
import {
  FOOD_LIMITS,
  MEAL_LABEL,
  MEAL_SLOTS,
  macrosFor,
  recentFoods,
  searchFoods,
  type FoodItem,
  type FoodLogEntry,
  type MealSlot,
} from "@/domain/food";
import { Segmented } from "@/components/ui/Segmented";
import { BarcodeScanner, barcodeScanSupported } from "./BarcodeScanner";

type View = { kind: "search" } | { kind: "amount"; food: FoodItem } | { kind: "quick" } | { kind: "scan" } | { kind: "dish"; dish: AiDish };

/** Bottom sheet for logging one food: search, scan, or a quick calorie entry. */
export function FoodPicker({ open, date, meal, onClose }: { open: boolean; date: string; meal: MealSlot; onClose: () => void }) {
  const panelRef = useRef<HTMLDivElement>(null);
  useDialogA11y(open, onClose, panelRef);
  if (!open) return null;
  return (
    <div className="sheet-enter-backdrop fixed inset-0 z-[60] flex items-end bg-black/60 md:items-center md:justify-center md:p-4" onClick={onClose}>
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="food-picker-title"
        tabIndex={-1}
        data-testid="food-picker"
        onClick={(e) => e.stopPropagation()}
        className="sheet-enter-panel flex max-h-[88vh] w-full flex-col overflow-hidden rounded-t-sheet border border-border bg-surface shadow-elevated md:max-w-lg md:rounded-sheet"
      >
        <PickerBody date={date} initialMeal={meal} onClose={onClose} />
      </div>
    </div>
  );
}

function PickerBody({ date, initialMeal, onClose }: { date: string; initialMeal: MealSlot; onClose: () => void }) {
  const log = useStore((s) => s.foodLog);
  const logFood = useStore((s) => s.logFood);
  const [meal, setMeal] = useState<MealSlot>(initialMeal);
  const [view, setView] = useState<View>({ kind: "search" });
  const [query, setQuery] = useState("");
  const [remote, setRemote] = useState<FoodItem[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [aiFoods, setAiFoods] = useState<FoodItem[] | null>(null);
  const [aiDish, setAiDish] = useState<AiDish | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  const ai = useAiStatus();
  const aiOn = ai.available === true && ai.signedIn && ai.consented === true;

  const recent = useMemo(() => recentFoods(log, 8), [log]);
  const local = useMemo(() => searchFoods(BUILT_IN_FOODS, query, 20), [query]);
  const q = query.trim();

  useEffect(() => {
    setRemote(null);
    setNote(null);
    setAiFoods(null);
    setAiDish(null);
  }, [q]);

  const searchPackaged = async () => {
    setBusy(true);
    setNote(null);
    const r = BARCODE_RE.test(q) ? await lookupFood({ barcode: q }) : await lookupFood({ q });
    setBusy(false);
    if (r.error) return setNote(r.error);
    if (BARCODE_RE.test(q)) {
      if (r.food) setView({ kind: "amount", food: r.food });
      else setNote("No product found for that barcode. Try a search or a quick add.");
      return;
    }
    setRemote(r.foods ?? []);
    if (!r.foods?.length) setNote(r.packagedError ? `No matches in the USDA list. ${r.packagedError}` : "Nothing matched. Try other words, or a quick add.");
    else if (r.packagedError) setNote(r.packagedError);
  };

  const askAi = async () => {
    setAiBusy(true);
    setNote(null);
    const r = await aiFindFood(q);
    setAiBusy(false);
    setAiFoods(r.foods ?? []);
    setAiDish(r.dish ? { name: dishName(q, r.dish.name), parts: r.dish.parts } : null);
    if (r.foods === null) setNote(r.error ?? "The AI couldn't search right now. Try a quick add.");
    else if (r.foods.length === 0 && !r.dish) setNote(`No food in the USDA list fits “${q}”. Use a quick add with the label's numbers.`);
  };

  const onScanned = async (code: string) => {
    setView({ kind: "search" });
    setQuery(code);
    setBusy(true);
    const r = await lookupFood({ barcode: code });
    setBusy(false);
    if (r.error) return setNote(r.error);
    if (r.food) setView({ kind: "amount", food: r.food });
    else setNote(`No product found for ${code}. Try a search or a quick add.`);
  };

  const done = (name: string) => {
    toast(`Logged ${name}`);
    onClose();
  };

  const header = (title: string, back?: () => void) => (
    <div className="flex items-center gap-2 border-b border-border px-4 py-3">
      {back && (
        <button type="button" onClick={back} className="-ml-2 grid h-11 w-11 place-items-center rounded-control text-inkSoft hover:text-ink" aria-label="Back">
          <ArrowLeft className="h-5 w-5" aria-hidden />
        </button>
      )}
      <h2 id="food-picker-title" className="flex-1 truncate text-lg font-semibold text-ink">
        {title}
      </h2>
      <button type="button" onClick={onClose} className="-mr-2 grid h-11 w-11 place-items-center rounded-control text-inkSoft hover:text-ink" aria-label="Close">
        <X className="h-5 w-5" aria-hidden />
      </button>
    </div>
  );

  const mealSwitch = (
    <Segmented
      label="Meal"
      options={MEAL_SLOTS.map((m) => ({ key: m, label: MEAL_LABEL[m] }))}
      value={meal}
      onChange={setMeal}
      className="grid grid-cols-4 gap-1"
      itemClassName="px-1"
    />
  );

  if (view.kind === "amount") {
    return (
      <>
        {header(view.food.name, () => setView({ kind: "search" }))}
        <AmountForm
          food={view.food}
          mealSwitch={mealSwitch}
          onAdd={(grams) => {
            const m = macrosFor(view.food, grams);
            logFood({ date, meal, name: view.food.brand ? `${view.food.name} (${view.food.brand})` : view.food.name, foodId: view.food.id, grams, ...m });
            done(view.food.name);
          }}
        />
      </>
    );
  }

  if (view.kind === "quick") {
    return (
      <>
        {header("Quick add", () => setView({ kind: "search" }))}
        <QuickForm
          mealSwitch={mealSwitch}
          onAdd={(e) => {
            logFood({ date, meal, foodId: null, grams: null, ...e });
            done(e.name);
          }}
        />
      </>
    );
  }

  if (view.kind === "dish") {
    return (
      <>
        {header(view.dish.name, () => setView({ kind: "search" }))}
        <DishEditor name={view.dish.name} parts={view.dish.parts} onNext={(food) => setView({ kind: "amount", food })} />
      </>
    );
  }

  if (view.kind === "scan") {
    return (
      <>
        {header("Scan a barcode", () => setView({ kind: "search" }))}
        <div className="p-4">
          <BarcodeScanner onCode={onScanned} onError={(msg) => { setNote(msg); setView({ kind: "search" }); }} />
        </div>
      </>
    );
  }

  const rows = q ? local : [];
  const usda = remote?.filter(isUsdaFood) ?? [];
  const packaged = remote?.filter((f) => !isUsdaFood(f)) ?? [];
  return (
    <>
      {header(`Add to ${MEAL_LABEL[meal].toLowerCase()}`)}
      <div className="space-y-3 border-b border-border p-4">
        <label className="relative block">
          <span className="sr-only">Search foods or enter a barcode</span>
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
          <input
            className="input pl-10"
            type="search"
            inputMode="search"
            autoComplete="off"
            placeholder="Search foods or type a barcode"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            data-testid="food-search"
          />
        </label>
        <div className="flex gap-2">
          {barcodeScanSupported() && (
            <button type="button" className="btn-secondary flex-1" onClick={() => setView({ kind: "scan" })}>
              <Camera className="h-4 w-4" aria-hidden /> Scan
            </button>
          )}
          <button type="button" className="btn-secondary flex-1" onClick={() => setView({ kind: "quick" })}>
            Quick add
          </button>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto pb-[env(safe-area-inset-bottom)]">
        {!q && recent.length > 0 && (
          <FoodList
            title="Recent"
            items={recent.map((e) => ({ key: e.id, name: e.name, meta: `${e.kcal} kcal${e.grams ? ` · ${e.grams} g` : ""}`, food: foodFromEntry(e), entry: e }))}
            onPick={(item) => {
              if (item.food) setView({ kind: "amount", food: item.food });
              else {
                const e = item.entry!;
                logFood({ date, meal, name: e.name, foodId: e.foodId, grams: e.grams, kcal: e.kcal, p: e.p, c: e.c, f: e.f });
                done(e.name);
              }
            }}
          />
        )}
        {!q && recent.length === 0 && (
          <p className="px-5 py-6 text-center text-sm text-muted">Search thousands of foods, scan a packaged one, or add calories directly.</p>
        )}
        {q && rows.length > 0 && (
          <FoodList
            title="Foods"
            items={rows.map((f) => ({ key: f.id, name: f.name, meta: `${f.kcal} kcal / 100 g · ${f.p} g protein`, food: f }))}
            onPick={(item) => item.food && setView({ kind: "amount", food: item.food })}
          />
        )}
        {q && usda.length > 0 && (
          <FoodList
            title="More foods (USDA)"
            items={usda.map((f) => ({ key: f.id, name: f.name, meta: `${f.kcal} kcal / 100 g · ${f.p} g protein`, food: f }))}
            onPick={(item) => item.food && setView({ kind: "amount", food: item.food })}
          />
        )}
        {q && packaged.length > 0 && (
          <FoodList
            title="Packaged foods"
            items={packaged.map((f) => ({ key: f.id, name: f.name, meta: `${f.brand ? `${f.brand} · ` : ""}${f.kcal} kcal / 100 g`, food: f }))}
            onPick={(item) => item.food && setView({ kind: "amount", food: item.food })}
          />
        )}
        {q.length >= 2 && remote === null && (
          <div className="p-4">
            <button type="button" className="btn-ghost w-full" onClick={searchPackaged} disabled={busy} data-testid="food-search-packaged">
              {BARCODE_RE.test(q) ? <Barcode className="h-4 w-4" aria-hidden /> : <Package className="h-4 w-4" aria-hidden />}
              {busy ? "Searching…" : BARCODE_RE.test(q) ? "Look up this barcode" : `Search all foods for “${q}”`}
            </button>
          </div>
        )}
        {q && aiDish && (
          <section className="px-4 pt-2">
            <h3 className="section-label py-2">Found with AI</h3>
            <button
              type="button"
              onClick={() => setView({ kind: "dish", dish: aiDish })}
              className="flex w-full items-start gap-3 rounded-card border border-border p-4 text-left transition-colors hover:bg-surface2/60"
              data-testid="food-ai-dish"
            >
              <Sparkles className="mt-0.5 h-5 w-5 shrink-0 text-accent" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-semibold text-ink">Log “{aiDish.name}” as one dish</span>
                <span className="mt-0.5 block text-xs text-muted">{aiDish.parts.map((p) => p.food.name.split(",")[0]).join(" · ")}. Check the ingredients first.</span>
              </span>
            </button>
          </section>
        )}
        {q && aiFoods && aiFoods.length > 0 && (
          <FoodList
            title={aiDish ? "Or log the ingredients one by one" : "Found with AI · values from USDA"}
            items={aiFoods.map((f) => ({ key: `ai:${f.id}`, name: f.name, meta: `${f.kcal} kcal / 100 g · ${f.p} g protein`, food: f }))}
            onPick={(item) => item.food && setView({ kind: "amount", food: item.food })}
          />
        )}
        {aiOn && q.length >= 2 && remote !== null && aiFoods === null && !BARCODE_RE.test(q) && (
          <div className="px-4 pb-4">
            <button type="button" className="btn-ghost w-full" onClick={askAi} disabled={aiBusy} data-testid="food-ask-ai">
              <Sparkles className="h-4 w-4" aria-hidden />
              {aiBusy ? "Asking…" : `Not here? Ask AI to find “${q}”`}
            </button>
          </div>
        )}
        {note && (
          <p className="px-5 pb-4 text-center text-sm text-muted" role="status">
            {note}
          </p>
        )}
        {(usda.length > 0 || (aiFoods?.length ?? 0) > 0 || aiDish) && (
          <p className="px-5 pb-2 text-center text-[11px] text-muted">Food values from USDA FoodData Central.</p>
        )}
        {packaged.length > 0 && (
          <p className="px-5 pb-4 text-center text-[11px] text-muted">Packaged food data from Open Food Facts (ODbL).</p>
        )}
      </div>
    </>
  );
}

type Item = { key: string; name: string; meta: string; food: FoodItem | null; entry?: FoodLogEntry };

function FoodList({ title, items, onPick }: { title: string; items: Item[]; onPick: (item: Item) => void }) {
  return (
    <section className="py-2">
      <h3 className="section-label px-5 py-2">{title}</h3>
      <ul>
        {items.map((it) => (
          <li key={it.key}>
            <button type="button" onClick={() => onPick(it)} className="flex min-h-12 w-full flex-col px-5 py-2.5 text-left transition-colors hover:bg-surface2/60 active:bg-surface2">
              <span className="truncate text-[15px] font-medium text-ink">{it.name}</span>
              <span className="truncate text-xs text-muted">{it.meta}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function AmountForm({ food, mealSwitch, onAdd }: { food: FoodItem; mealSwitch: React.ReactNode; onAdd: (grams: number) => void }) {
  const first = food.portions[0];
  const [count, setCount] = useState("1");
  const [portion, setPortion] = useState<number>(0);
  const [gramsText, setGramsText] = useState<string>("");
  const usingGrams = gramsText !== "";
  const n = Number(count.replace(",", "."));
  const grams = usingGrams
    ? Number(gramsText.replace(",", "."))
    : (food.portions[portion]?.[1] ?? first?.[1] ?? 100) * (Number.isFinite(n) && n > 0 ? n : 0);
  const valid = Number.isFinite(grams) && grams >= FOOD_LIMITS.grams.min && grams <= FOOD_LIMITS.grams.max;
  const m = macrosFor(food, valid ? grams : 0);

  return (
    <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
      <p className="text-sm text-muted">
        {food.brand ? `${food.brand} · ` : ""}
        {food.kcal} kcal per 100 g
      </p>

      <div className="space-y-2">
        <p className="section-label">Portion</p>
        <div className="flex flex-wrap gap-2">
          {food.portions.map(([label], i) => (
            <button
              key={label}
              type="button"
              aria-pressed={!usingGrams && portion === i}
              onClick={() => {
                setPortion(i);
                setGramsText("");
              }}
              className={`chip ${!usingGrams && portion === i ? "border-accentFill bg-accentFill text-onAccent" : ""}`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="section-label">How many</span>
            <input className="num mt-1" inputMode="decimal" value={count} onChange={(e) => { setCount(e.target.value); setGramsText(""); }} disabled={usingGrams} aria-label="Number of portions" />
          </label>
          <label className="block">
            <span className="section-label">Or grams</span>
            <input className="num mt-1" inputMode="decimal" placeholder={String(Math.round(grams) || "")} value={gramsText} onChange={(e) => setGramsText(e.target.value)} aria-label="Grams" />
          </label>
        </div>
      </div>

      <div className="space-y-2">
        <p className="section-label">Meal</p>
        {mealSwitch}
      </div>

      <div className="grid grid-cols-4 gap-2 text-center" aria-live="polite">
        {[
          { v: m.kcal, u: "", l: "kcal" },
          { v: m.p, u: "g", l: "protein" },
          { v: m.c, u: "g", l: "carbs" },
          { v: m.f, u: "g", l: "fat" },
        ].map((t) => (
          <div key={t.l} className="rounded-control bg-surface2 py-2.5">
            <p className="font-bold tabular-nums text-ink">
              {Math.round(t.v)}
              {t.u}
            </p>
            <p className="section-label mt-0.5">{t.l}</p>
          </div>
        ))}
      </div>

      <button type="button" className="btn-primary w-full" disabled={!valid} onClick={() => onAdd(Math.round(grams))} data-testid="food-add">
        Add {valid ? `${Math.round(grams)} g` : ""}
      </button>
    </div>
  );
}

function QuickForm({ mealSwitch, onAdd }: { mealSwitch: React.ReactNode; onAdd: (e: { name: string; kcal: number; p: number; c: number; f: number }) => void }) {
  const [name, setName] = useState("");
  const [kcal, setKcal] = useState("");
  const [p, setP] = useState("");
  const [c, setC] = useState("");
  const [f, setF] = useState("");
  const num = (v: string) => (v.trim() === "" ? 0 : Number(v.replace(",", ".")));
  const k = num(kcal);
  const macrosOk = [p, c, f].every((v) => {
    const x = num(v);
    return Number.isFinite(x) && x >= 0 && x <= FOOD_LIMITS.macro.max;
  });
  const valid = kcal.trim() !== "" && Number.isFinite(k) && k > 0 && k <= FOOD_LIMITS.kcal.max && macrosOk;

  return (
    <form
      className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]"
      onSubmit={(e) => {
        e.preventDefault();
        if (!valid) return;
        onAdd({ name: name.trim().slice(0, FOOD_LIMITS.nameLength) || "Quick add", kcal: Math.round(k), p: num(p), c: num(c), f: num(f) });
      }}
    >
      <label className="block">
        <span className="section-label">Name (optional)</span>
        <input className="input mt-1" value={name} maxLength={FOOD_LIMITS.nameLength} onChange={(e) => setName(e.target.value)} placeholder="Restaurant lunch" />
      </label>
      <label className="block">
        <span className="section-label">Calories</span>
        <input className="num mt-1" inputMode="numeric" value={kcal} onChange={(e) => setKcal(e.target.value)} placeholder="500" required data-testid="quick-kcal" />
      </label>
      <div className="grid grid-cols-3 gap-3">
        {[
          { l: "Protein g", v: p, s: setP },
          { l: "Carbs g", v: c, s: setC },
          { l: "Fat g", v: f, s: setF },
        ].map((x) => (
          <label key={x.l} className="block">
            <span className="section-label">{x.l}</span>
            <input className="num mt-1 text-base" inputMode="decimal" value={x.v} onChange={(e) => x.s(e.target.value)} placeholder="—" />
          </label>
        ))}
      </div>
      <div className="space-y-2">
        <p className="section-label">Meal</p>
        {mealSwitch}
      </div>
      <button type="submit" className="btn-primary w-full" disabled={!valid}>
        Add
      </button>
    </form>
  );
}
