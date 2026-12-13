import { FOOD_BY_ID } from './foods';
import { gramsOf } from './units';
import { Ingredient, Recipe } from './types';

export interface Nutr {
  protein: number;
  kcal: number;
  veg: number; // g Gemüse inkl. Hülsenfrüchte
  fruit: number; // g Obst
}
export const ZERO: Nutr = { protein: 0, kcal: 0, veg: 0, fruit: 0 };
export const add = (a: Nutr, b: Nutr): Nutr => ({
  protein: a.protein + b.protein,
  kcal: a.kcal + b.kcal,
  veg: a.veg + b.veg,
  fruit: a.fruit + b.fruit,
});
export const scale = (a: Nutr, k: number): Nutr => ({
  protein: a.protein * k,
  kcal: a.kcal * k,
  veg: a.veg * k,
  fruit: a.fruit * k,
});

export interface IngredientNutr {
  nutr: Nutr;
  grams?: number;
  missing?: 'Menge fehlt' | 'Nährwert fehlt' | 'Gewicht pro Stück fehlt';
  estimated: boolean;
  corrected: boolean;
}

export function ingredientNutrition(ing: Ingredient): IngredientNutr {
  const food = ing.foodId ? FOOD_BY_ID[ing.foodId] : undefined;
  const protein100 = ing.proteinPer100 ?? food?.protein;
  const kcal100 = ing.kcalPer100 ?? food?.kcal;
  const corrected = ing.proteinPer100 !== undefined || ing.kcalPer100 !== undefined;
  if (ing.amount === undefined) return { nutr: ZERO, missing: 'Menge fehlt', estimated: false, corrected };
  const g = gramsOf(ing.amount, ing.unit, food);
  if (g.grams === undefined)
    return { nutr: ZERO, missing: food ? 'Gewicht pro Stück fehlt' : 'Nährwert fehlt', estimated: g.estimated, corrected };
  if (protein100 === undefined) return { nutr: ZERO, grams: g.grams, missing: 'Nährwert fehlt', estimated: g.estimated, corrected };
  const k = g.grams / 100;
  const kind = food?.kind;
  return {
    nutr: {
      protein: protein100 * k,
      kcal: (kcal100 ?? 0) * k,
      veg: kind === 'veg' || kind === 'legume' ? g.grams : 0,
      fruit: kind === 'fruit' ? g.grams : 0,
    },
    grams: g.grams,
    estimated: g.estimated,
    corrected,
  };
}

export interface RecipeNutr {
  total: Nutr;
  perServing: Nutr;
  /** Zutaten ohne berechenbare Werte */
  missing: { name: string; reason: string }[];
  /** Mindestens ein Wert beruht auf einer Schätzung (EL/TL/Stück) */
  estimated: boolean;
  /** Proteinwert pro Portion wurde manuell gesetzt */
  manualProtein: boolean;
  /** Bilanz vorläufig, weil Werte fehlen */
  provisional: boolean;
}

/**
 * Proteingehalt: Summe der Proteinwerte aller Zutaten ÷ Anzahl der Rezeptportionen.
 * Manuelle Angaben pro Portion haben Vorrang.
 */
export function recipeNutrition(recipe: Recipe): RecipeNutr {
  let total = ZERO;
  let estimated = false;
  const missing: { name: string; reason: string }[] = [];
  for (const ing of recipe.ingredients) {
    const r = ingredientNutrition(ing);
    total = add(total, r.nutr);
    if (r.estimated) estimated = true;
    if (r.missing) missing.push({ name: ing.name, reason: r.missing });
  }
  const servings = Math.max(1, recipe.servings || 1);
  const perServing = scale(total, 1 / servings);
  const m = recipe.manualPerServing;
  const manualProtein = m?.protein !== undefined;
  if (m?.protein !== undefined) perServing.protein = m.protein;
  if (m?.kcal !== undefined) perServing.kcal = m.kcal;
  if (manualProtein || m?.kcal !== undefined) {
    total = { ...total, protein: perServing.protein * servings, kcal: perServing.kcal * servings };
  }
  return {
    total,
    perServing,
    missing,
    estimated,
    manualProtein,
    provisional: !manualProtein && (missing.length > 0 || recipe.ingredients.length === 0),
  };
}

/** Zutaten für eine andere Portionszahl skalieren. */
export function scaleIngredients(recipe: Recipe, servings: number): Ingredient[] {
  const k = servings / Math.max(1, recipe.servings);
  return recipe.ingredients.map((i) => ({ ...i, amount: i.amount === undefined ? undefined : i.amount * k }));
}
