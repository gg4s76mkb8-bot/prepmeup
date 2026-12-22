import { classifyRecipe, confirmedLabels } from '../classify';
import { recipeNutrition } from '../nutrition';
import { requirements } from '../shopping';
import { originalOf, swapSuggestions, withSwap } from '../swaps';
import { Recipe } from '../types';
import { defaultRules } from '../rules';

const rules = defaultRules();
const bowl: Recipe = {
  id: 'r1',
  title: 'Joghurt-Bowl',
  servings: 2,
  mealTypes: ['breakfast'],
  tags: [],
  createdAt: 0,
  updatedAt: 0,
  ingredients: [
    { id: 'j', name: 'Joghurt', foodId: 'joghurt', amount: 200, unit: 'g' },
    { id: 'b', name: 'Heidelbeeren', foodId: 'heidelbeeren', amount: 100, unit: 'g' },
  ],
  steps: ['Joghurt in eine Schale geben.', 'Beeren darüber verteilen.'],
} as unknown as Recipe;
const crepe: Recipe = { ...bowl, id: 'r2', title: 'Pfannkuchen', ingredients: [{ id: 'm', name: 'Weizenmehl', foodId: 'weizenmehl', amount: 150, unit: 'g' }], steps: ['Weizenmehl sieben.'] };

const label = (o: { name: string; props?: string[] }) => `${o.name}${o.props?.length ? ` (${o.props.join(', ')})` : ''}`;

describe('Zutatenalternativen mit Kennzeichnung', () => {
  it('Joghurt: Alternativen mit zutreffenden Eigenschaften', () => {
    const s = swapSuggestions(bowl, rules).find((x) => x.ingredientId === 'j')!;
    const l = s.options.map(label);
    expect(l[0]).toBe('Joghurt (mit Laktose)');
    expect(l).toEqual(expect.arrayContaining(['laktosefreier Joghurt (laktosefrei)', 'Sojajoghurt (vegan, laktosefrei)', 'Kokosjoghurt (vegan, laktosefrei)', 'Mandeljoghurt (vegan, laktosefrei)']));
  });
  it('Mehl: nur Gluten wird gekennzeichnet', () => {
    const l = swapSuggestions(crepe, rules)[0].options.map(label);
    expect(l[0]).toBe('Weizenmehl (glutenhaltig)');
    expect(l).toEqual(expect.arrayContaining(['Reismehl (glutenfrei)', 'Buchweizenmehl (glutenfrei)']));
  });
  it('Allergie: keine Alternative mit dem Allergen (Mandel bei Nussallergie)', () => {
    const s = swapSuggestions(bowl, { ...rules, allergies: ['nuts' as const] }).find((x) => x.ingredientId === 'j')!;
    expect(s.options.map((o) => o.foodId)).not.toContain('mandeljoghurt');
  });
});

describe('Alternative übernehmen', () => {
  it('ersetzt Zutat (konkrete Bezeichnung), Schritte, Nährwerte und Badges – Original bleibt erhalten', () => {
    const lf = withSwap(bowl, 'j', 'joghurt_lf');
    expect(lf.ingredients[0]).toMatchObject({ id: 'j', name: 'laktosefreier Joghurt', foodId: 'joghurt_lf', amount: 200, unit: 'g' });
    expect(lf.steps[0]).toBe('Laktosefreier Joghurt in eine Schale geben.');
    expect(confirmedLabels(classifyRecipe(lf)).map((c) => c.id)).toContain('lactoseFree');
    expect(confirmedLabels(classifyRecipe(lf)).map((c) => c.id)).not.toContain('vegan');
    const soy = withSwap(lf, 'j', 'sojajoghurt');
    expect(soy.ingredients[0].name).toBe('Sojajoghurt');
    expect(soy.steps[0]).toBe('Sojajoghurt in eine Schale geben.');
    expect(confirmedLabels(classifyRecipe(soy)).map((c) => c.id)).toEqual(expect.arrayContaining(['vegan', 'lactoseFree']));
    expect(recipeNutrition(soy).perServing.kcal).not.toBe(recipeNutrition(bowl).perServing.kcal);
    expect(originalOf(soy).ingredients).toEqual(bowl.ingredients);
    expect(soy.swap?.picks).toEqual({ j: 'sojajoghurt' });
    const back = withSwap(soy, 'j', undefined);
    expect(back.ingredients).toEqual(bowl.ingredients);
    expect(back.steps).toEqual(bowl.steps);
    expect(back.swap).toBeUndefined();
  });
  it('vegan erst, wenn alle Zutaten vegan sind', () => {
    const withEgg = { ...bowl, ingredients: [...bowl.ingredients, { id: 'e', name: 'Ei', foodId: 'ei', amount: 1, unit: 'Stück' as const }] };
    expect(confirmedLabels(classifyRecipe(withSwap(withEgg, 'j', 'sojajoghurt'))).map((c) => c.id)).not.toContain('vegan');
  });
  it('Mengen werden bei Bedarf angepasst (Ei → Lein-Ei)', () => {
    const egg = { ...bowl, ingredients: [{ id: 'e', name: 'Eier', foodId: 'ei', amount: 2, unit: 'Stück' as const }], steps: ['Eier verquirlen.'] };
    const s = withSwap(egg, 'e', 'leinsamen');
    expect(s.ingredients.map((i) => `${i.amount} ${i.unit} ${i.foodId}`)).toEqual(['20 g leinsamen', '60 ml wasser']);
  });
  it('Einkaufsliste nutzt die gewählte Alternative', () => {
    const soy = withSwap(bowl, 'j', 'sojajoghurt');
    const plan = { weekStart: '2026-12-21', entries: [{ id: 'p', day: 0, slot: 'breakfast', recipeId: 'r1', servings: 2, pinned: false }], batches: [], createdAt: 0, auto: false };
    const txt = JSON.stringify(requirements(plan as never, { r1: soy }));
    expect(txt).toMatch(/Sojajoghurt/i);
    expect(txt).not.toMatch(/Naturjoghurt/);
  });
});
