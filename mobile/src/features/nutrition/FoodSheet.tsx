// Logging one food on the phone (mount it only while open, so it starts fresh each time): search the built-in foods, then the
// full USDA list and packaged foods through our server (by name or a typed barcode), the AI finder for anything else, or a
// quick calorie entry.
// Barcodes are scanned with the camera (BarcodeCamera, expo-camera) or typed.

import { useState, type ReactNode } from "react";
import { View } from "react-native";
import { Barcode, Camera, ChevronLeft, Clock, Database, Package, Search, Sparkles, Utensils } from "lucide-react-native";
import { BUILT_IN_FOODS } from "@/data/foods";
import { FOOD_LIMITS, MEAL_LABEL, MEAL_SLOTS, macrosFor, recentFoods, searchFoods, type FoodItem, type MealSlot } from "@/domain/food";
import { useAiStatus } from "@/lib/ai";
import { BARCODE_RE, aiFindFood, dishName, foodFromEntry, isUsdaFood, logFoodItem, lookupFood, type AiDish } from "@/lib/nutritionActions";
import { useStore } from "@/lib/store";
import { toast } from "@/lib/toast";
import { Button, Chip, EmptySlot, Field, ListCard, ListRow, Row, Sheet, Txt } from "~/ui/kit";
import { radius, usePalette } from "~/ui/theme";
import { BarcodeCamera } from "./BarcodeCamera";
import { DishEditor } from "./DishEditor";

type View_ = { kind: "search" } | { kind: "amount"; food: FoodItem } | { kind: "quick" } | { kind: "dish"; dish: AiDish };

const num = (v: string) => Number(v.replace(",", "."));

export function FoodSheet({ open, date, meal, onClose }: { open: boolean; date: string; meal: MealSlot; onClose: () => void }) {
  const [view, setView] = useState<View_>({ kind: "search" });
  const [slot, setSlot] = useState<MealSlot>(meal);

  const title =
    view.kind === "amount" ? view.food.name : view.kind === "dish" ? view.dish.name : view.kind === "quick" ? "Quick add" : `Add to ${MEAL_LABEL[slot].toLowerCase()}`;
  const back = view.kind !== "search" ? () => setView({ kind: "search" }) : null;
  const done = (name: string) => {
    toast(`Logged ${name}`, { variant: "success" });
    onClose();
  };
  const mealSwitch = (
    <Row style={{ flexWrap: "wrap" }}>
      {MEAL_SLOTS.map((m) => (
        <Chip key={m} label={MEAL_LABEL[m]} on={slot === m} onPress={() => setSlot(m)} />
      ))}
    </Row>
  );

  return (
    <Sheet open={open} onClose={onClose} title={title}>
      {back && <Button variant="ghost" small icon={ChevronLeft} label="Back" onPress={back} style={{ alignSelf: "flex-start" }} />}
      {view.kind === "search" && (
        <SearchView onPick={(food) => setView({ kind: "amount", food })} onDish={(dish) => setView({ kind: "dish", dish })} onQuick={() => setView({ kind: "quick" })} />
      )}
      {view.kind === "dish" && <DishEditor name={view.dish.name} parts={view.dish.parts} onNext={(food) => setView({ kind: "amount", food })} />}
      {view.kind === "amount" && (
        <AmountForm
          food={view.food}
          mealSwitch={mealSwitch}
          onAdd={(grams) => {
            logFoodItem(view.food, grams, date, slot);
            done(view.food.name);
          }}
        />
      )}
      {view.kind === "quick" && (
        <QuickForm
          mealSwitch={mealSwitch}
          onAdd={(e) => {
            useStore.getState().logFood({ date, meal: slot, foodId: null, grams: null, ...e });
            done(e.name);
          }}
        />
      )}
    </Sheet>
  );
}

