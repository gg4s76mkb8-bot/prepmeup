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

  it('nach Zutatenänderung werden Bestätigungen neu geprüft, Ausschlüsse bleiben', () => {
    const before = brownies({ catOverrides: { glutenFree: true, lactoseFree: false } });
    const after = { ...before, ingredients: [...before.ingredients, ing('i7', 'Weizenmehl', 50)] };
    expect(ingredientsKey(before)).not.toBe(ingredientsKey(after));
    expect(recheckOverrides(before, after)).toEqual({ lactoseFree: false });
    expect(recheckOverrides(before, { ...before })).toEqual(before.catOverrides);
    expect(cat({ ...after, catOverrides: recheckOverrides(before, after) }, 'glutenFree').state).toBe('no');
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
});
