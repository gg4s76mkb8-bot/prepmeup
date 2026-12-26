import { claimSuffix } from './claims';
import { AISLES, Aisle, FOOD_BY_ID, Food, foodKeyOf, foodOfIng, foodOfKey, matchFood } from './foods';
import { FreshClass, Trip, buyHint, dayLabel, freshClass, freshNotes, leadDays, planTrips } from './freshness';
import { isAisle } from './shopItems';
import { isKitchenBasic, isTapWater, shopIng, wants } from './kitchenBasics';
import { TO_TASTE, toBase, fmtQty, noFixedAmount, unitConversion } from './units';
import { Ingredient, PackSize, PantryItem, Recipe, ShopChoice, ShopItem, Unit, WeekPlan } from './types';
import { fmtNum } from './units';

/** Menge als Summe je Basiseinheit: { g: 300, Stück: 2 } */
export type Qty = Record<string, number>;

export interface Requirement {
  key: string;
  name: string;
  food?: Food;
  qty: Qty;
  amountMissing: boolean;
  /** mindestens ein Rezept nennt die Zutat „nach Gefühl“ (ohne Zahl) */
  toTaste?: boolean;
  usedIn: string[];
  sources?: SourceRef[];
  /** bekannte Umrechnungen für Gebinde-/Küchenmaße (z. B. Päckchen → 15 g) */
  conv?: Record<string, { value: number; base: 'g' | 'ml' }>;
  /** mindestens eine Quelle kauft die Zutat ein */
  wanted?: boolean;
  /** Küchenbasic, das (noch) niemand ausgewählt hat ⇒ „Vorrat prüfen“ */
  homeBasic?: boolean;
  /** reguläre Zutat, die für mindestens ein Rezept abgewählt wurde (diesmal zu Hause) */
  skipped?: boolean;
}

export interface ChoiceOptions {
  /** Meine Küchenbasics (Profil) */
  basics?: Record<string, boolean>;
  /** alles zählen, unabhängig von der Auswahl (für die Auswahlansicht selbst) */
  everything?: boolean;
}

const addQty = (q: Qty, unit: string, v: number) => {
  q[unit] = (q[unit] ?? 0) + v;
};

/**
 * Führt Einheiten zusammen: g/kg und ml/l immer; Stück → g nur mit hinterlegtem
 * Stückgewicht; ml → g nur mit hinterlegter Dichte – jeweils nur, wenn bereits Gramm vorkommen.
 */
export function normalizeQty(q: Qty, food?: Food, conv: Record<string, { value: number; base: 'g' | 'ml' }> = {}): Qty {
  const out: Qty = { ...q };
  // Gebinde/Küchenmaße mit bekannter Größe zu Gramm bzw. Millilitern zusammenführen,
  // wenn diese Basiseinheit ohnehin vorkommt („1 Päckchen + 5 g Backpulver“ → 20 g)
  for (const [u, c] of Object.entries(conv)) {
    if (out[u] === undefined) continue;
    const base = c.base === 'ml' && out.ml === undefined && out.g !== undefined && food?.density ? 'g' : c.base;
    if (out[base] === undefined) continue;
    out[base] += out[u] * c.value * (base !== c.base ? food!.density! : 1);
    delete out[u];
  }
  if (out.g !== undefined) {
    if (out['Stück'] !== undefined && food?.pieceG) {
      out.g += out['Stück'] * food.pieceG;
      delete out['Stück'];
    }
    if (out.ml !== undefined && food?.density) {
      out.g += out.ml * food.density;
      delete out.ml;
    }
  }
  for (const k of Object.keys(out)) if (out[k] <= 1e-9) delete out[k];
  return out;
}

/** Wieviele Rezept-Mengen-Einheiten werden im Plan gekocht? Meal-Prep-Chargen zählen einmal mit der gesamten Kochmenge. */
export function cookedPortions(plan: WeekPlan): { recipeId: string; servings: number }[] {
  const out: { recipeId: string; servings: number }[] = [];
  const batchIds = new Set(plan.batches.map((b) => b.id));
  for (const e of plan.entries) {
    if (e.batchId && batchIds.has(e.batchId)) continue;
    out.push({ recipeId: e.recipeId, servings: e.servings });
  }
  for (const b of plan.batches) out.push({ recipeId: b.recipeId, servings: b.totalServings });
  return out;
}

/** Herkunft eines Bedarfs: Mahlzeit, Person, Ereignis, Brotdose. */
export interface IngredientSource {
  id: string;
  kind: 'meal' | 'batch' | 'event' | 'lunchbox' | 'extra';
  label: string;
  /** absolute Mengen für diese Quelle */
  ingredients: Ingredient[];
  /** beteiligte Personen (für den Filter) */
  people: string[];
  eventId?: string;
  recipeTitle?: string;
  recipeId?: string;
  /** Verzehrtag (0 = Mo … 6 = So; -1 = Vorwoche, ≥ 7 = Folgewoche) */
  day?: number;
  /** Meal Prep: Tag der Zubereitung (Kochtag der Charge) */
  prepDay?: number;
  /** Meal Prep: empfohlener Einkaufstag (Vortag des Meal Preps oder eigene Wahl) */
  shopDay?: number;
  /** bestätigte Einkaufsauswahl des eingeplanten Rezepts */
  shop?: ShopChoice;
}

export interface SourceRef {
  id: string;
  kind: IngredientSource['kind'];
  label: string;
  people: string[];
  eventId?: string;
  recipeId?: string;
  recipeTitle?: string;
  day?: number;
  prepDay?: number;
  shopDay?: number;
  /** Anteil dieser Quelle am Bedarf (Basiseinheiten) */
  qty?: Qty;
}

