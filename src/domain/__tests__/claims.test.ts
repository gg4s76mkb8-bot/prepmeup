import { classifyRecipe } from '../classify';
import { nameClaims } from '../claims';
import { foodKeyOf, foodOfIng, matchFood } from '../foods';
import { ingredientHints } from '../hints';
import { recipeNutrition } from '../nutrition';
import { OwnFood, registerOwn } from '../ownAlts';
import { matchesFilter } from '../recipeFilter';
import { allergensOf, checkIngredient, defaultRules, glutenOf } from '../rules';
import { buildShoppingList } from '../shopping';
import { checkForRules } from '../suitability';
import type { Ingredient, Recipe } from '../types';

const ing = (name: string, amount = 200, id = 'i1'): Ingredient => ({ id, name, amount, unit: 'g', foodId: matchFood(name)?.id });
const recipe = (ings: Ingredient[], extra: Partial<Recipe> = {}): Recipe => ({
  id: 'r1',
  title: 'Test',
  servings: 2,
  ingredients: ings,
  steps: [],
  category: 'Salat',
  mealTypes: ['lunch'],
  tags: [],
  favorite: false,
  createdAt: 1,
  updatedAt: 1,
  ...extra,
});
const cat = (r: Recipe, id: string) => classifyRecipe(r).find((c) => c.id === id)!;
const tomato = () => ing('Tomaten', 300, 'i2');
const lactose = { ...defaultRules(), lactose: true };

afterEach(() => registerOwn({}, {}));

