import { classifyRecipe, confirmedCategories, confirmedLabels, ingredientsKey, openCategories, recheckOverrides, suggestKinds } from '../classify';
import { profileFit } from '../fit';
import { matchFood } from '../foods';
import { defaultRules } from '../rules';
import type { Ingredient, Recipe } from '../types';

const ing = (id: string, name: string, amount: number, unit: Ingredient['unit'] = 'g'): Ingredient => ({ id, name, amount, unit, foodId: matchFood(name)?.id });
const brownies = (over: Partial<Recipe> = {}): Recipe => ({
  id: 'r_brownies',
  title: 'Bohnenbrownies',
  servings: 12,
  kinds: ['cake'],
  ingredients: [
    ing('i1', 'Kidneybohnen', 400),
    ing('i2', 'Eier', 2, 'Stück'),
    ing('i3', 'Kakao', 40),
    ing('i4', 'Ahornsirup', 80),
    ing('i5', 'Schokoladenstückchen', 60),
    ing('i6', 'Backpulver', 1, 'TL'),
  ],
  steps: ['Alles pürieren', 'Backen'],
  category: 'Kuchen',
  mealTypes: ['snack'],
  tags: [],
  favorite: false,
  createdAt: 1,
  updatedAt: 1,
  ...over,
});
const cat = (r: Recipe, id: string) => classifyRecipe(r).find((c) => c.id === id)!;

describe('Rezeptkennzeichnungen', () => {
  it('Schokoladenstückchen: eigenes Lebensmittel (nicht Kakaopulver), zusammengesetzt', () => {
    expect(matchFood('Schokoladenstückchen')?.id).toBe('schokolade');
    expect(matchFood('Zartbitterschokolade')?.id).toBe('schokolade');
    expect(matchFood('Vollmilchschokolade')?.id).toBe('vollmilchschokolade');
    expect(matchFood('Kakao')?.id).toBe('kakao');
  });

  it('Bohnenbrownies: Eier schließen vegan aus; Schokolade/Backpulver lassen glutenfrei offen', () => {
    const r = brownies();
    expect(suggestKinds(r)).toContain('cake');
    expect(cat(r, 'vegan').state).toBe('no');
    expect(cat(r, 'vegetarian').state).toBe('yes');
    expect(cat(r, 'glutenFree').state).toBe('unclear');
    expect(cat(r, 'lactoseFree').state).toBe('unclear');
    const cats = classifyRecipe(r);
    expect(confirmedLabels(cats)).toEqual([]);
    expect(confirmedCategories(cats).map((c) => c.id)).not.toContain('vegan');
    expect(openCategories(cats).map((c) => c.id)).toEqual(expect.arrayContaining(['glutenFree', 'lactoseFree']));
  });

  it('ohne Eier und mit bestätigter Schokolade: vegan wird bestätigt', () => {
    const r = brownies({ ingredients: brownies().ingredients.filter((i) => i.id !== 'i2') });
    expect(cat(r, 'vegan').state).toBe('unclear'); // Schokolade: Zusammensetzung offen
    const ok = { ...r, catOverrides: { vegan: true } };
    expect(cat(ok, 'vegan').state).toBe('yes');
    expect(confirmedLabels(classifyRecipe(ok)).map((c) => c.id)).toEqual(['vegan']);
  });

  it('Bestätigung kann eine eindeutige Einstufung nicht überstimmen (Ei ⇒ nicht vegan); Ausschließen geht immer', () => {
    expect(cat(brownies({ catOverrides: { vegan: true } }), 'vegan').state).toBe('no');
    expect(cat(brownies({ catOverrides: { vegetarian: false } }), 'vegetarian').state).toBe('no');
  });

  it('nach Zutatenänderung bleiben Nutzerangaben erhalten; Widerspruch wird als Konflikt markiert (kein Badge)', () => {
    const before = brownies({ catOverrides: { glutenFree: true, lactoseFree: false } });
    const after = { ...before, ingredients: [...before.ingredients, ing('i7', 'Weizenmehl', 50)] };
    expect(ingredientsKey(before)).not.toBe(ingredientsKey(after));
    expect(recheckOverrides(before, after)).toEqual({ glutenFree: true, lactoseFree: false });
    const c = cat({ ...after, catOverrides: recheckOverrides(before, after) }, 'glutenFree');
    expect(c.state).toBe('no');
    expect(c.conflict).toBe(true);
  });

  it('„Passt zu meinem Profil“: offenes Merkmal zählt bei Unverträglichkeit nicht', () => {
    const rules = { ...defaultRules(), strictGluten: true, histamine: 'off' as const };
    const fit = profileFit(brownies(), rules);
    expect(fit.fit).toBe(false);
    expect(fit.open.map((c) => c.id)).toEqual(['glutenFree']);
    // geprüft und als glutenfrei bestätigt → passt
    expect(profileFit(brownies({ catOverrides: { glutenFree: true } }), rules).fit).toBe(true);
    // vegane Ernährung: Eier ⇒ passt nicht
    expect(profileFit(brownies(), { ...defaultRules(), histamine: 'off', diet: 'vegan' }).fit).toBe(false);
    // ohne relevante Einschränkungen passt es
    expect(profileFit(brownies(), { ...defaultRules(), histamine: 'off' }).fit).toBe(true);
  });

  it('drei Merkmale einzeln: laktosefreie Kuhmilch ⇒ laktosefrei ja, vegan nein', () => {
    const milchreis = brownies({ title: 'Milchreis', kinds: ['dessert'], ingredients: [ing('m1', 'laktosefreie Milch', 500, 'ml'), ing('m2', 'Reis', 100), ing('m3', 'Zucker', 20)] });
    expect(matchFood('laktosefreie Milch')?.id).toBe('milch_lf');
    expect(matchFood('Milchreis')?.id).toBe('reis');
    expect(cat(milchreis, 'lactoseFree').state).toBe('yes');
    expect(cat(milchreis, 'vegan').state).toBe('no');
    expect(cat(milchreis, 'glutenFree').state).toBe('yes');
    expect(confirmedLabels(classifyRecipe(milchreis)).map((c) => c.id)).toEqual(['glutenFree', 'lactoseFree']);
    // normale Milch ⇒ nicht laktosefrei
    const normal = { ...milchreis, ingredients: [ing('m1', 'Milch', 500, 'ml'), ing('m2', 'Reis', 100)] };
    expect(cat(normal, 'lactoseFree').state).toBe('no');
  });

  it('alle drei Badges bei eindeutig pflanzlichem, glutenfreiem Rezept', () => {
    const pfanne = brownies({ title: 'Linsen-Reis-Pfanne', kinds: ['dinner'], ingredients: [ing('p1', 'Reis', 150), ing('p2', 'Rote Linsen', 150), ing('p3', 'Paprika', 1, 'Stück'), ing('p4', 'Olivenöl', 1, 'EL')] });
    expect(confirmedLabels(classifyRecipe(pfanne)).map((c) => c.id)).toEqual(['glutenFree', 'vegan', 'lactoseFree']);
    expect(suggestKinds(pfanne)).not.toContain('dessert');
    expect(suggestKinds({ ...pfanne, title: 'Erdbeer-Eis' })).toContain('dessert');
    expect(suggestKinds({ ...pfanne, title: 'Vanilleeis' })).toContain('dessert');
    expect(suggestKinds({ ...pfanne, title: 'Gemüsereis' })).not.toContain('dessert');
  });
});

