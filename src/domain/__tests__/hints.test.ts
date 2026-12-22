import { matchFood } from '../foods';
import { hintText, ingredientHints } from '../hints';
import { defaultRules } from '../rules';
import type { Ingredient } from '../types';

const ing = (name: string): Ingredient => ({ id: name, name, amount: 100, unit: 'g', foodId: matchFood(name)?.id });

describe('Verträglichkeitshinweise hinter der Zutat', () => {
  it('eindeutige Eigenschaften immer', () => {
    expect(hintText(ingredientHints(ing('Weizenmehl')))).toBe('(glutenhaltig)');
    expect(hintText(ingredientHints(ing('Kuhmilch')))).toBe('(mit Laktose)');
    expect(hintText(ingredientHints(ing('Parmesan')))).toBe('(histaminhaltig)');
    expect(ingredientHints(ing('Zucchini'))).toEqual([]);
    expect(ingredientHints(ing('Salz'))).toEqual([]);
  });

  it('laktosefreie Produkte ohne Laktose-Hinweis', () => {
    expect(ingredientHints(ing('laktosefreie Milch'))).toEqual([]);
  });

  it('unsichere Eigenschaften bei passendem Profil – nie als verträglich', () => {
    const rules = { ...defaultRules(), lactose: true, histamine: 'mark' as const, strictGluten: true };
    expect(ingredientHints(ing('gereifter Käse'), rules)).toEqual(['histaminhaltig', 'ggf. mit Laktose']);
    expect(ingredientHints(ing('Spinat'), rules)).toContain('potenziell histaminreich');
    expect(ingredientHints(ing('Lachs'), rules)).toContain('potenziell histaminreich');
    expect(ingredientHints(ing('Schokoladenstückchen'), rules)).toEqual(expect.arrayContaining(['ggf. glutenhaltig', 'ggf. mit Laktose']));
    expect(ingredientHints(ing('Drachenfruchtpulver'), rules)).toEqual(['Angaben prüfen']);
    // ohne entsprechende Einschränkung keine unsicheren Zusätze
    expect(ingredientHints(ing('Spinat'))).toEqual([]);
  });

  it('sicherheitsrelevant aus dem Profil zuerst', () => {
    const rules = { ...defaultRules(), allergies: ['nuts' as const] };
    expect(ingredientHints(ing('Mandeln'), rules)[0]).toMatch(/^Allergen: /);
  });

  it('persönlich als verträglich markiert ⇒ kein Histaminhinweis', () => {
    const base = { ...defaultRules(), histamine: 'mark' as const };
    const key = matchFood('Spinat')!.id;
    expect(ingredientHints(ing('Spinat'), { ...base, tolerances: { [key]: 'ok' } })).toEqual([]);
    expect(ingredientHints(ing('Spinat'), { ...base, tolerances: { [key]: 'no' } })).toContain('für dich unverträglich');
  });
});