export interface SourceOptions {
  /** eigener Einkaufstag je Meal-Prep-Tag (Kochtag → Einkaufstag); sonst der Vortag */
  prepShop?: Record<number, number>;
  /** nur Mahlzeiten ohne Personenzuordnung (Familienplan: Personen kommen aus der Anpassung) */
  onlyUnassigned?: boolean;
}

/** Empfohlener Einkaufstag für ein Meal Prep: Vortag – oder die eigene Wahl. */
export const prepShopDay = (cookDay: number, prepShop?: Record<number, number>) => prepShop?.[cookDay] ?? cookDay - 1;

/**
 * Quellen aus einem Wochenplan (Standard: proportionale Portionen).
 * Meal-Prep-Chargen zählen einmal mit der gesamten Kochmenge; sie werden auf die Verzehrtage verteilt
 * (für die Rezeptzuordnung), gekauft wird aber vor dem Kochtag.
 */
export function planSources(plan: WeekPlan, recipes: Record<string, Recipe>, people = 1, opts: SourceOptions = {}): IngredientSource[] {
  const out: IngredientSource[] = [];
  const batchIds = new Set(plan.batches.map((b) => b.id));
  const DAY = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
  const SL: Record<string, string> = { breakfast: 'Frühstück', lunch: 'Mittagessen', dinner: 'Abendessen', snack: 'Snack' };
  for (const e of plan.entries) {
    if (e.batchId && batchIds.has(e.batchId)) continue;
    if (opts.onlyUnassigned && e.people?.length) continue;
    const r = recipes[e.recipeId];
    if (!r) continue;
    const k = (e.servings * Math.max(1, people)) / Math.max(1, r.servings);
    out.push({
      id: e.id,
      kind: 'meal',
      label: `${DAY[e.day]} · ${SL[e.slot]} · ${r.title}`,
      recipeTitle: r.title,
      recipeId: r.id,
      day: e.day,
      ingredients: r.ingredients.map((i) => ({ ...i, amount: i.amount === undefined ? undefined : i.amount * k })),
      people: e.people?.length ? e.people : ['me'],
      shop: e.shop,
    });
  }
  for (const b of plan.batches) {
    const r = recipes[b.recipeId];
    if (!r) continue;
    const total = (b.totalServings * Math.max(1, people)) / Math.max(1, r.servings);
    const shopDay = prepShopDay(b.cookDay, opts.prepShop);
    const cook = b.cookDay < 0 ? 'So. (Vorwoche)' : DAY[b.cookDay];
    const entries = plan.entries.filter((e) => e.batchId === b.id);
    const sum = entries.reduce((a, e) => a + e.servings, 0);
    const parts = entries.length && sum > 0 ? entries.map((e) => ({ e, share: e.servings / sum })) : [{ e: undefined, share: 1 }];
    for (const { e, share } of parts) {
      const k = total * share;
      out.push({
        id: e ? `${b.id}:${e.id}` : b.id,
        kind: 'batch',
        label: `Meal Prep ${cook} · ${r.title}${e ? ` (für ${DAY[e.day]})` : ''}`,
        recipeTitle: r.title,
        recipeId: r.id,
        day: e ? e.day : b.cookDay,
        prepDay: b.cookDay,
        shopDay,
        ingredients: r.ingredients.map((i) => ({ ...i, amount: i.amount === undefined ? undefined : i.amount * k })),
        people: e?.people?.length ? e.people : ['me'],
        shop: b.shop,
      });
    }
  }
  return out;
}

/** Tage einer Quelle verschieben (Folgewoche → aktuelle Woche: +7) */
export const shiftSource = (s: IngredientSource, by: number): IngredientSource => ({
  ...s,
  day: s.day === undefined ? undefined : s.day + by,
  prepDay: s.prepDay === undefined ? undefined : s.prepDay + by,
  shopDay: s.shopDay === undefined ? undefined : s.shopDay + by,
});

/**
 * Quellen der Einkaufsliste einer Woche – wochenübergreifend: Meal Preps der Folgewoche, deren Einkauf noch
 * in diese Woche fällt (z. B. Einkauf Sa., Meal Prep So.), kommen hierher; die eigenen, deren Einkauf in die
 * Vorwoche fällt, stehen dort (`movedToPrev`). So fehlt nichts und nichts steht doppelt.
 */
export function weekShoppingSources(
  own: IngredientSource[],
  next: IngredientSource[],
  opts: {
    /** erster Einkaufstag der Folgewoche: frisch gekochte Mahlzeiten davor werden schon in dieser Woche eingekauft */
    nextFirstShop?: number;
    /** erster Einkaufstag dieser Woche – nur für künftige Wochen: Mahlzeiten davor stehen in der Vorwoche */
    ownFirstShop?: number;
  } = {},
): { sources: IngredientSource[]; movedToPrev: IngredientSource[]; fromNext: IngredientSource[] } {
  const early = (s: IngredientSource) => s.shopDay !== undefined && s.shopDay < 0;
  const before = (first: number | undefined) => (s: IngredientSource) => first !== undefined && s.prepDay === undefined && s.shopDay === undefined && s.day !== undefined && s.day < first;
  const nextEarly = before(opts.nextFirstShop);
  const ownEarly = before(opts.ownFirstShop);
  const moved = (s: IngredientSource) => early(s) || ownEarly(s);
  const fromNext = next.filter((s) => early(s) || nextEarly(s)).map((s) => shiftSource(s, 7));
  return { sources: [...own.filter((s) => !moved(s)), ...fromNext], movedToPrev: own.filter(moved), fromNext };
}

/** Erster Einkaufstag einer Woche aus „Meine Einkaufstage“ bzw. dem Einkaufstag des Plans */
export function firstShopDay(shopDays?: number[], planShopDay?: number): number | undefined {
  const all = [...(shopDays ?? []), ...(planShopDay !== undefined ? [planShopDay] : [])];
  return all.length ? Math.min(...all) : undefined;
}

