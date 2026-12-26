import { foodKeyOf } from '../foods';
import { convertTo } from '../alternatives';
import { suggestAmount, toTasteFits } from '../amountSuggest';
import { parseCaption, parseIngredientLine, unglue } from '../instagram';

import { checkIngredient, defaultRules } from '../rules';
import { buildShoppingList, itemQtyText } from '../shopping';
import { scaleBatch } from '../quantity';
import { recipeNutrition, scaleIngredients } from '../nutrition';
import type { Ingredient, Recipe } from '../types';
import { TO_TASTE, amountMissing, fmtIngredientLine, noFixedAmount, normRecipeUnits } from '../units';

const recipe = (ings: Ingredient[]): Recipe => ({ id: 'r1', title: 'Omelett', servings: 2, ingredients: ings, steps: [], category: 'Frühstück', mealTypes: ['breakfast'], tags: [], favorite: false, createdAt: 1, updatedAt: 1 });

describe('Mengen und Zutaten trennen (fehlende Leerzeichen)', () => {
  it.each([
    ['1Ei', 1, 'Stück', 'Ei', 'ei'],
    ['200gFeta', 200, 'g', 'Feta', 'feta'],
    ['2EL Olivenöl', 2, 'EL', 'Olivenöl', 'olivenoel'],
    ['3ZehenKnoblauch', 3, 'Zehe', 'Knoblauch', 'knoblauch'],
    ['1TL Salz', 1, 'TL', 'Salz', undefined],
    ['Feta200g', 200, 'g', 'Feta', 'feta'],
    ['1/2Zwiebel', 0.5, 'Stück', 'Zwiebel', 'zwiebel'],
    ['1,5TL Senf', 1.5, 'TL', 'Senf', 'senf'],
    ['2 Eier', 2, 'Stück', 'Eier', 'ei'],
  ])('„%s“ ⇒ %s %s %s', (line, amount, unit, name, foodId) => {
    const i = parseIngredientLine(line);
    expect([i.amount, i.unit, i.name]).toEqual([amount, unit, name]);
    if (foodId) expect(i.foodId).toBe(foodId);
  });
  it('trennt nur an Einheiten – Namen bleiben unverändert', () => {
    expect(unglue('2 TomatenMark')).toBe('2 TomatenMark');
    expect(unglue('1. Zwiebel würfeln')).toBe('1. Zwiebel würfeln');
  });
  it('auch beim Optimieren eines ganzen Textes (Screenshot)', () => {
    const d = parseCaption('Omelett\nZutaten:\n1Ei\n200gFeta\n3ZehenKnoblauch\nSalz nach Gefühl\nZubereitung:\n1. Braten.');
    expect(d.ingredients.map((i) => [i.amount, i.unit, i.name])).toEqual([
      [1, 'Stück', 'Ei'],
      [200, 'g', 'Feta'],
      [3, 'Zehe', 'Knoblauch'],
      [undefined, TO_TASTE, 'Salz'],
    ]);
  });
});

