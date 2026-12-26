import { classifyRecipe } from '../classify';
import { FOOD_BY_ID } from '../foods';
import { recipeNutrition } from '../nutrition';
import { deriveProps, guessBase, OwnAlt, OwnFood, ownAltId, registerOwn, searchFoods } from '../ownAlts';
import { checkIngredient, defaultRules } from '../rules';
import { buildShoppingList } from '../shopping';
import { originalOf, swapSuggestions, withSwap } from '../swaps';
import type { DietRules, Recipe } from '../types';

const recipe = (id: string, title: string): Recipe => ({
  id,
  title,
  servings: 2,
  ingredients: [
    { id: 'i1', name: 'Feta', amount: 200, unit: 'g', foodId: 'feta' },
    { id: 'i2', name: 'Tomaten', amount: 300, unit: 'g', foodId: 'tomate' },
  ],
  steps: ['Feta würfeln und mit den Tomaten mischen.'],
  category: 'Salat',
  mealTypes: ['lunch'],
  tags: [],
  favorite: false,
  createdAt: 1,
  updatedAt: 1,
});

const lactose: DietRules = { ...defaultRules(), lactose: true };
const fetaLf: OwnFood = { id: 'own_feta_laktosefrei', name: 'Feta laktosefrei', baseId: 'feta', per100: { protein: 16, kcal: 260, carbs: 0.5, fat: 21 }, props: deriveProps('Feta laktosefrei', FOOD_BY_ID.feta), updatedAt: 1 };
const alt: OwnAlt = { id: ownAltId('feta', fetaLf.id), from: 'feta', foodId: fetaLf.id, createdAt: 1, updatedAt: 1 };

afterEach(() => registerOwn({}, {}));