describe('manuelle Ernährungskennzeichnung (gleiches Badge wie automatisch)', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { effectiveOverrides, dietConflicts, dietOfTag } = require('../classify');
  const salat = (over: Partial<Recipe> = {}) =>
    brownies({ title: 'Brokkolisalat', ingredients: [ing('a', 'Brokkoli', 500), ing('b', 'Pinienkerne', 30), ing('c', 'Haferflocken', 40), ing('d', 'Olivenöl', 25)], ...over });
  it('älteres Merkmal „Glutenfrei“ wirkt wie eine manuelle Kennzeichnung', () => {
    expect(dietOfTag(' glutenfrei ')).toBe('glutenFree');
    expect(dietOfTag('Vegetarisch')).toBeUndefined();
    expect(effectiveOverrides({ tags: ['Glutenfrei', 'Meal Prep'] })).toEqual({ glutenFree: true });
    expect(cat(salat(), 'glutenFree').state).toBe('unclear');
    const c = cat(salat({ tags: ['Glutenfrei'] }), 'glutenFree');
    expect(c.state).toBe('yes');
    expect(c.manual).toBe(true);
    expect(confirmedLabels(classifyRecipe(salat({ tags: ['Glutenfrei'] }))).map((x) => x.id)).toContain('glutenFree');
  });
  it('manuell entfernt bleibt entfernt – auch wenn ein altes Merkmal noch existiert', () => {
    expect(cat(salat({ tags: ['Glutenfrei'], catOverrides: { glutenFree: false } }), 'glutenFree').state).toBe('no');
  });
  it('Widerspruch zu den Zutaten: kein Badge, Konflikt sichtbar', () => {
    const r = brownies({ catOverrides: { vegan: true } });
    expect(confirmedLabels(classifyRecipe(r)).map((x) => x.id)).not.toContain('vegan');
    expect(dietConflicts(classifyRecipe(r)).map((x: { id: string }) => x.id)).toEqual(['vegan']);
  });
});