/**
 * Schon in der Vorwoche eingekauft: beim Abhaken eines Artikels, der Rezepte der Folgewoche enthält, wird dort
 * „_carried:<Quelle>:<Zutat>“ vermerkt – so stehen diese Zutaten nach dem Wochenwechsel nicht erneut auf der Liste.
 */
export const CARRY_KEY = '_carried:';
export const carryKey = (sourceId: string, key: string) => `${CARRY_KEY}${sourceId}:${key}`;
export function dropCarried(sources: IngredientSource[], checked: Record<string, string> | undefined): IngredientSource[] {
  if (!checked || !Object.keys(checked).some((k) => k.startsWith(CARRY_KEY))) return sources;
  return sources
    .map((src) => ({ ...src, ingredients: src.ingredients.filter((i) => !checked[carryKey(src.id, foodKeyOf(shopIng(i)))]) }))
    .filter((src) => src.ingredients.length);
}

/** Direkt aus einem Rezept hinzugefügte Einkäufe (ohne Wochenplan) als Quellen der Einkaufsliste */
export function shopItemSources(items: ShopItem[], recipes: Record<string, Recipe>): IngredientSource[] {
  const out: IngredientSource[] = [];
  for (const it of items) {
    const ref = it.recipe;
    const r = ref ? recipes[ref.recipeId] : undefined;
    if (!ref || !r) continue;
    const k = ref.servings / Math.max(1, r.servings);
    out.push({
      id: it.id,
      kind: 'extra',
      label: `Einkauf · ${r.title}`,
      recipeTitle: r.title,
      recipeId: r.id,
      day: it.day,
      ingredients: r.ingredients.map((i) => ({ ...i, amount: i.amount === undefined ? undefined : i.amount * k })),
      people: ['me'],
      shop: ref.shop,
    });
  }
  return out;
}

/** Eigene Einkaufstage je Meal-Prep-Tag aus dem Haken-Bereich lesen („_prepshop:<Kochtag>“ → Tag) */
export const PREP_SHOP_KEY = '_prepshop:';
export function prepShopOverrides(checked: Record<string, string> | undefined): Record<number, number> {
  const out: Record<number, number> = {};
  for (const [k, v] of Object.entries(checked ?? {})) {
    if (!k.startsWith(PREP_SHOP_KEY)) continue;
    const day = Number(k.slice(PREP_SHOP_KEY.length));
    const shop = Number(v);
    if (Number.isFinite(day) && Number.isFinite(shop) && shop <= day) out[day] = shop;
  }
  return out;
}

/** Führt alle Quellen zusammen – gleiche Zutaten und kompatible Einheiten werden summiert, ohne Dubletten. */
export function requirementsFromSources(sources: IngredientSource[], opts: ChoiceOptions = {}): Requirement[] {
  const map = new Map<string, Requirement>();
  const per = new Map<string, Map<string, Qty>>();
  for (const src of sources) {
    for (const raw of src.ingredients) {
      const ing = shopIng(raw);
      const key = foodKeyOf(ing);
      const food = foodOfIng(ing);
      // Einkaufsauswahl: Küchenbasics nur, wenn ausdrücklich gewählt; abgewählte Zutaten nicht
      const basic = isKitchenBasic(key, food, ing.name, opts.basics);
      const want = !!opts.everything || wants(key, basic, src.shop);
      // Leitungswasser wird nie eingekauft (Mineralwasser ist ein normaler Artikel)
      if (!want && isTapWater(ing)) continue;
      let req = map.get(key);
      if (!req) {
        // „Feta laktosefrei“ ist ein eigener Artikel – nicht mit „Feta“ zusammenführen
        const name = food && !food.generic ? (food.claimed ? `${food.name} ${claimSuffix(food.claimed)}` : food.name) : ing.name;
        req = { key, name, food, qty: {}, amountMissing: false, usedIn: [], sources: [] };
        map.set(key, req);
      }
      const title = src.recipeTitle ?? src.label;
      if (!req.usedIn.includes(title)) req.usedIn.push(title);
      if (!req.sources!.some((x) => x.id === src.id))
        req.sources!.push({ id: src.id, kind: src.kind, label: src.label, people: src.people, eventId: src.eventId, recipeId: src.recipeId, recipeTitle: src.recipeTitle, day: src.day, prepDay: src.prepDay, shopDay: src.shopDay });
      if (!want) {
        if (basic) req.homeBasic = true;
        else req.skipped = true;
        continue;
      }
      req.wanted = true;
      if (ing.amount === undefined) {
        if (!noFixedAmount(ing.unit)) req.amountMissing = true;
        else req.toTaste = true;
        continue;
      }
      const b = toBase(ing.amount, ing.unit);
      if (b.dim === 'other') {
        const c = unitConversion(ing.unit as Unit, food, ing.unitSize);
        if (c) req.conv = { ...req.conv, [b.unit]: { value: c.value, base: c.base } };
      }
      addQty(req.qty, b.unit, b.value);
      if (!per.has(key)) per.set(key, new Map());
      const pq = per.get(key)!;
      if (!pq.has(src.id)) pq.set(src.id, {});
      addQty(pq.get(src.id)!, b.unit, b.value);
    }
  }
  for (const req of map.values()) {
    req.qty = normalizeQty(req.qty, req.food, req.conv);
    for (const ref of req.sources ?? []) {
      const q = per.get(req.key)?.get(ref.id);
      if (q) ref.qty = normalizeQty(q, req.food, req.conv);
    }
  }
  return [...map.values()];
}

