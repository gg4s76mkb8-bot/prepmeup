import { applyAlternatives } from '../alternatives';
import { defaultBasis, nutrientTable, NUTRIENT_ROWS } from '../nutrientTable';
import { recipeMicros, recipeNutrition, scaleIngredients } from '../nutrition';
import type { Recipe } from '../types';

const recipe = (over: Partial<Recipe> = {}): Recipe => ({
  id: 'r1',
  title: 'Lachs mit Kartoffeln und Brokkoli',
  servings: 2,
  ingredients: [
    { id: 'i1', name: 'Lachsfilet', amount: 300, unit: 'g', foodId: 'lachs' },
    { id: 'i2', name: 'Kartoffeln', amount: 400, unit: 'g', foodId: 'kartoffel' },
    { id: 'i3', name: 'Brokkoli', amount: 300, unit: 'g', foodId: 'brokkoli' },
    { id: 'i4', name: 'Olivenöl', amount: 1, unit: 'EL', foodId: 'olivenoel' },
  ],
  steps: ['Garen'],
  category: 'Hauptgericht',
  mealTypes: ['dinner'],
  tags: [],
  favorite: false,
  createdAt: 1,
  updatedAt: 1,
  ...over,
});
const val = (r: Recipe, b: 'portion' | 'total' | 'per100', k: string) => nutrientTable(r, b).rows.find((x) => x.key === k)!;

describe('Vollständige Nährwerttabelle', () => {
  it('enthält alle Nährwerte inkl. Protein, pro Portion = gesamt ÷ Portionen', () => {
    const r = recipe();
    const t = nutrientTable(r, 'portion');
    expect(t.rows.map((x) => x.key)).toEqual(NUTRIENT_ROWS.map((x) => x.key));
    for (const k of ['kcal', 'protein', 'carbs', 'fat', 'satFat', 'sugar', 'fiber', 'veg', 'fruit', 'iron', 'magnesium', 'calcium', 'vitC', 'vitD', 'b12', 'omega3']) {
      expect(t.rows.find((x) => x.key === k)?.value).toBeDefined();
    }
    const n = recipeNutrition(r);
    expect(val(r, 'portion', 'protein').value).toBeCloseTo(n.perServing.protein, 6);
    expect(val(r, 'total', 'kcal').value).toBeCloseTo(n.total.kcal, 6);
    expect(val(r, 'portion', 'iron').value).toBeCloseTo(recipeMicros(r).perServing.iron, 6);
    expect(val(r, 'portion', 'veg').value).toBe(150);
    expect(val(r, 'portion', 'b12').value!).toBeGreaterThan(0); // Lachs liefert B12
    expect(val(r, 'portion', 'vitD').value!).toBeGreaterThan(0);
  });

  it('pro 100 g aus dem Gesamtgewicht', () => {
    const r = recipe();
    const t = nutrientTable(r, 'per100');
    expect(t.bases).toEqual(['portion', 'total', 'per100']);
    expect(t.grams).toBeCloseTo(1014, 0);
    expect(val(r, 'per100', 'protein').value).toBeCloseTo((val(r, 'total', 'protein').value! * 100) / t.grams!, 6);
  });

  it('fehlende Werte nie 0, unvollständige Summen „ca.“; pro 100 g nur mit bekanntem Gewicht', () => {
    const r = recipe({ ingredients: [...recipe().ingredients, { id: 'i5', name: 'Fantasiesauce', amount: 100, unit: 'g' }] });
    const t = nutrientTable(r, 'per100');
    expect(t.bases).toEqual(['portion', 'total']);
    expect(t.rows.every((x) => x.approx)).toBe(true);
    expect(t.gaps).toContain('Fantasiesauce');
    const noData = recipe({ ingredients: [{ id: 'x', name: 'Fantasiesauce', amount: 100, unit: 'g' }] });
    const u = nutrientTable(noData, 'portion');
    expect(u.rows.find((x) => x.key === 'iron')?.value).toBeUndefined();
    expect(u.rows.find((x) => x.key === 'b12')?.value).toBeUndefined();
    const empty = nutrientTable(recipe({ ingredients: [] }), 'portion');
    expect(empty.rows.every((x) => x.value === undefined)).toBe(true);
  });

  it('angereicherte Pflanzendrinks: B12 unbekannt statt 0', () => {
    const r = recipe({ ingredients: [{ id: 'h', name: 'Haferdrink', amount: 250, unit: 'ml', foodId: 'haferdrink' }] });
    const b12 = val(r, 'total', 'b12');
    expect(b12.value === undefined || b12.approx).toBe(true);
  });

  it('aktualisiert sich bei Portionen, Mengen, Zutaten und Alternativen', () => {
    const r = recipe();
    const four = { ...r, ingredients: scaleIngredients(r, 4), servings: 4 };
    expect(val(four, 'portion', 'protein').value).toBeCloseTo(val(r, 'portion', 'protein').value!, 6);
    expect(val(four, 'total', 'protein').value).toBeCloseTo(val(r, 'total', 'protein').value! * 2, 6);
    const more = recipe({ ingredients: r.ingredients.map((i) => (i.id === 'i1' ? { ...i, amount: 450 } : i)) });
    expect(val(more, 'total', 'protein').value!).toBeGreaterThan(val(r, 'total', 'protein').value!);
    const less = recipe({ ingredients: r.ingredients.filter((i) => i.id !== 'i3') });
    expect(val(less, 'total', 'veg').value).toBe(0);
    const swapped = applyAlternatives(r, [{ ingredientId: 'i1', opt: { name: 'Tofu', foodId: 'tofu', reason: '' } as never }]);
    expect(val(swapped, 'total', 'omega3').value!).toBeLessThan(val(r, 'total', 'omega3').value!);
  });

  it('Standard: Kuchen pro Stück, Salat mit fester Menge gesamt, sonst pro Portion', () => {
    expect(defaultBasis(recipe())).toBe('portion');
    expect(defaultBasis(recipe({ kinds: ['cake'] }))).toBe('portion');
    const salad = recipe({ amountModel: 'batch' });
    expect(defaultBasis(salad)).toBe('total');
    expect(nutrientTable(salad, 'portion').bases).toEqual(['total', 'per100']);
  });
});