function SearchView({ onPick, onDish, onQuick }: { onPick: (f: FoodItem) => void; onDish: (d: AiDish) => void; onQuick: () => void }) {
  const log = useStore((s) => s.foodLog);
  const [query, setQuery] = useState("");
  // Results and messages belong to the query that produced them.
  const [found, setFound] = useState<{ q: string; foods: FoodItem[] | null; note: string | null } | null>(null);
  const [aiFound, setAiFound] = useState<{ q: string; foods: FoodItem[]; dish: AiDish | null; note: string | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const ai = useAiStatus();
  const aiOn = ai.available === true && ai.signedIn && ai.consented === true;
  const q = query.trim();
  const remote = found?.q === q ? found.foods : null;
  const aiFoods = aiFound?.q === q ? aiFound.foods : null;
  const aiDish = aiFound?.q === q ? aiFound.dish : null;
  const note = (aiFound?.q === q ? aiFound.note : null) ?? (found?.q === q ? found.note : null);
  const usda = remote?.filter(isUsdaFood) ?? [];
  const packaged = remote?.filter((f) => !isUsdaFood(f)) ?? [];
  const isBarcode = BARCODE_RE.test(q);
  const recent = recentFoods(log, 8);
  const local = q ? searchFoods(BUILT_IN_FOODS, q, 20) : [];

  const [scanning, setScanning] = useState(false);

  const searchPackaged = async (code?: string) => {
    const q_ = code ?? q;
    const byBarcode = code !== undefined || isBarcode;
    setBusy(true);
    const r = await lookupFood(byBarcode ? { barcode: q_ } : { q: q_ });
    setBusy(false);
    if (r.error) return setFound({ q: q_, foods: null, note: r.error });
    if (byBarcode) {
      if (r.food) onPick(r.food);
      else setFound({ q: q_, foods: null, note: "No product found for that barcode. Try a search or a quick add." });
      return;
    }
    const foods = r.foods ?? [];
    setFound({ q, foods, note: foods.length ? (r.packagedError ?? null) : r.packagedError ? `No matches in the USDA list. ${r.packagedError}` : "Nothing matched. Try other words, or a quick add." });
  };

  const askAi = async () => {
    setAiBusy(true);
    const r = await aiFindFood(q);
    setAiBusy(false);
    setAiFound({
      q,
      foods: r.foods ?? [],
      dish: r.dish ? { name: dishName(q, r.dish.name), parts: r.dish.parts } : null,
      note:
        r.foods === null
          ? (r.error ?? "The AI couldn't search right now. Try a quick add.")
          : r.foods.length === 0 && !r.dish
            ? `No food in the USDA list fits “${q}”. Use a quick add with the label's numbers.`
            : null,
    });
  };

  const rows = (items: { key: string; name: string; meta: string; food: FoodItem | null }[], icon: typeof Search) => (
    <ListCard>
      {items.map((it, i) => (
        <ListRow key={it.key} icon={icon} title={it.name} meta={it.meta} onPress={it.food ? () => onPick(it.food!) : undefined} last={i === items.length - 1} />
      ))}
    </ListCard>
  );

  return (
    <>
      <Field
        placeholder="Search foods or type a barcode"
        value={query}
        onChangeText={setQuery}
        autoCorrect={false}
        returnKeyType="search"
        onSubmitEditing={() => (q && local.length === 0 ? void searchPackaged() : undefined)}
      />
      {scanning ? (
        <BarcodeCamera
          onCode={(code) => {
            setScanning(false);
            setQuery(code);
            void searchPackaged(code);
          }}
          onCancel={() => setScanning(false)}
        />
      ) : (
        <Row style={{ flexWrap: "wrap" }}>
          <Button variant="secondary" small icon={Camera} label="Scan barcode" onPress={() => setScanning(true)} />
          <Button variant="secondary" small label="Quick add calories" onPress={onQuick} />
        </Row>
      )}

      {!q && recent.length > 0 && (
        <View style={{ gap: 8 }}>
          <Txt v="eyebrow">Recent</Txt>
          {rows(
            recent.map((e) => ({ key: e.id, name: e.name, meta: `${e.kcal} kcal${e.grams ? ` · ${e.grams} g` : ""}`, food: foodFromEntry(e) })),
            Clock,
          )}
        </View>
      )}
      {!q && recent.length === 0 && <EmptySlot>Search thousands of foods, or scan or type the barcode from a package.</EmptySlot>}

      {q && local.length > 0 && rows(local.map((f) => ({ key: f.id, name: f.name, meta: `${f.kcal} kcal per 100 g`, food: f })), Utensils)}
      {q && usda.length > 0 && (
        <View style={{ gap: 8 }}>
          <Txt v="eyebrow">More foods (USDA)</Txt>
          {rows(usda.map((f) => ({ key: f.id, name: f.name, meta: `${f.kcal} kcal per 100 g · ${f.p} g protein`, food: f })), Database)}
        </View>
      )}
      {q && packaged.length > 0 && (
        <View style={{ gap: 8 }}>
          <Txt v="eyebrow">Packaged foods</Txt>
          {rows(packaged.map((f) => ({ key: f.id, name: f.name, meta: `${f.brand ? `${f.brand} · ` : ""}${f.kcal} kcal per 100 g`, food: f })), Package)}
        </View>
      )}
      {q && remote === null && !note && (
        <Button
          variant="secondary"
          icon={isBarcode ? Barcode : Package}
          busy={busy}
          label={isBarcode ? "Look up this barcode" : `Search all foods for “${q}”`}
          onPress={() => void searchPackaged()}
        />
      )}
      {q && aiDish && (
        <View style={{ gap: 8 }}>
          <Txt v="eyebrow">Found with AI</Txt>
          <ListCard>
            <ListRow
              icon={Sparkles}
              title={`Log “${aiDish.name}” as one dish`}
              meta={`${aiDish.parts.map((x) => x.food.name.split(",")[0]).join(" · ")}. Check the ingredients first.`}
              onPress={() => onDish(aiDish)}
              last
            />
          </ListCard>
        </View>
      )}
      {q && aiFoods && aiFoods.length > 0 && (
        <View style={{ gap: 8 }}>
          <Txt v="eyebrow">{aiDish ? "Or log the ingredients one by one" : "Found with AI · values from USDA"}</Txt>
          {rows(aiFoods.map((f) => ({ key: `ai:${f.id}`, name: f.name, meta: `${f.kcal} kcal per 100 g · ${f.p} g protein`, food: f })), Sparkles)}
        </View>
      )}
      {aiOn && q.length >= 2 && remote !== null && aiFoods === null && !isBarcode && (
        <Button variant="secondary" icon={Sparkles} busy={aiBusy} label={`Not here? Ask AI to find “${q}”`} onPress={askAi} />
      )}
      {note && <Txt v="bodySm">{note}</Txt>}
      {q && (usda.length > 0 || (aiFoods?.length ?? 0) > 0 || aiDish) && <Txt v="meta">Food values from USDA FoodData Central.</Txt>}
      {q && packaged.length > 0 && <Txt v="meta">Packaged food data from Open Food Facts (ODbL).</Txt>}
    </>
  );
}

function MacroTiles({ m }: { m: { kcal: number; p: number; c: number; f: number } }) {
  const p = usePalette();
  return (
    <Row gap={8}>
      {[
        { v: m.kcal, u: "", l: "kcal" },
        { v: m.p, u: "g", l: "protein" },
        { v: m.c, u: "g", l: "carbs" },
        { v: m.f, u: "g", l: "fat" },
      ].map((t) => (
        <View key={t.l} style={{ flex: 1, alignItems: "center", paddingVertical: 10, borderRadius: radius.control, backgroundColor: p.well }}>
          <Txt v="h3" style={{ fontVariant: ["tabular-nums"] }}>{`${Math.round(t.v)}${t.u}`}</Txt>
          <Txt v="meta">{t.l}</Txt>
        </View>
      ))}
    </Row>
  );
}

function AmountForm({ food, mealSwitch, onAdd }: { food: FoodItem; mealSwitch: ReactNode; onAdd: (grams: number) => void }) {
  const [portion, setPortion] = useState(0);
  const [count, setCount] = useState("1");
  const [gramsText, setGramsText] = useState("");
  const usingGrams = gramsText.trim() !== "";
  const n = num(count);
  const base = food.portions[portion]?.[1] ?? 100;
  const grams = usingGrams ? num(gramsText) : base * (Number.isFinite(n) && n > 0 ? n : 0);
  const valid = Number.isFinite(grams) && grams >= FOOD_LIMITS.grams.min && grams <= FOOD_LIMITS.grams.max;

  return (
    <>
      <Txt v="bodySm">
        {food.brand ? `${food.brand} · ` : ""}
        {food.kcal} kcal per 100 g
      </Txt>
      <Txt v="eyebrow">Portion</Txt>
      <Row style={{ flexWrap: "wrap" }}>
        {food.portions.map(([label], i) => (
          <Chip
            key={label}
            label={label}
            on={!usingGrams && portion === i}
            onPress={() => {
              setPortion(i);
              setGramsText("");
            }}
          />
        ))}
      </Row>
      <Row gap={12}>
        <View style={{ flex: 1 }}>
          <Field label="How many" keyboardType="decimal-pad" value={count} editable={!usingGrams} onChangeText={setCount} />
        </View>
        <View style={{ flex: 1 }}>
          <Field label="Or grams" keyboardType="decimal-pad" placeholder={String(Math.round(grams) || "")} value={gramsText} onChangeText={setGramsText} />
        </View>
      </Row>
      <Txt v="eyebrow">Meal</Txt>
      {mealSwitch}
      <MacroTiles m={macrosFor(food, valid ? grams : 0)} />
      <Button label={valid ? `Add ${Math.round(grams)} g` : "Add"} disabled={!valid} onPress={() => onAdd(Math.round(grams))} />
    </>
  );
}

function QuickForm({
  mealSwitch,
  onAdd,
}: {
  mealSwitch: ReactNode;
  onAdd: (e: { name: string; kcal: number; p: number; c: number; f: number }) => void;
}) {
  const [name, setName] = useState("");
  const [kcal, setKcal] = useState("");
  const [p, setP] = useState("");
  const [c, setC] = useState("");
  const [f, setF] = useState("");
  const k = num(kcal);
  const macro = (v: string) => (v.trim() === "" ? 0 : num(v));
  const macros = [macro(p), macro(c), macro(f)];
  const valid =
    kcal.trim() !== "" &&
    k >= FOOD_LIMITS.kcal.min &&
    k <= FOOD_LIMITS.kcal.max &&
    macros.every((m) => Number.isFinite(m) && m >= FOOD_LIMITS.macro.min && m <= FOOD_LIMITS.macro.max);

  return (
    <>
      <Field label="What was it? (optional)" value={name} maxLength={FOOD_LIMITS.nameLength} onChangeText={setName} placeholder="Lunch out" />
      <Field label="Calories" keyboardType="number-pad" value={kcal} onChangeText={setKcal} placeholder="600" />
      <Row gap={8}>
        {[
          { l: "Protein g", v: p, s: setP },
          { l: "Carbs g", v: c, s: setC },
          { l: "Fat g", v: f, s: setF },
        ].map((x) => (
          <View key={x.l} style={{ flex: 1 }}>
            <Field label={x.l} keyboardType="decimal-pad" value={x.v} onChangeText={x.s} />
          </View>
        ))}
      </Row>
      <Txt v="eyebrow">Meal</Txt>
      {mealSwitch}
      <Button
        label="Add"
        disabled={!valid}
        onPress={() => onAdd({ name: name.trim() || "Quick add", kcal: Math.round(k), p: macros[0], c: macros[1], f: macros[2] })}
      />
    </>
  );
}