/**
 * Wochenbedarf über alle Rezepte. `people` skaliert alle Mengen (Standard: eine Person).
 * Identische Zutaten und kompatible Einheiten werden zusammengeführt.
 */
export function requirements(plan: WeekPlan, recipes: Record<string, Recipe>, people = 1): Requirement[] {
  return requirementsFromSources(planSources(plan, recipes, people));
}

/** Quellen nach Person oder Ereignis filtern. */
export function filterSources(sources: IngredientSource[], f: { personId?: string; eventId?: string; kind?: IngredientSource['kind'] }): IngredientSource[] {
  return sources.filter(
    (s) => (!f.personId || s.people.includes(f.personId)) && (!f.eventId || s.eventId === f.eventId) && (!f.kind || s.kind === f.kind),
  );
}

/** Rechnet eine Menge in die Einheit `unit` um, sofern möglich. */
export function convert(value: number, from: string, to: string, food?: Food, conv: Record<string, { value: number; base: 'g' | 'ml' }> = {}): number | undefined {
  if (from === to) return value;
  // Gebinde/Küchenmaße über ihre bekannte Größe (eigene Angabe oder Lebensmittel) umrechnen
  const viaFrom = conv[from] ?? looseConv(from, food);
  if (viaFrom) return convert(value * viaFrom.value, viaFrom.base, to, food, {});
  const viaTo = conv[to] ?? looseConv(to, food);
  if (viaTo) {
    const inBase = convert(value, from, viaTo.base, food, {});
    return inBase === undefined ? undefined : inBase / viaTo.value;
  }
  if (from === 'Stück' && to === 'g' && food?.pieceG) return value * food.pieceG;
  if (from === 'g' && to === 'Stück' && food?.pieceG) return value / food.pieceG;
  if (from === 'ml' && to === 'g' && food?.density) return value * food.density;
  if (from === 'g' && to === 'ml' && food?.density) return value / food.density;
  return undefined;
}

function looseConv(unit: string, food?: Food) {
  if (['g', 'kg', 'ml', 'l', 'Stück'].includes(unit)) return undefined;
  const c = unitConversion(unit as Unit, food);
  return c && food?.unitG?.[unit as Unit] ? { value: c.value, base: c.base } : undefined;
}

export interface ShoppingLine {
  unit: string;
  need: number;
  have: number;
  toBuy: number;
  /** Kaufmenge, wenn Gebindegröße bekannt ist */
  buy?: number;
  packs?: number;
  pack?: PackSize;
  /** voraussichtlicher Rest nach der Woche (aus Packung oder Vorrat) */
  leftover: number;
}

/** Für welches Rezept an welchem Tag (eine Zeile der Rezeptzuordnung) */
export interface ItemUse {
  day?: number;
  recipeId?: string;
  title: string;
  kind: IngredientSource['kind'];
  /** Meal Prep: Kochtag und Einkaufstag */
  prepDay?: number;
  shopDay?: number;
  /** Menge in der Haupteinheit des Artikels */
  qty?: number;
  /** Teilmenge als Text: bei Stück nur die Zahl, sonst mit Einheit */
  text: string;
}

/** Einzelner Einkauf eines Artikels (bei Frischeinkäufen wird ein Artikel aufgeteilt) */
export interface ItemPart {
  /** Schlüssel für den Haken */
  key: string;
  sig: string;
  day: number;
  from: number;
  to: number;
  main: boolean;
  qty?: number;
  /** Menge dieses Einkaufs als Text */
  text: string;
  /** Meal-Prep-Tage, für die hier eingekauft wird */
  prep?: number[];
}

export interface ShoppingItem {
  key: string;
  name: string;
  aisle: Aisle;
  lines: ShoppingLine[];
  amountMissing: boolean;
  /** „nach Gefühl“ – keine Menge */
  toTaste?: boolean;
  usedIn: string[];
  /** Für welche Mahlzeiten/Ereignisse/Personen */
  sources: SourceRef[];
  /** Gewürze & Basics: nur „Vorrat prüfen“ */
  basic: boolean;
  /** in der Einkaufsauswahl abgewählt (diesmal zu Hause) */
  skipped?: boolean;
  /** Signatur des Kaufbedarfs – Haken bleibt erhalten, solange sie gleich bleibt */
  sig: string;
  needsPurchase: boolean;
  fromOpenPack: boolean;
  /** Rezeptzuordnung, chronologisch */
  uses: ItemUse[];
  /** Einkäufe (ein Eintrag = Wocheneinkauf; mehrere = aufgeteilt) */
  parts: ItemPart[];
  fresh?: FreshClass;
  /** kurzer Kaufhinweis (z. B. „Am Mi. frisch kaufen“) */
  hint?: string;
  /** Meal Prep: „Meal Prep: So. · Einkauf: Sa.“ (einmal je Artikel) */
  prepHint?: string;
  /** ausführlichere Hinweise für die aufgeklappte Ansicht */
  notes: string[];
  /** eigene Artikel, die in diesem Eintrag enthalten sind */
  manual: ShopItem[];
}

export function effectivePack(key: string, food: Food | undefined, packs: Record<string, PackSize | null>): PackSize | undefined {
  if (key in packs) return packs[key] ?? undefined;
  return food?.pack;
}

/** Teilmenge: bei Stück nur die Zahl („3“), sonst mit Einheit („200 g“) */
export const partQtyText = (v: number, unit: string) => (unit === 'Stück' ? fmtNum(Math.round(v * 10) / 10, 1) : fmtQty(v, unit));

/** Einkaufstage als Tage relativ zur Woche (auch Folgewoche: +7) */
const shopCandidates = (shopDays: number[]) => [...new Set(shopDays.flatMap((d) => [d, d + 7]))].sort((a, b) => a - b);