describe('Eigene Zutatenalternativen', () => {
  it('Eigenschaften: laktosefrei aus dem Namen, Gluten aus der Grundlage, vegan nein – nichts erfunden', () => {
    expect(guessBase('Feta laktosefrei', FOOD_BY_ID.feta)?.id).toBe('feta');
    expect(fetaLf.props).toEqual({ lactoseFree: true, glutenFree: true, vegan: false });
    // ohne Grundlage bleibt alles unklar
    expect(deriveProps('Hirtenkäse vom Hof')).toEqual({});
  });

  it('laktosefreier Feta ist nicht automatisch histaminarm und enthält weiter Milcheiweiß', () => {
    registerOwn({ [fetaLf.id]: fetaLf }, { [alt.id]: alt });
    const f = FOOD_BY_ID[fetaLf.id];
    expect(f.histamine).toBe('avoid');
    expect(f.allergens).toContain('milk');
    expect(f.lactose).toBe('low');
    const issues = checkIngredient({ id: 'x', name: f.name, foodId: f.id, amount: 100, unit: 'g' }, { ...lactose, histamine: 'strict' });
    expect(issues.some((x) => x.rule === 'lactose')).toBe(false);
    expect(issues.some((x) => x.rule === 'histamine' && x.level === 'block')).toBe(true);
  });

  it('wird dauerhaft gemerkt: erscheint im Rad eines anderen Rezepts mit Feta – bei Laktoseintoleranz bevorzugt', () => {
    registerOwn({ [fetaLf.id]: fetaLf }, { [alt.id]: alt });
    const s = swapSuggestions(recipe('r2', 'Ofengemüse mit Feta'), lactose).find((x) => x.ingredientId === 'i1')!;
    expect(s.options[1]).toMatchObject({ foodId: fetaLf.id, name: 'Feta laktosefrei', own: true });
    expect(s.best).toBe(1);
    expect(searchFoods('feta lak')[0].id).toBe(fetaLf.id);
  });

  it('Vorauswahl: eigene Alternative nur, wenn sie zum Profil passt', () => {
    registerOwn({ [fetaLf.id]: fetaLf }, { [alt.id]: alt });
    const r = recipe('r2', 'Ofengemüse mit Feta');
    const pick = (rules: DietRules) => swapSuggestions(r, rules).find((x) => x.ingredientId === 'i1')!;
    // Laktoseintoleranz: passt ⇒ vorausgewählt (auch vor Tofu, der ebenfalls passt)
    expect(pick(lactose).preferred).toBe(1);
    expect(pick(lactose).best).toBe(1);
    // ohne Einschränkung: gemerkte Gewohnheit wird ebenfalls vorgeschlagen
    expect(pick(defaultRules()).preferred).toBe(1);
    // Histaminintoleranz: laktosefreier Feta bleibt histaminreich ⇒ keine Vorauswahl, passendere Alternative als Empfehlung
    const strict = pick({ ...lactose, histamine: 'strict' });
    expect(strict.preferred).toBeUndefined();
    expect(strict.options[strict.best].foodId).not.toBe(fetaLf.id);
  });

  it('Übernahme aktualisiert Zutaten, Schritte, Nährwerte, Labels und Einkaufsliste – Original bleibt wiederherstellbar', () => {
    registerOwn({ [fetaLf.id]: fetaLf }, { [alt.id]: { ...alt, ratio: 0.75 } });
    const r = recipe('r1', 'Feta-Salat');
    const before = classifyRecipe(r).find((c) => c.id === 'lactoseFree')!.state;
    const swapped = withSwap(r, 'i1', fetaLf.id);
    expect(swapped.ingredients[0]).toMatchObject({ name: 'Feta laktosefrei', amount: 150, unit: 'g', foodId: fetaLf.id });
    expect(swapped.steps[0]).toContain('Feta laktosefrei würfeln');
    // 150 g × 16 g/100 g = 24 g (+ Tomaten)
    const tomato = (300 / 100) * FOOD_BY_ID.tomate.protein;
    expect(recipeNutrition(swapped).total.protein).toBeCloseTo(24 + tomato, 5);
    expect(before).toBe('no');
    expect(classifyRecipe(swapped).find((c) => c.id === 'lactoseFree')!.state).toBe('yes');
    expect(classifyRecipe(swapped).find((c) => c.id === 'histamineLow')!.state).not.toBe('yes');
    const plan = { weekStart: '2026-12-21', entries: [{ id: 'e', day: 0, slot: 'lunch' as const, recipeId: 'r1', servings: 2, pinned: false }], batches: [], createdAt: 1, auto: false };
    const items = buildShoppingList(plan, { r1: swapped }, [], {});
    expect(items.some((i) => i.name.includes('Feta laktosefrei'))).toBe(true);
    expect(originalOf(swapped).ingredients[0].name).toBe('Feta');
  });

  it('neue Zutat ohne Grundlage: fehlende Werte bleiben unbekannt und unklar', () => {
    const own: OwnFood = { id: 'own_hirtenkaese', name: 'Hirtenkäse vom Hof', per100: {}, props: {}, updatedAt: 1 };
    registerOwn({ [own.id]: own }, { x: { id: 'x', from: 'feta', foodId: own.id, createdAt: 1, updatedAt: 1 } });
    const r = withSwap(recipe('r1', 'Salat'), 'i1', own.id);
    const n = recipeNutrition(r);
    expect(n.missing.map((m) => m.name)).toContain('Hirtenkäse vom Hof');
    const cats = Object.fromEntries(classifyRecipe(r).map((c) => [c.id, c.state]));
    expect(cats.lactoseFree).toBe('unclear');
    expect(cats.vegan).not.toBe('yes');
    expect(cats.glutenFree).not.toBe('yes');
    const issues = checkIngredient(r.ingredients[0], { ...lactose, allergies: ['nuts'] });
    expect(issues.map((x) => x.rule)).toEqual(expect.arrayContaining(['unknown']));
  });

  it('Zutat ohne eingebaute Alternative bekommt trotzdem eine Zeile, um eine eigene hinzuzufügen', () => {
    const r = { ...recipe('r1', 'Salat'), ingredients: [{ id: 'z', name: 'Bergkräutersalz', amount: 1, unit: 'TL' as const }] };
    expect(swapSuggestions(r, lactose)).toHaveLength(0);
    expect(swapSuggestions(r, lactose, { includeAll: true })[0].options).toHaveLength(1);
  });
});
