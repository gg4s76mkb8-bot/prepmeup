import { autoOccasions, babyshowerWarning, fitsMoment, isDessert, isMoment, momentsOf } from '../momentFit';
import { cleanMoments } from '../moments';
import { RECIPE_CATS, filterRecipes, inCat } from '../recipeFilter';
import { Ingredient, Recipe } from '../types';

const ing = (name: string): Ingredient => ({ id: name, name, amount: 100, unit: 'g' });
const base = (p: Partial<Recipe>): Recipe => ({ id: 'r', title: 'Test', servings: 4, ingredients: [], steps: [], category: 'Sonstiges', mealTypes: ['lunch'], tags: [], favorite: false, createdAt: 0, updatedAt: 0, ...p });

const himbeer = base({ id: 'himbeer', title: 'Himbeer-Joghurt-Dessert im Glas', kinds: ['dessert'], mealTypes: ['snack'], ingredients: [ing('Himbeeren'), ing('Joghurt'), ing('Haferkekse')] });
// älteres Rezept: nur als Genussmoment „Desserts“ geführt, Rezeptart „Snack“
const alt = base({ id: 'alt', title: 'Schokocreme mit Beeren', kinds: ['snack'], mealTypes: ['snack'], moments: { occasions: ['valentine'], types: ['dessert'] } });
const tiramisu = base({ id: 'tira', title: 'Tiramisu', kinds: ['dessert'], ingredients: [ing('Mascarpone'), ing('Löffelbiskuits'), ing('Rum')] });
const chia = base({ id: 'chia', title: 'Chia-Pudding mit Mango', kinds: ['breakfast'], mealTypes: ['breakfast'] });
const stew = base({ id: 'stew', title: 'Linseneintopf', kinds: ['dinner'], ingredients: [ing('Linsen')] });
const muffin = base({ id: 'muffin', title: 'Zitronenmuffins', kinds: ['pastry'], ingredients: [ing('Mehl'), ing('Zitrone')] });

describe('Rezeptkategorien: Desserts als eigene Kategorie', () => {
  it('3×3-Raster: Alle … Desserts, Genussmomente sind kein Rasterfeld', () => {
    expect(RECIPE_CATS.map((c) => c.label)).toEqual(['Alle', 'Frühstück', 'Mittagessen', 'Abendessen', 'Snacks', 'Kuchen', 'Salate', 'Dips', 'Desserts']);
    expect(RECIPE_CATS.find((c) => c.id === 'dessert')!.icon).toBe('ice-cream-outline');
  });
  it('bestehende Desserts aus den Genussmomenten erscheinen auch unter „Desserts“ – ohne Doppelung', () => {
    const all = [himbeer, alt, tiramisu, chia, stew, muffin];
    expect(filterRecipes(all, { cat: 'dessert' }).map((r) => r.id).sort()).toEqual(['alt', 'himbeer', 'tira']);
    expect(isDessert(chia)).toBe(false); // Frühstück, kein Dessert – trotz „Pudding“
    expect(isDessert(base({ title: 'Panna cotta', kinds: [] }))).toBe(true); // eindeutiger Name, ohne Rezeptart
    expect(new Set(filterRecipes(all, {}).map((r) => r.id)).size).toBe(all.length);
  });
  it('als Genussmoment-Rezeptart geführte Dips, Salate, Kuchen erscheinen in der passenden Kategorie', () => {
    expect(inCat(base({ kinds: ['snack'], moments: { occasions: [], types: ['dips'] } }), 'dip')).toBe(true);
    expect(inCat(base({ kinds: ['lunch'], moments: { occasions: [], types: ['salad'] } }), 'salad')).toBe(true);
    expect(inCat(base({ kinds: ['snack'], moments: { occasions: [], types: ['baking'] } }), 'cake')).toBe(true);
  });
});

describe('Genussmomente kategorienübergreifend', () => {
  it('Himbeer-Dessert ohne Markierung: unter Desserts und in den Genussmomenten', () => {
    expect(himbeer.moments).toBeUndefined();
    expect(inCat(himbeer, 'dessert')).toBe(true);
    expect(isMoment(himbeer)).toBe(true);
    expect(isMoment(muffin)).toBe(true);
    expect(isMoment(stew)).toBe(false);
  });
  it('Anlass + Rezeptart kombinierbar (Mädelsabend + Desserts)', () => {
    const all = [himbeer, tiramisu, muffin, stew];
    const r = filterRecipes(all, { inMoments: true, moments: ['girls'], anyType: ['dessert'] }).map((x) => x.id).sort();
    expect(r).toEqual(['himbeer', 'tira']);
    expect(filterRecipes(all, { inMoments: true, moments: ['girls'], anyType: ['baking'] }).map((x) => x.id)).toEqual(['muffin']);
  });
  it('Babyparty nur bei geklärter Eignung: Tiramisu (Rum, Mascarpone-Ei) und Rezepte ohne Zutaten nicht automatisch', () => {
    expect(autoOccasions(himbeer)).toContain('babyshower');
    expect(autoOccasions(tiramisu)).not.toContain('babyshower');
    expect(autoOccasions(base({ title: 'Mousse au Chocolat', kinds: ['dessert'] }))).not.toContain('babyshower');
    expect(babyshowerWarning({ ...tiramisu, moments: { occasions: ['babyshower'], types: [] } })).toMatch(/Schwangere prüfen: .*Rum/);
  });
  it('automatische Vorschläge lassen sich abwählen und bleiben abgewählt', () => {
    expect(fitsMoment(himbeer, 'birthday')).toBe(true);
    const off = { ...himbeer, moments: cleanMoments({ occasions: [], types: [], hidden: ['birthday'] }) };
    expect(off.moments).toEqual({ occasions: [], types: [], hidden: ['birthday'] });
    expect(fitsMoment(off, 'birthday')).toBe(false);
    expect(fitsMoment(off, 'girls')).toBe(true);
    const m = momentsOf(himbeer);
    expect(m.auto.has('girls') && m.types.includes('dessert')).toBe(true);
  });
  it('ausdrückliche Anlässe bleiben bestehen und gelten als bestätigt', () => {
    const m = momentsOf(alt);
    expect(m.occasions[0]).toBe('valentine');
    expect(m.auto.has('valentine')).toBe(false);
  });
});