/**
 * Tag des Wocheneinkaufs: der erste Einkaufstag (ab heute), der noch vor der ersten Zubereitung liegt –
 * gibt es keinen, wird spätestens vor der ersten Zubereitung bzw. sofort (heute) eingekauft.
 */
export function mainShopDay(sources: IngredientSource[], shopDay?: number, opts: { shopDays?: number[]; today?: number } = {}): number {
  const days = sources.map((s) => s.shopDay ?? s.day).filter((d): d is number => d !== undefined);
  const first = days.length ? Math.min(...days) : 0;
  const sd = opts.shopDays?.length ? opts.shopDays : shopDay !== undefined ? [shopDay] : [];
  const today = opts.today;
  if (!sd.length) {
    const m = Math.min(0, first);
    return today === undefined ? m : Math.max(today, m);
  }
  const ok = shopCandidates(sd).filter((c) => (today === undefined || c >= today) && c <= Math.max(first, today ?? first));
  if (ok.length) return ok[0];
  return today === undefined ? first : Math.max(today, Math.min(first, 13));
}

export const manualKey = (name: string) => foodKeyOf({ foodId: matchFood(name)?.id, name });

export interface ShoppingOptions {
  shopDay?: number;
  histamine?: boolean;
  /** eigene Artikel (bereits auf die Woche gefiltert) */
  manual?: ShopItem[];
  /** wie lange vorgekochte Portionen im Kühlschrank bleiben dürfen (Tage nach dem Kochtag) */
  keepDays?: number;
  basics?: Record<string, boolean>;
  everything?: boolean;
  /** Meine Einkaufstage (0 = Mo …) – frische Zutaten werden am letzten passenden Einkaufstag vor der Zubereitung eingeplant */
  shopDays?: number[];
  /** heutiger Tag, wenn die aktuelle Woche angezeigt wird: kein Einkauf in der Vergangenheit */
  today?: number;
}

function qtyIn(q: Qty, unit: string, food?: Food, conv?: Requirement['conv']): number | undefined {
  let sum = 0;
  for (const [u, v] of Object.entries(q)) {
    const c = convert(v, u, unit, food, conv);
    if (c === undefined) return undefined;
    sum += c;
  }
  return sum;
}

