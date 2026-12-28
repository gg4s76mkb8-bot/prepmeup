import { FOOD_BY_ID, Micro, foodOfIng } from './foods';
import { MICRO_KEYS, MICRO_ZERO, MicroKey, Micros, micros100 } from './micros';
import { gramsOf, midAmount, noFixedAmount } from './units';
import { Ingredient, Recipe } from './types';

/**
 * Nährwerte. Berechnung je Zutat: Menge in g ÷ 100 × Nährwert je 100 g.
 * Rezept: Summe über alle Zutaten, geteilt durch die Portionen.
 * Gemüse und Obst werden separat in essbaren Gramm gezählt.
 */
export interface Nutr {
  protein: number;
  kcal: number;
  fat: number;
  carbs: number;
  fiber: number;
  /** g anrechenbares Gemüse (inkl. Hülsenfrüchte; ohne Kartoffeln, Obst, Getreide) */
  veg: number;
  /** g Obst */
  fruit: number;
}
export type NutrKey = keyof Nutr;
export const NUTR_KEYS: NutrKey[] = ['protein', 'kcal', 'fat', 'carbs', 'fiber', 'veg', 'fruit'];
export const ZERO: Nutr = { protein: 0, kcal: 0, fat: 0, carbs: 0, fiber: 0, veg: 0, fruit: 0 };
export const add = (a: Nutr, b: Nutr): Nutr => ({
  protein: a.protein + b.protein,
  kcal: a.kcal + b.kcal,
  fat: a.fat + b.fat,
  carbs: a.carbs + b.carbs,
  fiber: a.fiber + b.fiber,
  veg: a.veg + b.veg,
  fruit: a.fruit + b.fruit,
});
export const scale = (a: Nutr, k: number): Nutr => ({
  protein: a.protein * k,
  kcal: a.kcal * k,
  fat: a.fat * k,
  carbs: a.carbs * k,
  fiber: a.fiber * k,
  veg: a.veg * k,
  fruit: a.fruit * k,
});

export type MissingReason = 'Menge fehlt' | 'nach Gefühl' | 'Nährwert fehlt' | 'Gewicht pro Stück fehlt' | 'Dichte fehlt' | 'Gewicht je Einheit fehlt';

export interface IngredientNutr {
  nutr: Nutr;
  grams?: number;
  missing?: MissingReason;
  /** Nährwerte, die für diese Zutat unbekannt sind (nicht 0!) */
  unknown: NutrKey[];
  estimated: boolean;
  corrected: boolean;
  micro: Micro[];
}

/** Zählt eine Zutat als Gemüse? Kartoffeln, Obst und Getreide nicht. */
export const countsAsVeg = (foodId?: string) => {
  const k = foodId ? FOOD_BY_ID[foodId]?.kind : undefined;
  return k === 'veg' || k === 'legume';
};

export function ingredientNutrition(ing: Ingredient): IngredientNutr {
  // inkl. Kennzeichnung im Namen: „Veganer Feta“ übernimmt keine Nährwerte von Feta
  const food = foodOfIng(ing);
  const unk = food?.unknownMacros ?? [];
  const protein100 = ing.proteinPer100 ?? (unk.includes('protein') ? undefined : food?.protein);
  const kcal100 = ing.kcalPer100 ?? (unk.includes('kcal') ? undefined : food?.kcal);
  const corrected = ing.proteinPer100 !== undefined || ing.kcalPer100 !== undefined;
  const micro = food?.micro ?? [];
  const all: NutrKey[] = [...NUTR_KEYS];
  // „nach Gefühl“: bewusst ohne Menge – nicht quantifiziert. Gewürze, Salz, Kräuter und Wasser sind vernachlässigbar
  // (Summe nur geschätzt); bei energiereichen Zutaten (z. B. Öl, Käse) ist die Summe unvollständig – nie eine erfundene Menge.
  if (noFixedAmount(ing.unit)) {
    const negligible = !food || food.kind === 'spice' || food.id === 'wasser' || (kcal100 ?? 0) < 60;
    if (negligible && (food || !ing.name.trim() || /salz|pfeffer|kräuter|gewürz/i.test(ing.name))) return { nutr: ZERO, unknown: [], estimated: true, corrected, micro };
    return { nutr: ZERO, missing: 'nach Gefühl', unknown: all, estimated: true, corrected, micro };
  }
  if (ing.amount === undefined) return { nutr: ZERO, missing: 'Menge fehlt', unknown: all, estimated: false, corrected, micro };
  // Spanne („2–3 EL“): Mittelwert, als geschätzt gekennzeichnet
  const g = gramsOf(midAmount(ing.amount, ing.rangeMin), ing.unit, food, ing.unitSize);
  if (g.grams === undefined) {
    const missing: MissingReason = !food ? 'Nährwert fehlt' : g.noDensity ? 'Dichte fehlt' : g.unknownUnit ? 'Gewicht je Einheit fehlt' : 'Gewicht pro Stück fehlt';
    return { nutr: ZERO, missing, unknown: all, estimated: g.estimated, corrected, micro };
  }
  if (protein100 === undefined)
    return { nutr: ZERO, grams: g.grams, missing: 'Nährwert fehlt', unknown: all, estimated: g.estimated, corrected, micro };
  const k = g.grams / 100;
  const kind = food?.kind;
  const unknown: NutrKey[] = [];
  if (kcal100 === undefined) unknown.push('kcal');
  if (!food) unknown.push('fat', 'carbs', 'fiber', 'veg', 'fruit');
  else for (const u of unk) if (u !== 'protein' && u !== 'kcal') unknown.push(u);
  return {
    nutr: {
      protein: protein100 * k,
      kcal: (kcal100 ?? 0) * k,
      fat: (food?.fat ?? 0) * k,
      carbs: (food?.carbs ?? 0) * k,
      fiber: (food?.fiber ?? 0) * k,
      veg: kind === 'veg' || kind === 'legume' ? g.grams : 0,
      fruit: kind === 'fruit' ? g.grams : 0,
    },
    grams: g.grams,
    unknown,
    estimated: g.estimated || !!ing.rangeMin,
    corrected,
    micro,
  };
}