describe('„Nach Gefühl“', () => {
  const salz: Ingredient = { id: 's', name: 'Salz', unit: TO_TASTE, foodId: 'gewuerz' };
  const oel: Ingredient = { id: 'o', name: 'Olivenöl', unit: TO_TASTE, foodId: 'olivenoel' };
  const ei: Ingredient = { id: 'e', name: 'Ei', amount: 2, unit: 'Stück', foodId: 'ei' };

  it.each(['Salz nach Gefühl', 'Olivenöl – nach Gefühl', 'Petersilie (nach Gefühl)', 'Pfeffer nach Geschmack', 'Basilikum nach Belieben'])('Import „%s“: ohne Zahl, ohne „Menge fehlt“', (line) => {
    const i = parseIngredientLine(line);
    expect(i.unit).toBe(TO_TASTE);
    expect(i.amount).toBeUndefined();
    expect(amountMissing(i)).toBe(false);
    expect(i.name).not.toMatch(/nach|gefühl|geschmack|[–(]/i);
  });

  it('Darstellung „Salz – nach Gefühl“', () => {
    expect(fmtIngredientLine(salz)).toBe('Salz – nach Gefühl');
    expect(fmtIngredientLine({ name: 'Petersilie', unit: 'nach Geschmack' })).toBe('Petersilie – nach Gefühl');
  });

  it('keine künstliche Menge – auch nicht aus früheren Daten', () => {
    const r = normRecipeUnits(recipe([{ id: 'p', name: 'Pfeffer', amount: 1, unit: 'nach Geschmack' }]));
    expect(r.ingredients[0]).toMatchObject({ unit: TO_TASTE });
    expect(r.ingredients[0].amount).toBeUndefined();
    expect(noFixedAmount('nach Geschmack')).toBe(true);
  });

  it('Verdoppeln: bleibt „nach Gefühl“', () => {
    const r = recipe([salz, ei]);
    const s = scaleIngredients(r, 4);
    expect(s[0].unit).toBe(TO_TASTE);
    expect(s[0].amount).toBeUndefined();
    expect(s[1].amount).toBe(4);
    const b = scaleBatch(r.ingredients, 2);
    expect([b[0].unit, b[0].amount, b[1].amount]).toEqual([TO_TASTE, undefined, 4]);
  });

  it('Einkaufsliste: ohne erfundene Menge', () => {
    const plan = { weekStart: '2026-12-21', entries: [{ id: 'e', day: 0, slot: 'breakfast' as const, recipeId: 'r1', servings: 2, pinned: false }], batches: [], createdAt: 1, auto: false };
    // Öl ist ein Küchenbasic: ohne Auswahl nur „Vorrat prüfen“ …
    const basic = buildShoppingList(plan, { r1: recipe([oel, ei]) }, [], {}).find((i) => /Olivenöl/.test(i.name))!;
    expect([basic.basic, basic.needsPurchase]).toEqual([true, false]);
    // … ausdrücklich gewählt: auf die Liste – ohne erfundene Menge
    const key = foodKeyOf(oel);
    const chosen = { ...plan, entries: [{ ...plan.entries[0], shop: { add: [key] } }] };
    const items = buildShoppingList(chosen, { r1: recipe([oel, ei]) }, [], {});
    const o = items.find((i) => /Olivenöl/.test(i.name))!;
    expect(o).toBeDefined();
    expect(o.needsPurchase).toBe(true);
    expect(o.amountMissing).toBe(false);
    expect(o.lines).toHaveLength(0);
    expect(itemQtyText(o)).toBe('nach Gefühl');
  });

  it('Nährwerte: Gewürze vernachlässigbar (geschätzt), Öl nicht quantifiziert ⇒ unvollständig', () => {
    const a = recipeNutrition(recipe([salz, ei]));
    expect(a.estimated).toBe(true);
    expect(a.missing).toEqual([]);
    const b = recipeNutrition(recipe([oel, ei]));
    expect(b.missing).toEqual([{ name: 'Olivenöl', reason: 'nach Gefühl' }]);
    expect(b.provisional).toBe(true);
  });

  it('Verträglichkeit wird weiter vollständig geprüft', () => {
    const feta: Ingredient = { id: 'f', name: 'Feta', unit: TO_TASTE, foodId: 'feta' };
    expect(checkIngredient(feta, { ...defaultRules(), lactose: true }).some((x) => x.rule === 'lactose')).toBe(true);
  });

  it('Vorschlag bei Salz, Pfeffer, Gewürzen, Kräutern und Öl – nicht bei Hauptzutaten', () => {
    for (const n of ['Salz', 'Pfeffer', 'Paprikapulver', 'Petersilie', 'Olivenöl', 'Schnittlauch']) {
      expect(toTasteFits({ name: n })).toBe(true);
      expect(suggestAmount({ name: n }).units.slice(0, 5)).toContain(TO_TASTE);
    }
    for (const n of ['Feta', 'Ei', 'Spaghetti', 'Hähnchenbrust']) expect(toTasteFits({ name: n })).toBe(false);
    // nur Vorschlag: die vorgeschlagene Einheit selbst bleibt eine Menge
    expect(suggestAmount({ name: 'Salz' }).unit).not.toBe(TO_TASTE);
  });

  it('Alternativen: „nach Gefühl“ bleibt ohne Zahl', () => {
    const o = convertTo({ id: 'b', name: 'Butter', unit: TO_TASTE, foodId: 'butter' }, 'olivenoel');
    expect(o.amount).toBeUndefined();
    expect(o.unit).toBe(TO_TASTE);
  });
});