export function buildShoppingList(
  plan: WeekPlan | undefined,
  recipes: Record<string, Recipe>,
  pantry: PantryItem[],
  packs: Record<string, PackSize | null>,
  people = 1,
  sources?: IngredientSource[],
  opts: ShoppingOptions = {},
): ShoppingItem[] {
  const manualAll = (opts.manual ?? []).filter((m) => !m.recipe);
  if (!plan && !sources && !manualAll.length) return [];
  const srcs = sources ?? (plan ? planSources(plan, recipes, people) : []);
  const reqs = requirementsFromSources(srcs, opts);
  const mainDay = mainShopDay(srcs, opts.shopDay, { shopDays: opts.shopDays, today: opts.today });
  const shopDays = opts.shopDays?.length ? shopCandidates(opts.shopDays) : undefined;
  const histamine = !!opts.histamine;
  // eigene Artikel nach Lebensmittel bzw. Namen gruppieren (gleiche Artikel werden zusammengeführt)
  const manualBy = new Map<string, ShopItem[]>();
  for (const m of manualAll) {
    const k = manualKey(m.name);
    manualBy.set(k, [...(manualBy.get(k) ?? []), m]);
  }
  for (const [k, ms] of manualBy) {
    if (reqs.some((r) => r.key === k)) continue;
    const food = foodOfKey(k);
    reqs.push({ key: k, name: ms[0].name.trim(), food, qty: {}, amountMissing: false, usedIn: [], sources: [] });
  }
  const items: ShoppingItem[] = [];
  for (const req of reqs) {
    const food = req.food;
    const manual = manualBy.get(req.key) ?? [];
    const onlyManual = !req.sources?.length;
    // Küchenbasic ohne ausdrückliche Auswahl: nur „Vorrat prüfen“, nie automatisch kaufen
    const basic = !onlyManual && !req.wanted && !!req.homeBasic;
    // für alle Rezepte abgewählt: diesmal zu Hause
    const skipped = !onlyManual && !req.wanted && !req.homeBasic && !manual.length;
    // Vorrat in die Einheiten des Bedarfs umrechnen (gilt nur für den Rezeptbedarf)
    const pantryForKey = onlyManual ? [] : pantry.filter((p) => p.foodKey === req.key);
    const haveQty: Qty = {};
    for (const p of pantryForKey) {
      const b = toBase(p.amount, p.unit);
      addQty(haveQty, b.unit, b.value);
    }
    const lines: ShoppingLine[] = [];
    const remainingHave: Qty = { ...haveQty };
    for (const [unit, need] of Object.entries(req.qty)) {
      let have = 0;
      for (const [hu, hv] of Object.entries(remainingHave)) {
        const conv = convert(hv, hu, unit, food, req.conv);
        if (conv === undefined || conv <= 0) continue;
        const take = Math.min(conv, need - have);
        if (take <= 0) continue;
        have += take;
        const back = convert(take, unit, hu, food, req.conv) ?? take;
        remainingHave[hu] = hv - back;
      }
      lines.push({ unit, need, have, toBuy: Math.max(0, need - have), leftover: 0 });
    }
    // eigene Mengen kommen zum Kaufbedarf hinzu (Vorrat wird dafür nicht angerechnet)
    const manualQty = new Map<string, { v: number; unit: string }>();
    for (const m of manual) {
      if (m.amount === undefined || !(m.amount > 0)) continue;
      const b = toBase(m.amount, m.unit ?? 'Stück');
      let line = lines.find((l) => convert(1, b.unit, l.unit, food, req.conv) !== undefined);
      if (!line) {
        line = { unit: b.unit, need: 0, have: 0, toBuy: 0, leftover: 0 };
        lines.push(line);
      }
      const v = convert(b.value, b.unit, line.unit, food, req.conv) ?? b.value;
      line.need += v;
      line.toBuy += v;
      manualQty.set(m.id, { v, unit: line.unit });
    }
    for (const line of lines) {
      const pack = onlyManual ? undefined : effectivePack(req.key, food, packs);
      if (pack && line.toBuy > 1e-6) {
        const pb = toBase(pack.amount, pack.unit);
        const packInUnit = convert(pb.value, pb.unit, line.unit, food);
        if (packInUnit && packInUnit > 0) {
          const n = Math.ceil(line.toBuy / packInUnit - 1e-6);
          line.packs = n;
          line.pack = pack;
          line.buy = n * packInUnit;
          line.leftover = line.buy - line.toBuy;
        }
      }
    }
    // nicht benötigter Vorrat (z. B. geöffnete Packung) bleibt ebenfalls übrig
    for (const [hu, hv] of Object.entries(remainingHave)) {
      if (hv <= 1e-6) continue;
      const line = lines.find((l) => convert(1, hu, l.unit, food) !== undefined);
      if (line) line.leftover += convert(hv, hu, line.unit, food) ?? 0;
    }
    // „nach Gefühl“ ohne Vorrat: auf die Liste – ohne erfundene Menge
    const needsPurchase = onlyManual || (!basic && lines.some((l) => l.toBuy > 1e-6)) || (req.amountMissing && !basic) || (!!req.toTaste && !basic && !lines.length && !pantryForKey.length);
    const sig = basic
      ? 'basic'
      : (onlyManual ? 'm|' : '') + lines.map((l) => `${l.unit}:${Math.round(l.toBuy * 10) / 10}`).join('|') + (req.amountMissing ? '|?' : '');

    // Rezeptzuordnung: je Tag und Rezept eine Zeile, chronologisch
    const unit = lines[0]?.unit;
    const useMap = new Map<string, ItemUse & { q?: Qty; missing?: boolean }>();
    for (const ref of req.sources ?? []) {
      const title = ref.recipeTitle ?? ref.label;
      const id = `${ref.day ?? ''}|${ref.recipeId ?? title}|${ref.prepDay ?? ''}`;
      const u = useMap.get(id) ?? { day: ref.day, recipeId: ref.recipeId, title, kind: ref.kind, prepDay: ref.prepDay, shopDay: ref.shopDay, text: '', q: {} };
      if (ref.qty) for (const [k, v] of Object.entries(ref.qty)) addQty(u.q!, k, v);
      else u.missing = true;
      useMap.set(id, u);
    }
    const uses: ItemUse[] = [...useMap.values()]
      .map(({ q, missing, ...u }) => {
        const qty = unit && q && Object.keys(q).length ? qtyIn(q, unit, food, req.conv) : undefined;
        const text = basic ? '' : qty !== undefined && unit ? partQtyText(qty, unit) : Object.entries(q ?? {}).map(([k, v]) => partQtyText(v, k)).join(' + ');
        return { ...u, qty: missing ? undefined : qty, text };
      })
      .sort((a, b) => (a.day ?? 99) - (b.day ?? 99) || a.title.localeCompare(b.title, 'de'));

    // Einkaufstage: Vorrat deckt die frühesten Verwendungen, der Rest wird nach Frische geplant
    const fresh = basic ? undefined : freshClass(food, req.name);
    let parts: ItemPart[] = [];
    let hint: string | undefined;
    let prepHint: string | undefined;
    const prepNotes: string[] = [];
    if (needsPurchase) {
      let have = lines[0]?.have ?? 0;
      const freshUses: { day: number; qty?: number }[] = [];
      const fixed: (Trip & { prep?: number[] })[] = [];
      const addFixed = (day: number, qty: number | undefined, prep?: number) => {
        const t = fixed.find((x) => x.day === day);
        if (t) {
          t.qty = t.qty !== undefined && qty !== undefined ? t.qty + qty : undefined;
          if (prep !== undefined && !t.prep!.includes(prep)) t.prep!.push(prep);
        } else fixed.push({ day, from: day, to: day, qty, main: false, prep: prep !== undefined ? [prep] : [] });
      };
      // Meal Prep: gekauft wird vor dem Kochtag; empfindliche Ware ggf. am Kochtag selbst
      const L = fresh ? leadDays(fresh, histamine) : Infinity;
      const prepPairs = new Map<number, { shop: number; buy: number }>();
      const byCook = [...uses].sort((a, b) => (a.prepDay ?? a.day ?? 99) - (b.prepDay ?? b.day ?? 99));
      for (const u of byCook) {
        let q = u.qty;
        if (q !== undefined) {
          const take = Math.min(have, q);
          have -= take;
          q -= take;
          if (q <= 1e-6) continue;
        }
        if (u.prepDay !== undefined) {
          const shop = u.shopDay ?? u.prepDay - 1;
          const buy = u.prepDay - shop > L ? u.prepDay : shop;
          prepPairs.set(u.prepDay, { shop, buy });
          addFixed(buy, q, u.prepDay);
        } else freshUses.push({ day: u.day ?? mainDay, qty: q });
      }
      for (const m of manual) {
        const q = manualQty.get(m.id);
        const inUnit = q && q.unit === unit ? q.v : undefined;
        if (m.day !== undefined && m.day !== mainDay) addFixed(m.day, inUnit);
        else freshUses.push({ day: mainDay, qty: m.amount === undefined ? undefined : inUnit });
      }
      const planned = freshUses.length ? planTrips(freshUses, fresh, mainDay, histamine, shopDays) : [];
      let trips: (Trip & { prep?: number[] })[] = planned.map((t) => ({ ...t }));
      for (const t of fixed) {
        const same = trips.find((x) => x.day === t.day);
        if (same) {
          same.qty = same.qty !== undefined && t.qty !== undefined ? same.qty + t.qty : undefined;
          same.prep = [...(same.prep ?? []), ...(t.prep ?? [])];
        } else trips.push(t);
      }
      trips = trips.sort((a, b) => a.day - b.day);
      if (!trips.length) trips = [{ day: mainDay, from: mainDay, to: mainDay, main: true }];
      const fmt = (q: number) => (unit ? partQtyText(q, unit) : fmtNum(q, 1));
      const split = trips.length > 1;
      parts = trips.map((t) => ({
        key: split ? `${req.key}@${t.day}` : req.key,
        sig: split ? `${sig}@${t.day}:${t.qty === undefined ? '?' : Math.round(t.qty * 10) / 10}` : sig,
        day: t.day,
        from: t.from,
        to: t.to,
        main: t.day === mainDay,
        qty: t.qty,
        text: t.qty !== undefined && unit ? fmtQty(t.qty, unit) : '',
        prep: t.prep?.length ? [...new Set(t.prep)].sort((a, b) => a - b) : undefined,
      }));
      // Kaufhinweis für frisch gekochte Mahlzeiten (Meal Prep hat einen eigenen Hinweis)
      const nonPrep = planned.length + fixed.filter((t) => !t.prep?.length).length;
      if (nonPrep) {
        const pt = trips.filter((t) => !t.prep?.length || planned.some((x) => x.day === t.day));
        hint = buyHint(pt.length ? pt : trips, fresh, fmt);
        if (!hint && pt.length === 1 && pt[0].day !== mainDay) hint = `Am ${dayLabel(pt[0].day)} kaufen`;
      }
      if (prepPairs.size) {
        prepHint = [...prepPairs.entries()]
          .sort((a, b) => a[0] - b[0])
          .map(([cook, p]) => `Meal Prep: ${dayLabel(cook)} · ${p.buy === cook ? `am ${dayLabel(cook)} frisch kaufen` : `Einkauf: ${dayLabel(p.buy)}`}`)
          .join('; ');
        for (const [cook, p] of prepPairs) {
          if (p.buy === cook && p.shop !== cook)
            prepNotes.push(
              `Fürs Meal Prep am ${dayLabel(cook)} frisch am selben Tag kaufen – oder tiefgekühlt schon am ${dayLabel(p.shop)} kaufen und im Kühlschrank auftauen.`,
            );
        }
        if (histamine && (fresh === 'fish' || fresh === 'mince' || fresh === 'meat'))
          prepNotes.push('Histamin: Fisch- und Fleischgerichte möglichst nicht auf Vorrat kochen – lieber später frisch zubereiten oder direkt nach dem Abkühlen einfrieren.');
      }
    }
    // Lagerung vorgekochter Portionen bis zum Verzehr
    const keep = opts.keepDays ?? (histamine ? 1 : 2);
    for (const u of uses) {
      if (u.prepDay === undefined || u.day === undefined || u.day - u.prepDay <= keep) continue;
      const n = `Meal Prep ${dayLabel(u.prepDay)}: ${u.title} für ${dayLabel(u.day)} nach dem Abkühlen einfrieren – länger als ${keep === 1 ? 'einen Tag' : `${keep} Tage`} im Kühlschrank ist nicht sicher genug.`;
      if (!prepNotes.includes(n)) prepNotes.push(n);
    }
    const firstAisle = manual.find((m) => isAisle(m.aisle))?.aisle;
    items.push({
      key: req.key,
      name: req.name,
      aisle: (onlyManual && isAisle(firstAisle) ? firstAisle : food?.aisle) ?? (isAisle(firstAisle) ? firstAisle : 'Sonstiges'),
      lines,
      amountMissing: req.amountMissing,
      toTaste: req.toTaste || undefined,
      usedIn: req.usedIn,
      sources: req.sources ?? [],
      basic,
      skipped: skipped || undefined,
      sig,
      needsPurchase,
      fromOpenPack: pantryForKey.some((p) => p.opened),
      uses,
      parts,
      fresh,
      hint,
      prepHint,
      notes: needsPurchase ? [...prepNotes, ...freshNotes(fresh, histamine)] : prepNotes,
      manual,
    });
  }
  return items.sort(
    (a, b) => AISLES.indexOf(a.aisle) - AISLES.indexOf(b.aisle) || a.name.localeCompare(b.name, 'de'),
  );
}