export interface RecipeNutr {
  total: Nutr;
  perServing: Nutr;
  /** Zutaten ohne berechenbare Werte */
  missing: { name: string; reason: string }[];
  /** Nährwerte, die mindestens eine Zutat nicht liefert – Summe ist dann ein Mindestwert */
  unknown: NutrKey[];
  /** Mindestens ein Wert beruht auf einer Schätzung (EL/TL/Stück) */
  estimated: boolean;
  /** Proteinwert pro Portion wurde manuell gesetzt */
  manualProtein: boolean;
  /** Bilanz vorläufig, weil Werte fehlen */
  provisional: boolean;
  micro: Micro[];
  /** Werte laut Rezeptvorlage (Berechnung aus den Zutaten unvollständig, Zutaten seit dem Import unverändert) */
  fromSource: NutrKey[];
}

/** Fingerabdruck der Zutaten: Nährwerte laut Vorlage gelten nur, solange er gleich bleibt. */
export const ingredientBasis = (ings: Pick<Ingredient, 'name' | 'amount' | 'unit' | 'foodId'>[]): string =>
  ings.map((i) => `${i.name.trim().toLowerCase()}|${i.amount ?? ''}|${i.unit}|${i.foodId ?? ''}`).join(';');

const SOURCE_KEYS = ['kcal', 'protein', 'carbs', 'fat', 'fiber'] as const;
/** Nährwerte laut Vorlage pro Portion/Stück (aus „pro Stück“ oder gesamt ÷ Portionen) */
export function sourcePerServing(src: NonNullable<Recipe['sourceNutrition']>, servings: number): Partial<Record<(typeof SOURCE_KEYS)[number], number>> {
  const out: Partial<Record<(typeof SOURCE_KEYS)[number], number>> = {};
  for (const k of SOURCE_KEYS) {
    const v = src.perServing?.[k] ?? (src.total?.[k] !== undefined ? src.total[k]! / Math.max(1, servings) : undefined);
    if (v !== undefined && Number.isFinite(v)) out[k] = v;
  }
  return out;
}

/**
 * Plausibilität der Vorlage: Gesamtwerte ÷ Stückzahl ≈ Angabe pro Stück (±12 %), Energie ≈ 4/4/9 kcal je g (±25 %).
 * Liefert kurze Hinweise; leer = stimmig.
 */
export function checkSourceNutrition(src: NonNullable<Recipe['sourceNutrition']>, servings: number): string[] {
  const out: string[] = [];
  const t = src.total;
  const p = src.perServing;
  if (t && p) {
    for (const k of SOURCE_KEYS) {
      if (t[k] === undefined || p[k] === undefined) continue;
      const per = t[k]! / Math.max(1, servings);
      if (Math.abs(per - p[k]!) > Math.max(k === 'kcal' ? 15 : 1.5, per * 0.12)) out.push(`${NUTR_LABEL[k]}: gesamt ÷ ${servings} ≠ Angabe pro Stück`);
    }
  }
  for (const v of [p, t]) {
    if (!v || v.kcal === undefined || v.protein === undefined || v.carbs === undefined || v.fat === undefined) continue;
    const est = v.protein * 4 + v.carbs * 4 + v.fat * 9;
    if (Math.abs(est - v.kcal) > Math.max(30, v.kcal * 0.25)) out.push('Energie passt nicht zu Protein, Kohlenhydraten und Fett');
    break;
  }
  return out;
}

/**
 * Summe der Nährwerte aller Zutaten ÷ Anzahl der Rezeptportionen.
 * Manuelle Angaben pro Portion haben Vorrang.
 */
