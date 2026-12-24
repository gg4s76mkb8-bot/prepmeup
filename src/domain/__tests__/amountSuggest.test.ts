import { suggestAmount } from '../amountSuggest';
import { parseIngredientLine } from '../instagram';
import { ingredientNutrition } from '../nutrition';
import { UNITS } from '../types';
import { UNIT_GROUPS, amountMissing, fmtAmount } from '../units';

const sug = (name: string, servings = 4, text?: string) => suggestAmount({ name }, { servings, text });

describe('Mengenvorschläge', () => {
  it.each([
    ['Knoblauch', 'Zehe'],
    ['Zwiebel', 'Stück'],
    ['Olivenöl', 'EL'],
    ['Salz', 'Prise'],
    ['Petersilie', 'Bund'],
    ['Vanilleextrakt', 'TL'],
    ['Mehl', 'g'],
    ['Mandelmilch', 'ml'],
    ['Eier', 'Stück'],
  ])('%s → %s', (name, unit) => {
    expect(sug(name).unit).toBe(unit);
  });
  it('Menge passend zur Portionszahl, z. B. 2 Zehen Knoblauch für 4 Portionen', () => {
    expect(fmtAmount(sug('Knoblauch').amount, sug('Knoblauch').unit)).toBe('2 Zehen');
    expect(sug('Eier', 6).amount).toBe(6);
    expect(sug('Reis', 2).amount).toBe(140);
    expect(sug('Mehl').amount).toBeUndefined(); // nur Einheit, keine geratene Menge
  });
  it('Rezepttext hat Vorrang: „3 Knoblauchzehen fein hacken“', () => {
    const s = sug('Knoblauch', 4, 'Zuerst 3 Knoblauchzehen fein hacken und anbraten.');
    expect(s.amount).toBe(3);
    expect(s.unit).toBe('Zehe');
    expect(s.source).toBe('text');
  });
  it('Auswahl: passende Einheiten zuerst, danach alle zentralen Einheiten', () => {
    const u = sug('Knoblauch').units;
    expect(u[0]).toBe('Zehe');
    expect(new Set(u)).toEqual(new Set(UNITS));
    expect(UNIT_GROUPS.flatMap((g) => g.units).sort()).toEqual([...UNITS].sort());
    for (const x of ['g', 'kg', 'ml', 'l', 'Stück', 'Zehe', 'EL', 'TL', 'Prise', 'Messerspitze', 'Bund', 'Päckchen', 'Packung', 'Dose', 'Becher', 'Handvoll', 'Schuss', 'nach Geschmack']) expect(UNITS).toContain(x);
  });
});

describe('„nach Geschmack“', () => {
  it('Import erkennt „Salz nach Geschmack“ ohne Hinweis „Menge fehlt“', () => {
    const i = parseIngredientLine('Salz nach Geschmack');
    expect(i.unit).toBe('nach Geschmack');
    expect(i.name).toBe('Salz');
    expect(amountMissing(i)).toBe(false);
    expect(i.issues.join(' ')).not.toMatch(/Menge/);
  });
  it('Nährwert: vernachlässigbar, nicht als fehlend gezählt; Anzeige „nach Geschmack“', () => {
    const n = ingredientNutrition({ id: 'x', name: 'Pfeffer', unit: 'nach Geschmack' });
    expect(n.missing).toBeUndefined();
    expect(fmtAmount(undefined, 'nach Geschmack')).toBe('nach Geschmack');
  });
});
