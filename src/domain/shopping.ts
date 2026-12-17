import { AISLES, Aisle, FOOD_BY_ID, Food, foodKeyOf } from './foods';
import { toBase, fmtQty, unitConversion } from './units';
import { Ingredient, PackSize, PantryItem, Recipe, Unit, WeekPlan } from './types';

/** Menge als Summe je Basiseinheit: { g: 300, Stück: 2 } */
export type Qty = Record<string, number>;

export interface Requirement {
  key: string;
  name: string;
  food?: Food;
  qty: Qty;
  amountMissing: boolean;
  usedIn: string[];
  sources?: SourceRef[];
  /** bekannte Umrechnungen für Gebinde-/Küchenmaße (z. B. Päckchen → 15 g) */
  conv?: Record<string, { value: number; base: 'g' | 'ml' }>;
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
}

export interface SourceRef {
  id: string;
  kind: IngredientSource['kind'];
  label: string;
  people: string[];
  eventId?: string;
}

/** Quellen aus einem Wochenplan (Standard: proportionale Portionen; Chargen einmal mit voller Kochmenge). */
export function planSources(plan: WeekPlan, recipes: Record<string, Recipe>, people = 1): IngredientSource[] {
  const out: IngredientSource[] = [];
  const batchIds = new Set(plan.batches.map((b) => b.id));
  const DAY = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
  const SL: Record<string, string> = { breakfast: 'Frühstück', lunch: 'Mittagessen', dinner: 'Abendessen', snack: 'Snack' };
  for (const e of plan.entries) {
    if (e.batchId && batchIds.has(e.batchId)) continue;
    const r = recipes[e.recipeId];
    if (!r) continue;
    const k = (e.servings * Math.max(1, people)) / Math.max(1, r.servings);
    out.push({
      id: e.id,
      kind: 'meal',
      label: `${DAY[e.day]} · ${SL[e.slot]} · ${r.title}`,
      recipeTitle: r.title,
      ingredients: r.ingredients.map((i) => ({ ...i, amount: i.amount === undefined ? undefined : i.amount * k })),
      people: e.people?.length ? e.people : ['me'],
    });
  }
  for (const b of plan.batches) {
    const r = recipes[b.recipeId];
    if (!r) continue;
    const k = (b.totalServings * Math.max(1, people)) / Math.max(1, r.servings);
    const ppl = [...new Set(plan.entries.filter((e) => e.batchId === b.id).flatMap((e) => (e.people?.length ? e.people : ['me'])))];
    out.push({
      id: b.id,
      kind: 'batch',
      label: `Meal Prep · ${r.title}`,
      recipeTitle: r.title,
      ingredients: r.ingredients.map((i) => ({ ...i, amount: i.amount === undefined ? undefined : i.amount * k })),
      people: ppl.length ? ppl : ['me'],
    });
  }
  return out;
}

/** Führt alle Quellen zusammen – gleiche Zutaten und kompatible Einheiten werden summiert, ohne Dubletten. */
export function requirementsFromSources(sources: IngredientSource[]): Requirement[] {
  const map = new Map<string, Requirement>();
  for (const src of sources) {
    for (const ing of src.ingredients) {
      if (ing.foodId === 'wasser') continue;
      const key = foodKeyOf(ing);
      const food = ing.foodId ? FOOD_BY_ID[ing.foodId] : undefined;
      let req = map.get(key);
      if (!req) {
        req = { key, name: food && !food.generic ? food.name : ing.name, food, qty: {}, amountMissing: false, usedIn: [], sources: [] };
        map.set(key, req);
      }
      const title = src.recipeTitle ?? src.label;
      if (!req.usedIn.includes(title)) req.usedIn.push(title);
      if (!req.sources!.some((x) => x.id === src.id)) req.sources!.push({ id: src.id, kind: src.kind, label: src.label, people: src.people, eventId: src.eventId });
      if (ing.amount === undefined) {
        req.amountMissing = true;
        continue;
      }
      const b = toBase(ing.amount, ing.unit);
      if (b.dim === 'other') {
        const c = unitConversion(ing.unit as Unit, food, ing.unitSize);
        if (c) req.conv = { ...req.conv, [b.unit]: { value: c.value, base: c.base } };
      }
      addQty(req.qty, b.unit, b.value);
    }
  }
  for (const req of map.values()) req.qty = normalizeQty(req.qty, req.food, req.conv);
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

export interface ShoppingItem {
  key: string;
  name: string;
  aisle: Aisle;
  lines: ShoppingLine[];
  amountMissing: boolean;
  usedIn: string[];
  /** Für welche Mahlzeiten/Ereignisse/Personen */
  sources: SourceRef[];
  /** Gewürze & Basics: nur „Vorrat prüfen“ */
  basic: boolean;
  /** Signatur des Kaufbedarfs – Haken bleibt erhalten, solange sie gleich bleibt */
  sig: string;
  needsPurchase: boolean;
  fromOpenPack: boolean;
}

export function effectivePack(key: string, food: Food | undefined, packs: Record<string, PackSize | null>): PackSize | undefined {
  if (key in packs) return packs[key] ?? undefined;
  return food?.pack;
}

export function buildShoppingList(
  plan: WeekPlan | undefined,
  recipes: Record<string, Recipe>,
  pantry: PantryItem[],
  packs: Record<string, PackSize | null>,
  people = 1,
  sources?: IngredientSource[],
): ShoppingItem[] {
  if (!plan && !sources) return [];
  const reqs = sources ? requirementsFromSources(sources) : requirements(plan!, recipes, people);
  const items: ShoppingItem[] = [];
  for (const req of reqs) {
    const food = req.food;
    const basic = food?.kind === 'spice' && !food.pieceG;
    // Vorrat in die Einheiten des Bedarfs umrechnen
    const pantryForKey = pantry.filter((p) => p.foodKey === req.key);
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
      const toBuy = Math.max(0, need - have);
      const line: ShoppingLine = { unit, need, have, toBuy, leftover: 0 };
      const pack = effectivePack(req.key, food, packs);
      if (pack && toBuy > 1e-6) {
        const pb = toBase(pack.amount, pack.unit);
        const packInUnit = convert(pb.value, pb.unit, unit, food);
        if (packInUnit && packInUnit > 0) {
          const n = Math.ceil(toBuy / packInUnit - 1e-6);
          line.packs = n;
          line.pack = pack;
          line.buy = n * packInUnit;
          line.leftover = line.buy - toBuy;
        }
      }
      lines.push(line);
    }
    // nicht benötigter Vorrat (z. B. geöffnete Packung) bleibt ebenfalls übrig
    for (const [hu, hv] of Object.entries(remainingHave)) {
      if (hv <= 1e-6) continue;
      const line = lines.find((l) => convert(1, hu, l.unit, food) !== undefined);
      if (line) line.leftover += convert(hv, hu, line.unit, food) ?? 0;
    }
    const needsPurchase = !basic && lines.some((l) => l.toBuy > 1e-6);
    const sig = basic
      ? 'basic'
      : lines.map((l) => `${l.unit}:${Math.round(l.toBuy * 10) / 10}`).join('|') + (req.amountMissing ? '|?' : '');
    items.push({
      key: req.key,
      name: req.name,
      aisle: food?.aisle ?? 'Sonstiges',
      lines,
      amountMissing: req.amountMissing,
      usedIn: req.usedIn,
      sources: req.sources ?? [],
      basic,
      sig,
      needsPurchase: needsPurchase || (req.amountMissing && !basic),
      fromOpenPack: pantryForKey.some((p) => p.opened),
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
      const food = FOOD_BY_ID[it.key];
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