export function recipeNutrition(recipe: Recipe): RecipeNutr {
  let total = ZERO;
  let estimated = false;
  const missing: { name: string; reason: string }[] = [];
  const unknown = new Set<NutrKey>();
  const micro = new Set<Micro>();
  for (const ing of recipe.ingredients) {
    const r = ingredientNutrition(ing);
    total = add(total, r.nutr);
    if (r.estimated) estimated = true;
    if (r.missing) missing.push({ name: ing.name, reason: r.missing });
    for (const u of r.unknown) unknown.add(u);
    for (const m of r.micro) micro.add(m);
  }
  const servings = Math.max(1, recipe.servings || 1);
  const perServing = scale(total, 1 / servings);
  const m = recipe.manualPerServing;
  const manualProtein = m?.protein !== undefined;
  if (m?.protein !== undefined) {
    perServing.protein = m.protein;
    unknown.delete('protein');
  }
  if (m?.kcal !== undefined) {
    perServing.kcal = m.kcal;
    unknown.delete('kcal');
  }
  if (manualProtein || m?.kcal !== undefined) {
    total = { ...total, protein: perServing.protein * servings, kcal: perServing.kcal * servings };
  }
  if (recipe.ingredients.length === 0) NUTR_KEYS.forEach((k) => k !== 'protein' && k !== 'kcal' && unknown.add(k));
  // Vorlage nur dort, wo die Berechnung unvollständig ist – und nur für die importierten Zutaten
  const fromSource: NutrKey[] = [];
  const src = recipe.sourceNutrition;
  if (src && src.basis === ingredientBasis(recipe.ingredients)) {
    const ps = sourcePerServing(src, servings);
    for (const k of SOURCE_KEYS) {
      if (!unknown.has(k) || ps[k] === undefined || (k === 'protein' && manualProtein) || (k === 'kcal' && m?.kcal !== undefined)) continue;
      perServing[k] = ps[k]!;
      total = { ...total, [k]: ps[k]! * servings };
      unknown.delete(k);
      fromSource.push(k);
    }
  }
  return {
    total,
    perServing,
    missing,
    unknown: NUTR_KEYS.filter((k) => unknown.has(k)),
    estimated,
    manualProtein,
    provisional: !manualProtein && !fromSource.includes('protein') && (missing.length > 0 || recipe.ingredients.length === 0),
    micro: [...micro],
    fromSource,
  };
}

/** Zutaten für eine andere Portionszahl skalieren. */
export function scaleIngredients(recipe: Recipe, servings: number): Ingredient[] {
  const k = servings / Math.max(1, recipe.servings);
  return recipe.ingredients.map((i) => ({ ...i, amount: i.amount === undefined || noFixedAmount(i.unit) ? undefined : i.amount * k }));
}

/** Nährwerte einer Zutatenliste mit beliebiger Portionszahl (z. B. nach Skalierung). */
export function nutritionFor(recipe: Recipe, servings: number): { total: Nutr; perServing: Nutr } {
  const scaled = { ...recipe, ingredients: scaleIngredients(recipe, servings), servings };
  const n = recipeNutrition(scaled);
  return { total: n.total, perServing: n.perServing };
}

export const NUTR_LABEL: Record<NutrKey, string> = {
  protein: 'Protein',
  kcal: 'Energie',
  fat: 'Fett',
  carbs: 'Kohlenhydrate',
  fiber: 'Ballaststoffe',
  veg: 'Gemüse',
  fruit: 'Obst',
};

// ---------- Mikronährstoffe (Eisen, Magnesium, Vitamin C, Omega-3, Calcium, Zink, Zucker) ----------

export interface RecipeMicros {
  perServing: Micros;
  /** Werte, zu denen mindestens eine mengenrelevante Zutat keine Daten liefert – Summe ist dann ein Mindestwert */
  incomplete: MicroKey[];
  /** Zutaten ohne Mikronährstoffdaten oder ohne berechenbare Menge */
  gaps: string[];
  /** Mikronährstoffe beruhen immer auf Richtwerten */
  estimated: true;
}

/**
 * Mikronährstoffe pro Portion. Unbekannte Werte werden nie als 0 gezählt: Fehlen Daten für eine Zutat
 * (oder ihre Menge), gilt die Summe als unvollständig. Gewürze ohne Menge („Salz nach Geschmack“) sind vernachlässigbar.
 */
export function recipeMicros(recipe: Recipe): RecipeMicros {
  const sum: Micros = { ...MICRO_ZERO };
  const gaps: string[] = [];
  for (const ing of recipe.ingredients) {
    const food = ing.foodId ? FOOD_BY_ID[ing.foodId] : undefined;
    const m = micros100(ing.foodId);
    const g = ing.amount === undefined ? undefined : gramsOf(midAmount(ing.amount, ing.rangeMin), ing.unit, food, ing.unitSize).grams;
    const negligible = noFixedAmount(ing.unit) || ((food?.kind === 'spice' || food?.id === 'wasser') && (g === undefined || g < 5));
    if (negligible) continue;
    if (!m || g === undefined) {
      gaps.push(ing.name);
      continue;
    }
    for (const k of MICRO_KEYS) sum[k] += (m[k] * g) / 100;
  }
  const n = Math.max(1, recipe.servings || 1);
  const perServing = Object.fromEntries(MICRO_KEYS.map((k) => [k, sum[k] / n])) as Micros;
  return { perServing, incomplete: gaps.length ? [...MICRO_KEYS] : [], gaps, estimated: true };
}
