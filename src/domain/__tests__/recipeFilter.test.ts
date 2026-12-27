import { SEED_RECIPES } from '../__fixtures__/recipes';
import { FILTER_GROUPS, MAIN_OCCASIONS, MORE_OCCASIONS, filterRecipes, inCat, matchesFilter, seasonOccasions, seasonalRecipes, sortRecipes } from '../recipeFilter';
import { OCCASIONS } from '../moments';
import { Ingredient, Recipe } from '../types';

const ing = (id: string, name: string, foodId: string | undefined, amount: number | undefined, unit: Ingredient['unit'] = 'g'): Ingredient => ({ id, name, foodId, amount, unit });
const base = (p: Partial<Recipe>): Recipe => ({ id: 'r', title: 'Test', servings: 1, ingredients: [], steps: [], category: 'Sonstiges', mealTypes: ['lunch'], tags: [], favorite: false, createdAt: 0, updatedAt: 0, ...p });

const dip = base({ id: 'dip', title: 'Blüten-Kräuterdip', kinds: ['dip'], mealTypes: ['snack'], minutes: 10, favorite: true, createdAt: 3, moments: { occasions: ['girls', 'babyshower', 'brunch'], types: ['dips'] }, ingredients: [ing('a', 'Frischkäse', 'frischkaese', 200)] });
const kranz = base({ id: 'kranz', title: 'Festlicher Fingerfood-Kranz', kinds: ['finger'], minutes: 25, createdAt: 2, moments: { occasions: ['christmas'], types: ['finger'] } });
const stew = base({ id: 'stew', title: 'Linseneintopf', kinds: ['dinner'], minutes: 45, servings: 4, storage: 'Kühlschrank 3 Tage', createdAt: 1, ingredients: [ing('l', 'Rote Linsen', 'linsen', 300)] });
const all = [dip, kranz, stew];

describe('Rezeptübersicht: Kategorien und Filter', () => {
  it('Kategorien-Raster ordnet über Rezeptart zu, Genussmomente über Anlässe', () => {
    expect(inCat(dip, 'dip')).toBe(true);
    expect(filterRecipes([dip], { inMoments: true }).length).toBe(1);
    expect(filterRecipes([stew], { inMoments: true })).toEqual([]);
    expect(inCat(kranz, 'snack')).toBe(true);
    expect(inCat(stew, 'dinner')).toBe(true);
  });
  it('Favoriten, Kategorie und Anlass kombinierbar; ein Rezept in mehreren Anlässen', () => {
    expect(filterRecipes(all, { fav: true }).map((r) => r.id)).toEqual(['dip']);
    expect(filterRecipes(all, { moments: ['girls'] }).map((r) => r.id)).toEqual(['dip', 'kranz']); // Fingerfood passt automatisch zum Mädelsabend
    expect(filterRecipes(all, { moments: ['babyshower', 'dips'] }).map((r) => r.id)).toEqual(['dip']);
    expect(filterRecipes(all, { moments: ['christmas', 'dips'] })).toEqual([]);
    expect(filterRecipes(all, { inMoments: true }).map((r) => r.id)).toEqual(['dip', 'kranz']);
  });
  it('Zeit, Meal Prep, wenig Fleisch nur mit nachvollziehbaren Daten', () => {
    expect(matchesFilter(dip, 'under15')).toBe(true);
    expect(matchesFilter(kranz, 'under15')).toBe(false);
    expect(matchesFilter(kranz, 'under30')).toBe(true);
    expect(matchesFilter(base({ id: 'x' }), 'under30')).toBe(false);
    expect(matchesFilter(stew, 'mealPrep')).toBe(true);
    expect(matchesFilter(dip, 'mealPrep')).toBe(false);
    expect(matchesFilter(stew, 'lowMeat')).toBe(true);
    expect(matchesFilter(kranz, 'lowMeat')).toBe(false); // ohne Zutaten nicht überprüfbar
  });
  it('unbekannte Verträglichkeiten/Nährwerte zählen nie als erfüllt', () => {
    const unknown = base({ id: 'u', ingredients: [ing('q', 'Geheimzutat', undefined, 100)] });
    for (const g of FILTER_GROUPS) for (const f of g.ids) if (!['under15', 'under30', 'lowMeat'].includes(f)) expect(matchesFilter(unknown, f)).toBe(false);
  });
  it('Ernährungsfilter folgen den Badges der echten Rezepte', () => {
    const gf = filterRecipes(SEED_RECIPES, { filters: ['glutenFree'] });
    const vegan = filterRecipes(SEED_RECIPES, { filters: ['glutenFree', 'vegan'] });
    expect(gf.length).toBeGreaterThan(0);
    expect(vegan.every((r) => gf.includes(r))).toBe(true);
  });
  it('Sortierung', () => {
    expect(sortRecipes(all, 'newest').map((r) => r.id)).toEqual(['dip', 'kranz', 'stew']);
    expect(sortRecipes(all, 'alpha').map((r) => r.id)).toEqual(['dip', 'kranz', 'stew']);
    expect(sortRecipes(all, 'time').map((r) => r.id)).toEqual(['dip', 'kranz', 'stew']);
    expect(sortRecipes(all, 'protein')[0].id).toBe('stew');
  });
});

describe('Genussmomente: Saison und Raster', () => {
  it('Saison: Dezember Weihnachten/Silvester, Sommer Grillen/Picknick, vor Ostern Ostern/Brunch', () => {
    expect(seasonOccasions(new Date(2026, 11, 3)).ids).toEqual(['christmas', 'newyear']);
    expect(seasonOccasions(new Date(2026, 6, 3)).ids).toContain('bbq');
    expect(seasonOccasions(new Date(2026, 2, 20)).ids).toContain('easter');
  });
  it('nur gespeicherte, passende Rezepte – sonst leer', () => {
    expect(seasonalRecipes(all, new Date(2026, 11, 1)).recipes.map((r) => r.id)).toEqual(['kranz']);
    expect(seasonalRecipes(all, new Date(2026, 6, 1)).recipes).toEqual([]);
  });
  it('alle Anlässe erreichbar (Raster + Weitere)', () => {
    expect([...MAIN_OCCASIONS, ...MORE_OCCASIONS].sort()).toEqual(OCCASIONS.map((o) => o.id).sort());
    expect(MORE_OCCASIONS).toEqual(expect.arrayContaining(['valentine', 'wedding', 'dinnerparty']));
  });
});