describe('Kennzeichnung im Zutatennamen hat Vorrang vor der Grundzutat', () => {
  const LF = ['Feta laktosefrei', 'Laktosefreier Feta', 'Feta (laktosefrei)', 'Laktosefreier Frischkäse', 'Milch laktosefrei', 'Joghurt laktosefrei', 'Laktosefreie Sahne'];
  it.each(LF)('„%s“ ist laktosefrei – Badge, keine Warnung, kein „mit Laktose“', (name) => {
    const r = recipe([ing(name), tomato()]);
    expect(cat(r, 'lactoseFree').state).toBe('yes');
    expect(checkIngredient(r.ingredients[0], lactose).filter((x) => x.rule === 'lactose' || (x.rule === 'unknown' && /Laktose/.test(x.text)))).toEqual([]);
    expect(ingredientHints(r.ingredients[0], lactose).join()).not.toMatch(/Laktose/);
    expect(matchesFilter(r, 'lactoseFree' as never)).toBe(true);
  });

  it('Feta laktosefrei (gespeichert mit Grundzutat Feta): manuell gekennzeichnet „Laktosefrei“ ohne Widerspruch', () => {
    const r = recipe([{ id: 'i1', name: 'Feta laktosefrei', amount: 200, unit: 'g', foodId: 'feta' }, tomato()], { catOverrides: { lactoseFree: true, glutenFree: true } });
    const c = cat(r, 'lactoseFree');
    expect(c.state).toBe('yes');
    expect(c.conflict).toBeFalsy();
    expect(c.why).toContain('Feta laktosefrei: laut Kennzeichnung laktosefrei');
    // Eigenschaften einzeln: weiter Milch, nicht vegan, nicht histaminarm
    expect(cat(r, 'vegan').state).toBe('no');
    expect(cat(r, 'histamineLow').state).not.toBe('yes');
    expect(allergensOf(r.ingredients[0])).toContain('milk');
    expect(checkIngredient(r.ingredients[0], { ...lactose, histamine: 'strict' }).some((x) => x.rule === 'histamine' && x.level === 'block')).toBe(true);
    expect(checkForRules(r, { ...lactose, histamine: 'strict' }).status).not.toBe('suitable');
    expect(checkForRules(r, lactose).open.some((x) => x.rule === 'lactose')).toBe(false);
    // Nährwerte wie Feta
    expect(recipeNutrition(r).provisional).toBe(false);
  });

  it.each(['Glutenfreie Nudeln', 'Glutenfreies Mehl', 'Glutenfreie Haferflocken', 'Nudeln (glutenfrei)'])('„%s“ ist glutenfrei', (name) => {
    expect(glutenOf(ing(name))).toBe('free');
    expect(cat(recipe([ing(name), tomato()]), 'glutenFree').state).toBe('yes');
    expect(checkIngredient(ing(name), defaultRules()).some((x) => x.rule === 'gluten')).toBe(false);
  });
  it('auch wenn die Zutat noch mit der glutenhaltigen Grundzutat verknüpft ist', () => {
    const i = { id: 'i1', name: 'Dinkelnudeln glutenfrei', amount: 100, unit: 'g' as const, foodId: 'vollkornnudeln' };
    expect(glutenOf(i)).toBe('free');
    expect(allergensOf(i)).not.toContain('gluten');
  });

  it.each(['Veganer Feta', 'Vegane Sahne', 'Veganer Frischkäse'])('„%s“ ist vegan und laktosefrei – Nährwerte der tierischen Grundzutat werden nicht übernommen', (name) => {
    const r = recipe([ing(name), tomato()]);
    expect(cat(r, 'vegan').state).toBe('yes');
    expect(cat(r, 'lactoseFree').state).toBe('yes');
    expect(checkIngredient(r.ingredients[0], { ...defaultRules(), diet: 'vegan' }).filter((x) => x.level === 'block')).toEqual([]);
    expect(allergensOf(r.ingredients[0])).not.toContain('milk');
    expect(recipeNutrition(r).missing.map((m) => m.name)).toContain(name);
    expect(foodOfIng(r.ingredients[0])?.unclear).toContain('allergens');
  });

  it('Verneinungen und ohne Kennzeichnung', () => {
    expect(nameClaims('Haferflocken (nicht als glutenfrei gekennzeichnet)')).toEqual({});
    expect(nameClaims('Käse, nicht laktosefrei')).toEqual({});
    expect(nameClaims('Laktose-freie Milch')).toEqual({ lactoseFree: true });
    expect(nameClaims('Lactose free milk')).toEqual({ lactoseFree: true });
    expect(glutenOf(ing('Haferflocken (nicht als glutenfrei gekennzeichnet)'))).toBe('check');
    expect(cat(recipe([ing('Feta'), tomato()]), 'lactoseFree').state).toBe('no');
  });

  it('Widerspruch bleibt erkannt: eigene Zutat ausdrücklich „nicht laktosefrei“', () => {
    const own: OwnFood = { id: 'own_feta_laktosefrei_x', name: 'Feta laktosefrei X', baseId: 'feta', per100: {}, props: { lactoseFree: false }, updatedAt: 1 };
    registerOwn({ [own.id]: own }, {});
    const r = recipe([{ id: 'i1', name: 'Feta laktosefrei X', amount: 100, unit: 'g', foodId: own.id }]);
    expect(cat(r, 'lactoseFree').state).toBe('no');
  });

  it('Einkaufsliste: „Feta laktosefrei“ ist ein eigener Artikel', () => {
    const r1 = recipe([ing('Feta'), ing('Laktosefreier Feta', 100, 'i2')]);
    expect(foodKeyOf(r1.ingredients[0])).not.toBe(foodKeyOf(r1.ingredients[1]));
    const plan = { weekStart: '2026-12-21', entries: [{ id: 'e', day: 0, slot: 'lunch' as const, recipeId: 'r1', servings: 2, pinned: false }], batches: [], createdAt: 1, auto: false };
    const names = buildShoppingList(plan, { r1 }, [], {}).map((i) => i.name);
    expect(names).toEqual(expect.arrayContaining(['Feta', 'Feta laktosefrei']));
  });

  it('Zutatenerkennung bevorzugt passende Varianten', () => {
    expect(matchFood('Milch laktosefrei')?.id).toBe('milch_lf');
    expect(matchFood('Laktosefreier Joghurt')?.id).toBe('joghurt_lf');
    expect(matchFood('Glutenfreie Nudeln')?.id).toBe('nudeln_gf');
    expect(matchFood('Haferflocken glutenfrei')?.id).toBe('haferflocken_gf');
  });
});
