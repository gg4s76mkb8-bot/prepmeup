import { CAKE_LABEL, CAKE_PIECES, isCake, normalizeCake, normalizeCakes, recipeServings } from '../cake';
import { isCakeTitle, suggestKinds } from '../classify';
import { generateRecipe } from '../generator';
import { recipeMicros, recipeNutrition } from '../nutrition';
import { recipeShareText } from '../shareText';
import { defaultRules } from '../rules';
import type { Recipe } from '../types';

const base = (over: Partial<Recipe> = {}): Recipe => ({
  id: 'r_cake',
  title: 'Apfelkuchen',
  servings: 8,
  ingredients: [
    // ganzer Kuchen: 1000 g mit 240 kcal und 6 g Protein je 100 g → 2400 kcal, 60 g Protein
    { id: 'i1', name: 'Rührteig', amount: 1000, unit: 'g', foodId: 'weizenmehl', kcalPer100: 240, proteinPer100: 6 },
  ],
  steps: ['Backen'],
  category: 'Kuchen',
  mealTypes: ['snack'],
  kinds: ['cake'],
  tags: [],
  favorite: false,
  createdAt: 1,
  updatedAt: 1,
  ...over,
});

describe('Kuchen: 1 Kuchen = 12 Stücke', () => {
  it('Beispiel: 2.400 kcal und 60 g Protein gesamt → 200 kcal und 5 g Protein pro Stück', () => {
    const r = normalizeCake(base());
    expect(r.servings).toBe(12);
    const n = recipeNutrition(r);
    expect(n.total.kcal).toBeCloseTo(2400, 5);
    expect(n.total.protein).toBeCloseTo(60, 5);
    expect(n.perServing.kcal).toBeCloseTo(200, 5);
    expect(n.perServing.protein).toBeCloseTo(5, 5);
    // alle weiteren Nährwerte ebenfalls Gesamt ÷ 12 (ungerundet)
    for (const k of ['fat', 'carbs', 'fiber'] as const) expect(n.perServing[k]).toBeCloseTo(n.total[k] / 12, 8);
    const m8 = recipeMicros({ ...r, servings: 1 }).perServing;
    const m = recipeMicros(r).perServing;
    expect(m.iron).toBeCloseTo(m8.iron / 12, 8);
  });

  it('bestehendes Kuchenrezept mit anderer Portionszahl: 12 Stücke, Zutatenmengen unverändert', () => {
    const old = base({ servings: 8 });
    const r = normalizeCake(old);
    expect(r.servings).toBe(CAKE_PIECES);
    expect(r.ingredients).toEqual(old.ingredients);
    expect(normalizeCakes({ a: old }).a.servings).toBe(12);
  });

  it('manuelle Nährwerte: Gesamtwert bleibt, pro Stück = Gesamt ÷ 12', () => {
    const r = normalizeCake(base({ servings: 6, manualPerServing: { kcal: 400, protein: 10 } }));
    expect(r.manualPerServing!.kcal).toBeCloseTo(200, 8);
    expect(r.manualPerServing!.protein).toBeCloseTo(5, 8);
  });

  it('andere Rezeptarten bleiben unverändert', () => {
    const r = base({ kinds: ['dessert'], servings: 4, title: 'Mousse' });
    expect(isCake(r)).toBe(false);
    expect(normalizeCake(r)).toBe(r);
    expect(recipeServings(r)).toBe(4);
    const back = { ...normalizeCake(base()), kinds: ['snack' as const] };
    expect(isCake(back)).toBe(false);
    expect(normalizeCake(back)).toBe(back);
  });

  it('automatische Erkennung „Kuchen“ am Titel; Pfannkuchen nicht', () => {
    expect(suggestKinds(base({ kinds: undefined, title: 'Saftiger Apfelkuchen' }))).toContain('cake');
    expect(suggestKinds(base({ kinds: undefined, title: 'Käsekuchen ohne Boden' }))).toContain('cake');
    expect(suggestKinds(base({ kinds: undefined, title: 'Protein-Pfannkuchen' }))).not.toContain('cake');
  });

  it('Erkennung erweitert: Gugelhupf, Tarte, Biskuitrolle, Torten, englische Namen', () => {
    for (const t of ['Schoko-Gugelhupf', 'Marmorgugelhupf', 'Apfeltarte', 'Tarte Tatin', 'Zitronen-Biskuitrolle', 'Schwarzwälder Kirschtorte', 'Bienenstich', 'Donauwelle', 'Frankfurter Kranz', 'Carrot Cake', 'Lemon Drizzle Cake', 'Kastenkuchen', 'Streuselkuchen vom Blech', 'Eierschecke'])
      expect([t, isCakeTitle(t)]).toEqual([t, true]);
  });

  it('keine Fehlerkennung: Pfannkuchen, Flammkuchen, Tortellini, Pancakes, Cupcakes, Tassenkuchen', () => {
    for (const t of ['Protein-Pfannkuchen', 'Flammkuchen mit Lauch', 'Tarte flambée', 'Tortellini-Salat', 'Fluffy Pancakes', 'Vanille-Cupcakes', 'Mug Cake mit Schoko', 'Tassenkuchen', 'Kartoffelkuchen', 'Reibekuchen mit Apfelmus', 'Tartelettes mit Beeren', 'Tiramisu mit Löffelbiskuits', 'Cake Pops'])
      expect([t, isCakeTitle(t)]).toEqual([t, false]);
    expect(suggestKinds(base({ kinds: undefined, title: 'Tortellini mit Spinat' }))).not.toContain('cake');
    expect(suggestKinds(base({ kinds: undefined, title: 'Schoko-Gugelhupf' }))).toContain('cake');
  });

  it('Generator-Kuchen ist als Kuchen markiert und hat 12 Stücke', () => {
    const r = generateRecipe({ template: 'cake', rules: defaultRules() })!;
    expect(isCake(r)).toBe(true);
    expect(r.servings).toBe(12);
  });

  it('Teilen-Text: „1 Kuchen · 12 Stücke“ und „Pro Stück“', () => {
    const t = recipeShareText(base({ servings: 8 }));
    expect(t).toContain(CAKE_LABEL);
    expect(t).toContain('Pro Stück (geschätzt): 5 g Protein · 200 kcal');
    expect(t).toContain('1.000 g Rührteig');
  });
});