export const fmtLine = (v: number, unit: string) => fmtQty(v, unit);

export interface LeftoverHint {
  key: string;
  name: string;
  text: string;
  recipes: { id: string; title: string; uses: string }[];
}

/** Reste aus Packungen/Vorrat und passende Rezepte dafür. */
export function leftoverHints(items: ShoppingItem[], recipes: Recipe[], plannedIds: Set<string>): LeftoverHint[] {
  const hints: LeftoverHint[] = [];
  for (const it of items) {
    if (it.basic) continue;
    for (const l of it.lines) {
      const significant = l.unit === 'Stück' ? l.leftover >= 1 : l.leftover >= 30;
      if (!significant) continue;
      const food = foodOfKey(it.key);
      const matches: { id: string; title: string; uses: string; score: number }[] = [];
      for (const r of recipes) {
        const ing = r.ingredients.find((i) => foodKeyOf(i) === it.key && i.amount !== undefined);
        if (!ing) continue;
        const b = toBase(ing.amount!, ing.unit);
        const inUnit = convert(b.value, b.unit, l.unit, food);
        if (inUnit === undefined) continue;
        const perServing = inUnit / Math.max(1, r.servings);
        // passt, wenn das ganze Rezept oder mind. eine Portion in den Rest passt
        const fitsWhole = inUnit <= l.leftover * 1.15;
        const fitsPortion = perServing <= l.leftover * 1.15;
        if (!fitsPortion) continue;
        const score = (fitsWhole ? 2 : 1) + (plannedIds.has(r.id) ? 0 : 0.5) + inUnit / l.leftover / 10;
        matches.push({
          id: r.id,
          title: r.title,
          uses: fitsWhole ? `${fmtQty(inUnit, l.unit)} fürs ganze Rezept` : `${fmtQty(perServing, l.unit)} pro Portion`,
          score,
        });
      }
      matches.sort((a, b) => b.score - a.score);
      const bought = l.buy !== undefined ? `Du kaufst ${fmtQty(l.buy, l.unit)} ${it.name}` : `Du hast ${fmtQty(l.have, l.unit)} ${it.name}`;
      hints.push({
        key: it.key,
        name: it.name,
        text: `${bought} und brauchst ${fmtQty(l.need, l.unit)}. Für die übrigen ${fmtQty(l.leftover, l.unit)} ${matches.length ? 'passen diese Rezepte:' : 'gibt es noch kein passendes Rezept.'}`,
        recipes: matches.slice(0, 3).map(({ id, title, uses }) => ({ id, title, uses })),
      });
    }
  }
  return hints;
}

