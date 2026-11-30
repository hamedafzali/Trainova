// Logging one food on the phone (mount it only while open, so it starts fresh each time): search the built-in foods, packaged foods
// through our server (by name or a typed barcode), or a quick calorie entry.
// The web version also scans barcodes with the camera; here that would need
// expo-camera and a new native build, so typing the number is the path.

import { useMemo, useState, type ReactNode } from "react";
import { View } from "react-native";
import { Barcode, ChevronLeft, Clock, Package, Search, Utensils } from "lucide-react-native";
import { BUILT_IN_FOODS } from "@/data/foods";
import { FOOD_LIMITS, MEAL_LABEL, MEAL_SLOTS, macrosFor, recentFoods, searchFoods, type FoodItem, type MealSlot } from "@/domain/food";
import { BARCODE_RE, foodFromEntry, logFoodItem, lookupFood } from "@/lib/nutritionActions";
import { useStore } from "@/lib/store";
import { toast } from "@/lib/toast";
import { Button, Chip, EmptySlot, Field, ListCard, ListRow, Row, Sheet, Txt } from "~/ui/kit";
import { radius, usePalette } from "~/ui/theme";

type View_ = { kind: "search" } | { kind: "amount"; food: FoodItem } | { kind: "quick" };

const num = (v: string) => Number(v.replace(",", "."));

export function FoodSheet({ open, date, meal, onClose }: { open: boolean; date: string; meal: MealSlot; onClose: () => void }) {
  const [view, setView] = useState<View_>({ kind: "search" });
  const [slot, setSlot] = useState<MealSlot>(meal);

  const title = view.kind === "amount" ? view.food.name : view.kind === "quick" ? "Quick add" : `Add to ${MEAL_LABEL[slot].toLowerCase()}`;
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
      {view.kind === "search" && <SearchView onPick={(food) => setView({ kind: "amount", food })} onQuick={() => setView({ kind: "quick" })} />}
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

function SearchView({ onPick, onQuick }: { onPick: (f: FoodItem) => void; onQuick: () => void }) {
  const log = useStore((s) => s.foodLog);
  const [query, setQuery] = useState("");
  // Results and messages belong to the query that produced them.
  const [found, setFound] = useState<{ q: string; foods: FoodItem[] | null; note: string | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const q = query.trim();
  const remote = found?.q === q ? found.foods : null;
  const note = found?.q === q ? found.note : null;
  const isBarcode = BARCODE_RE.test(q);
  const recent = useMemo(() => recentFoods(log, 8), [log]);
  const local = useMemo(() => (q ? searchFoods(BUILT_IN_FOODS, q, 20) : []), [q]);

  const searchPackaged = async () => {
    setBusy(true);
    const r = await lookupFood(isBarcode ? { barcode: q } : { q });
    setBusy(false);
    if (r.error) return setFound({ q, foods: null, note: r.error });
    if (isBarcode) {
      if (r.food) onPick(r.food);
      else setFound({ q, foods: null, note: "No product found for that barcode. Try a search or a quick add." });
      return;
    }
    setFound({ q, foods: r.foods ?? [], note: r.foods?.length ? null : "No packaged foods matched." });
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
      <Button variant="secondary" small label="Quick add calories" onPress={onQuick} />

      {!q && recent.length > 0 && (
        <View style={{ gap: 8 }}>
          <Txt v="eyebrow">Recent</Txt>
          {rows(
            recent.map((e) => ({ key: e.id, name: e.name, meta: `${e.kcal} kcal${e.grams ? ` · ${e.grams} g` : ""}`, food: foodFromEntry(e) })),
            Clock,
          )}
        </View>
      )}
      {!q && recent.length === 0 && <EmptySlot>Search for a food, or type the barcode from a package.</EmptySlot>}

      {q && local.length > 0 && rows(local.map((f) => ({ key: f.id, name: f.name, meta: `${f.kcal} kcal per 100 g`, food: f })), Utensils)}
      {q && remote && remote.length > 0 && (
        <View style={{ gap: 8 }}>
          <Txt v="eyebrow">Packaged foods</Txt>
          {rows(remote.map((f) => ({ key: f.id, name: f.name, meta: `${f.brand ? `${f.brand} · ` : ""}${f.kcal} kcal per 100 g`, food: f })), Package)}
        </View>
      )}
      {q && remote === null && !note && (
        <Button
          variant="secondary"
          icon={isBarcode ? Barcode : Package}
          busy={busy}
          label={isBarcode ? "Look up this barcode" : `Search packaged foods for “${q}”`}
          onPress={searchPackaged}
        />
      )}
      {note && <Txt v="bodySm">{note}</Txt>}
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
