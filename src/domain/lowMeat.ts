/**
 * Ernährungspräferenz „Wenig Fleisch“.
 *
 * - Überwiegend fleischlose Gerichte, Fleisch aber weiterhin gelegentlich (kein Ausschluss).
 * - Optional: gewünschte Anzahl fleischhaltiger Mahlzeiten pro Woche (Standard 3).
 * - Alternative Proteinquellen werden nach den persönlichen Regeln (Allergien, Unverträglichkeiten,
 *   vegetarisch/vegan, gesperrte Zutaten) gefiltert – der Proteinbedarf bleibt das Ziel.
 * - Familiengerichte: fleischreduzierte Variante (halbe Fleischmenge + pflanzliches Protein).
 */
import { FOOD_BY_ID, Food } from './foods';
import { checkIngredient, ingredientFood, rulesOf } from './rules';
import type { DietRules, Ingredient, Profile, Recipe } from './types';

export const LOW_MEAT_DEFAULT = 3;
export const MEAT_MEALS_MIN = 1;
export const MEAT_MEALS_MAX = 7;
/** Anteil des Fleischs, der in der fleischreduzierten Variante bleibt */
export const LOW_MEAT_KEEP = 0.5;

export const isMeatFood = (f: Food | undefined) => !!f?.meat;
export const isMeatIngredient = (i: Ingredient) => isMeatFood(ingredientFood(i));
export const isMeatRecipe = (r: Pick<Recipe, 'ingredients'>) => r.ingredients.some(isMeatIngredient);

/** Ist „Wenig Fleisch“ aktiv? (Vegetarisch/vegan schließen Fleisch ohnehin aus.) */
export function lowMeatActive(p: Pick<Profile, 'prefs'> | undefined): boolean {
  const prefs = p?.prefs ?? [];
  return prefs.includes('lowMeat') && !prefs.includes('vegetarian') && !prefs.includes('vegan') && !prefs.includes('pescetarian');
}

/** Höchstzahl fleischhaltiger Mahlzeiten pro Woche – undefined = keine Begrenzung. */
export function meatBudget(p: Pick<Profile, 'prefs' | 'meatMealsPerWeek'> | undefined): number | undefined {
  if (!lowMeatActive(p)) return undefined;
  const n = p?.meatMealsPerWeek ?? LOW_MEAT_DEFAULT;
  return Math.min(MEAT_MEALS_MAX, Math.max(MEAT_MEALS_MIN, Math.round(n)));
}

/** Kandidaten für alternative Proteinquellen (Reihenfolge = Vorschlagsreihenfolge). */
const ALTERNATIVES = ['linsen', 'kichererbsen', 'kidneybohnen', 'tofu', 'tempeh', 'edamame', 'erbsen', 'ei', 'huettenkaese', 'magerquark', 'skyr', 'feta', 'hummus', 'kuerbiskerne', 'lachs', 'kabeljau'];
/** bevorzugte Ersatzreihenfolge je Fleischsorte (für die fleischreduzierte Variante) */
const SWAP_ORDER: Record<string, string[]> = {
  rinderhack: ['linsen', 'kidneybohnen', 'tofu', 'kichererbsen'],
  rind: ['kidneybohnen', 'tempeh', 'linsen', 'kichererbsen'],
  haehnchen: ['kichererbsen', 'tofu', 'edamame', 'linsen'],
  pute: ['kichererbsen', 'tofu', 'edamame', 'linsen'],
  schwein: ['kichererbsen', 'tofu', 'kidneybohnen', 'linsen'],
  putenaufschnitt: ['huettenkaese', 'ei', 'hummus', 'feta'],
  salami: ['huettenkaese', 'ei', 'hummus', 'feta'],
  speck: ['kichererbsen', 'kidneybohnen', 'linsen'],
};

const allowed = (f: Food, rules: DietRules) =>
  checkIngredient({ id: 'x', name: f.name, foodId: f.id, unit: 'g', amount: 100 }, rules).every((i) => i.level === 'info');

export interface ProteinAlternative {
  food: Food;
  /** Protein je 100 g */
  protein: number;
  group: 'Hülsenfrüchte' | 'Soja' | 'Ei & Milchprodukte' | 'Fisch' | 'Nüsse & Samen';
}

const groupOf = (f: Food): ProteinAlternative['group'] =>
  f.fish ? 'Fisch' : f.allergens?.includes('soy') ? 'Soja' : f.kind === 'legume' || f.id === 'hummus' ? 'Hülsenfrüchte' : f.id === 'kuerbiskerne' ? 'Nüsse & Samen' : 'Ei & Milchprodukte';

/** Alternative Proteinquellen, passend zu Unverträglichkeiten und Präferenzen der Person. */
export function proteinAlternatives(p: Pick<Profile, 'prefs' | 'intolerances' | 'rules'>, rules: DietRules = rulesOf(p as Profile)): ProteinAlternative[] {
  const prefs = p.prefs ?? [];
  const vegan = prefs.includes('vegan') || rules.diet === 'vegan';
  const veggie = vegan || prefs.includes('vegetarian') || rules.diet === 'vegetarian';
  return ALTERNATIVES.map((id) => FOOD_BY_ID[id])
    .filter((f): f is Food => !!f)
    .filter((f) => !(vegan && f.animal) && !(veggie && f.fish))
    .filter((f) => allowed(f, rules))
    .map((food) => ({ food, protein: food.protein, group: groupOf(food) }));
}

/** Kurztext für Hinweise, z. B. „Linsen, Kichererbsen, Tofu, Eier“. */
export function alternativesText(p: Pick<Profile, 'prefs' | 'intolerances' | 'rules'>, max = 5): string {
  return proteinAlternatives(p)
    .slice(0, max)
    .map((a) => a.food.name.replace(/\s*\(.*\)$/, ''))
    .join(', ');
}

/** Pflanzlicher (bzw. fleischfreier) Ersatz für eine Fleischzutat nach den Regeln der Person. */
export function meatAlternativeFor(ing: Ingredient, rules: DietRules): Food | undefined {
  const f = ingredientFood(ing);
  if (!f?.meat) return undefined;
  const order = [...(SWAP_ORDER[f.id] ?? []), ...ALTERNATIVES.filter((id) => !FOOD_BY_ID[id]?.fish)];
  for (const id of order) {
    const c = FOOD_BY_ID[id];
    if (c && allowed(c, rules)) return c;
  }
  return undefined;
}

/** Anzahl fleischhaltiger Mahlzeiten in einem Plan. */
export function meatMealCount(entries: { recipeId: string }[], recipes: Record<string, Pick<Recipe, 'ingredients'>>): number {
  return entries.filter((e) => recipes[e.recipeId] && isMeatRecipe(recipes[e.recipeId])).length;
}