/** Menge einer Einkaufszeile als Text, z. B. „350 g“ oder „4 Stück + 100 g“. */
export function itemQtyText(it: ShoppingItem, mode: 'need' | 'toBuy' | 'buy' = 'toBuy'): string {
  const parts = it.lines
    .map((l) => {
      const v = mode === 'need' ? l.need : mode === 'buy' ? (l.buy ?? l.toBuy) : l.toBuy;
      return v > 1e-6 ? fmtQty(v, l.unit) : '';
    })
    .filter(Boolean);
  if (it.amountMissing) parts.push('Menge offen');
  else if (it.toTaste && !parts.length) parts.push(TO_TASTE);
  return parts.join(' + ');
}

/**
 * Bring!-Export als kopierbarer Text: eine Zutat mit Gesamtmenge pro Zeile, ohne Duplikate.
 * Gewürze/Basics und bereits vorrätige Zutaten werden weggelassen. Keine direkte Synchronisierung.
 */
export function bringExportText(items: ShoppingItem[], opts: { rounded?: boolean; skip?: Set<string> } = {}): string {
  const seen = new Set<string>();
  const lines: string[] = [];
  for (const it of items) {
    if (it.basic || !it.needsPurchase || opts.skip?.has(it.key)) continue;
    const name = it.name.replace(/\s*\(.*?\)\s*/g, ' ').trim();
    const id = name.toLowerCase();
    if (seen.has(id)) continue;
    seen.add(id);
    const qty = itemQtyText(it, opts.rounded ? 'buy' : 'toBuy');
    lines.push(qty ? `${name} ${qty}` : name);
  }
  return lines.join('\n');
}

/** Verzehrtag einer Verwendung; bei Meal Prep genügt der Wochentag (der Meal-Prep-Hinweis nennt den Bezug) */
export const useDayLabel = (u: ItemUse) => (u.day === undefined ? '' : u.prepDay !== undefined && u.day > 6 ? `${['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'][u.day % 7]}.` : dayLabel(u.day));

/** Rezeptzuordnung als Text: „Für Mo. · Nudelsalat (3), Mi. · Bowl (2)“ */
export function usesText(uses: ItemUse[]): string {
  if (!uses.length) return '';
  return (
    'Für ' +
    uses.map((u) => `${u.day !== undefined ? `${useDayLabel(u)} · ` : ''}${u.title}${u.text ? ` (${u.text})` : ''}`).join(', ')
  );
}

/** Überschrift eines Einkaufstags: „Montag – Wocheneinkauf“, „Mittwoch – Frischeinkauf“ */
const LONG = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];
export const longDay = (d: number) => (d < 0 ? `${LONG[(d + 7) % 7]} (Vorwoche)` : d > 6 ? `${LONG[d % 7]} (Folgewoche)` : LONG[d]);
export function tripTitle(day: number, main: boolean, fresh: boolean): string {
  return `${longDay(day)} – ${main ? 'Wocheneinkauf' : fresh ? 'Frischeinkauf' : 'Einkauf'}`;
}

/** Einkäufe nach Tag gruppiert (Ansicht „Nach Einkaufstag“) – jeder Teil-Einkauf genau einmal. */
export function groupByTrip(items: ShoppingItem[]): { day: number; title: string; sub?: string; prep: number[]; rows: { it: ShoppingItem; part: ItemPart }[] }[] {
  const map = new Map<number, { it: ShoppingItem; part: ItemPart }[]>();
  for (const it of items) for (const part of it.parts) map.set(part.day, [...(map.get(part.day) ?? []), { it, part }]);
  return [...map.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([day, rows]) => {
      const main = rows.some((r) => r.part.main);
      const fresh = rows.some((r) => r.it.fresh && r.it.fresh !== 'stable' && r.it.fresh !== 'frozen');
      const prep = [...new Set(rows.flatMap((r) => r.part.prep ?? []))].sort((a, b) => a - b);
      return {
        day,
        // Einkauf fürs Meal Prep ist der große Wocheneinkauf
        title: tripTitle(day, main || prep.length > 0, fresh),
        prep,
        sub: prep.length ? `Für das Meal Prep am ${prep.map(longDay).join(' und ')}` : undefined,
        rows: rows.sort((a, b) => AISLES.indexOf(a.it.aisle) - AISLES.indexOf(b.it.aisle) || a.it.name.localeCompare(b.it.name, 'de')),
      };
    });
}
