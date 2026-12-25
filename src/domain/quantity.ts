/**
 * Mengenmodelle je Rezeptart.
 *
 *  - Klassische Mahlzeiten: frei wählbare Portionszahl
 *  - Kuchen: fest 1 Kuchen = 12 Stücke (siehe cake.ts)
 *  - Salate, Dips & Aufstriche, Snackplatten & Buffet: „Rezeptmenge“ – Originalmenge oder doppelte Menge,
 *    keine Portionsangabe nötig
 *  - Reine Food-Inspirationen (isIdea): keine verpflichtende Mengenangabe
 *
 * Die gespeicherten Zutaten sind immer die Originalmenge. Verdoppelt wird nur beim Anzeigen und beim
 * Übernehmen (Faktor × Original) – nie auf bereits verdoppelte Mengen.
 *
 * Für die Rezeptmenge bleibt `servings` als interne Bezugsgröße gespeichert (neue Rezepte: 1).
 * Einträge im Wochenplan, Meal Prep und Events speichern Faktor × servings – so rechnen Einkauf und
 * Vorrat unverändert. Persönliche Nährwerte zählen nur die angegebene Verzehrmenge in Gramm.
 */
import { isCake } from './cake';
import type { RecipeKind } from './classify';
import { FOOD_BY_ID, matchFood } from './foods';
import { Nutr, ZERO, recipeNutrition, scale } from './nutrition';
import type { Ingredient, PlanEntry, Recipe } from './types';
import { gramsOf, noFixedAmount } from './units';

export type AmountModel = 'servings' | 'cake' | 'batch' | 'inspiration';
export const AMOUNT_MODEL_LABEL: Record<AmountModel, string> = {
  servings: 'Portionen',
  cake: 'Kuchen (12 Stücke)',
  batch: 'Rezeptmenge (Original/doppelt)',
  inspiration: 'Nur Inspiration',
};

/** Rezeptarten mit fester Rezeptmenge statt Portionszahl */
export const BATCH_KINDS: RecipeKind[] = ['salad', 'dip', 'platter'];
export const BATCH_FACTORS = [1, 2] as const;
export type BatchFactor = (typeof BATCH_FACTORS)[number];
export const FACTOR_LABEL: Record<BatchFactor, string> = { 1: 'Originalmenge', 2: 'Doppelte Menge' };

type R = Pick<Recipe, 'kinds' | 'amountModel' | 'isIdea'>;

/** Rezeptmenge statt Portionen – ausdrückliche Wahl im Bearbeitungsmodus hat Vorrang vor der Rezeptart. */
export const isBatch = (r: R | undefined): boolean => {
  if (!r || isCake(r)) return false;
  if (r.amountModel) return r.amountModel === 'batch';
  return !!r.kinds?.some((k) => BATCH_KINDS.includes(k));
};

export const amountModelOf = (r: R & Pick<Recipe, 'ingredients'>): AmountModel => (r.isIdea ? 'inspiration' : isCake(r) ? 'cake' : isBatch(r) ? 'batch' : 'servings');

/** interne Bezugsgröße der Rezeptmenge */
export const batchBase = (r: Pick<Recipe, 'servings'>) => Math.max(1, r.servings || 1);
/** Faktor (1 = Original, 2 = doppelt) aus einer gespeicherten Portionszahl; nie kleiner als 1 */
export const batchFactor = (r: Pick<Recipe, 'servings'>, servings: number): BatchFactor => (servings / batchBase(r) >= 1.5 ? 2 : 1);
/** Portionszahl für Wochenplan, Meal Prep und Events */
export const batchServings = (r: Pick<Recipe, 'servings'>, f: BatchFactor) => batchBase(r) * f;

/** Zutaten für Original- oder doppelte Menge – immer vom gespeicherten Original aus berechnet. */
export const scaleBatch = (ingredients: Ingredient[], f: BatchFactor): Ingredient[] =>
  ingredients.map((i) => ({ ...i, amount: i.amount === undefined || noFixedAmount(i.unit) ? i.amount : i.amount * f }));

/** Gewicht der gesamten Rezeptmenge (g); undefined, wenn eine Zutat nicht in Gramm umrechenbar ist. */
export function recipeGrams(r: Pick<Recipe, 'ingredients'>): { grams: number; complete: boolean } {
  let grams = 0;
  let complete = r.ingredients.length > 0;
  for (const i of r.ingredients) {
    if (noFixedAmount(i.unit)) continue;
    if (i.amount === undefined) {
      complete = false;
      continue;
    }
    const f = (i.foodId ? FOOD_BY_ID[i.foodId] : undefined) ?? matchFood(i.name);
    const g = gramsOf(i.amount, i.unit, f, i.unitSize).grams;
    if (g === undefined) complete = false;
    else grams += g;
  }
  return { grams, complete };
}

export interface BatchNutrition {
  total: Nutr;
  per100?: Nutr;
  grams: number;
  /** alle Zutaten berechenbar */
  complete: boolean;
}

/** Nährwerte pro 100 g und für die gesamte Rezeptmenge (ohne angenommene Portion). */
export function batchNutrition(r: Recipe, f: BatchFactor = 1): BatchNutrition {
  const base = recipeNutrition({ ...r, servings: 1, manualPerServing: undefined });
  const g = recipeGrams(r);
  const missing = base.missing.length > 0;
  return {
    total: scale(base.total, f),
    per100: g.grams > 0 && g.complete && !missing ? scale(base.total, 100 / g.grams) : undefined,
    grams: g.grams * f,
    complete: g.complete && !missing,
  };
}

/** Nährwerte einer Verzehrmenge in Gramm – undefined, wenn pro 100 g nicht berechenbar. */
export function gramsIntake(r: Recipe, grams: number | undefined): Nutr | undefined {
  if (!grams || grams <= 0) return undefined;
  const per100 = batchNutrition(r).per100;
  return per100 ? scale(per100, grams / 100) : undefined;
}

/**
 * Persönliche Nährwerte eines Planeintrags.
 * Rezeptmenge (Salat, Dip, Platte): nur die angegebene Verzehrmenge – ohne Angabe zählt nichts
 * (`unknown: true`), damit die Zielerreichung nicht verfälscht wird.
 */
export function entryIntake(e: Pick<PlanEntry, 'servings' | 'eatGrams'>, r: Recipe): { nutr: Nutr; unknown: boolean } {
  if (!isBatch(r)) return { nutr: scale(recipeNutrition(r).perServing, e.servings), unknown: false };
  const n = gramsIntake(r, e.eatGrams);
  return n ? { nutr: n, unknown: false } : { nutr: ZERO, unknown: true };
}

/** Rezepte, die der automatische Wochenplan selbst einplanen darf (keine Buffet-Mengen, keine Inspirationen). */
/** Bezeichnung der Menge: „Originalmenge“, „Doppelte Menge“, „1 Kuchen · 12 Stücke“ oder „4 Portionen“ */
export function amountText(r: Recipe, servings: number): string {
  if (isBatch(r)) return FACTOR_LABEL[batchFactor(r, servings)];
  if (isCake(r)) return `${fmtN(servings)} ${servings === 1 ? 'Stück' : 'Stücke'}`;
  return `${fmtN(servings)} ${servings === 1 ? 'Portion' : 'Portionen'}`;
}
const fmtN = (n: number) => String(Math.round(n * 100) / 100).replace('.', ',');

export const autoPlanOk = (r: Recipe) => !r.isIdea && !isBatch(r);

