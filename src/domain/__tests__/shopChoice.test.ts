import { foodKeyOf } from '../foods';
import { choiceFor, choiceRows, initialSelection, isKitchenBasic, isTapWater } from '../shopChoice';
import { FOOD_BY_ID } from '../foods';
import { bringExportText, buildShoppingList, planSources } from '../shopping';
import { Ingredient, PantryItem, Recipe, WeekPlan } from '../types';

const ing = (id: string, name: string, amount: number | undefined, unit: Ingredient['unit'], foodId?: string, extra: Partial<Ingredient> = {}): Ingredient => ({ id, name, amount, unit, foodId, ...extra });
const frik: Recipe = {
  id: 'frik',
  title: 'Frikadellen',
  servings: 4,
  ingredients: [
    ing('i1', 'Hackfleisch (Rind)', 500, 'g', 'rinderhack'),
    ing('i2', 'Ei', 1, 'Stück', 'ei'),
    ing('i3', 'Zwiebel', 1, 'Stück', 'zwiebel'),
    ing('i4', 'Knoblauch', 1, 'Zehe', 'knoblauch'),
    ing('i5', 'Senf', 1, 'EL', 'senf'),
    ing('i6', 'Salz', undefined, 'nach Gefühl', 'gewuerz'),
    ing('i7', 'Pfeffer', undefined, 'nach Gefühl', 'gewuerz'),
    ing('i8', 'Paprika (Gewürz)', undefined, 'nach Gefühl', 'gewuerz'),
    ing('i9', 'Paniermehl', 3, 'EL', 'weizenmehl', { rangeMin: 2 / 3 }),
    ing('i10', 'Olivenöl', 2, 'EL', 'olivenoel'),
    ing('i11', 'Wasser', 100, 'ml', 'wasser'),
  ],
  steps: ['Alles vermengen.'],
  tags: [],
  favorite: false,
  createdAt: 1,
  updatedAt: 1,
} as unknown as Recipe;
const recipes = { frik };
const planOf = (shop?: WeekPlan['entries'][number]['shop'], servings = 4): WeekPlan => ({ weekStart: '2026-12-28', entries: [{ id: 'e1', day: 0, slot: 'dinner', recipeId: 'frik', servings, pinned: false, shop }], batches: [], createdAt: 1, auto: false });
const key = (n: string) => foodKeyOf(frik.ingredients.find((i) => i.name === n)!);
const pantry: PantryItem[] = [
  { foodKey: 'zwiebel', name: 'Zwiebel', amount: 2, unit: 'Stück', opened: false },
  { foodKey: 'rinderhack', name: 'Rinderhack', amount: 200, unit: 'g', opened: false },
];

describe('Intelligente Zutatenauswahl', () => {
  const sources = planSources(planOf(), recipes, 1);
  const rows = choiceRows(sources, { pantry, recipes });
  const row = (n: string) => rows.find((r) => r.name === n)!;

  it('zwei Bereiche: Das brauchst du / Das hast du vielleicht zu Hause', () => {
    expect(rows.filter((r) => r.section === 'need').map((r) => r.name)).toEqual(['Hackfleisch (Rind)', 'Ei', 'Knoblauch', 'Paniermehl']);
    expect(rows.filter((r) => r.section === 'home').map((r) => r.name)).toEqual(['Zwiebel', 'Senf', 'Salz', 'Pfeffer', 'Paprika (Gewürz)', 'Olivenöl', 'Wasser']);
  });

  it('Mengen in Rezeptschreibweise, Spannen bleiben', () => {
    expect(row('Paniermehl').amount).toBe('2–3 EL');
    expect(row('Knoblauch').amount).toBe('1 Zehe');
    expect(row('Salz').amount).toBe('');
  });

  it('Vorrat: vollständig vorhanden ⇒ nicht kaufen; teilweise ⇒ nur die fehlende Menge', () => {
    expect(row('Zwiebel')).toMatchObject({ status: 'stock', stockText: '1 Stück im Vorrat' });
    expect(row('Hackfleisch (Rind)')).toMatchObject({ status: 'partial', amount: '300 g', stockText: '200 g im Vorrat' });
  });

  it('Vorauswahl: reguläre Zutaten an, Küchenbasics und Vorrätiges aus', () => {
    expect([...initialSelection(rows)].sort()).toEqual([key('Hackfleisch (Rind)'), key('Ei'), key('Knoblauch'), key('Paniermehl')].sort());
  });

  it('Bestätigung: nur Ausgewähltes und noch Benötigtes kommt auf die Liste', () => {
    const sel = initialSelection(rows);
    sel.delete(key('Ei'));
    sel.add(key('Olivenöl'));
    const shop = choiceFor(frik.ingredients, rows, sel);
    expect(shop.skip).toContain(key('Ei'));
    expect(shop.add).toContain(key('Olivenöl'));
    const items = buildShoppingList(planOf(shop), recipes, pantry, {});
    const buy = items.filter((i) => i.needsPurchase).map((i) => i.name);
    expect(buy).toEqual(expect.arrayContaining(['Rinderhack (mager)', 'Knoblauch', 'Olivenöl']));
    expect(buy).not.toContain('Ei');
    expect(buy.some((n) => /Senf|Gewürz|Salz|Wasser|Zwiebel/.test(n))).toBe(false);
    expect(items.find((i) => i.name.startsWith('Rinderhack'))!.lines[0].toBuy).toBe(300);
    expect(items.find((i) => /^Ei/.test(i.name))!.skipped).toBe(true);
    expect(items.find((i) => i.name === 'Senf')!.basic).toBe(true);
    // Bring!-Export: nur die Auswahl
    const bring = bringExportText(items);
    expect(bring).toMatch(/Rinderhack 300 g/);
    expect(bring).not.toMatch(/\bEi\b|Senf/);
  });

  it('Portionen ändern: Mengen passen sich an, Abwahl bleibt bestehen', () => {
    const shop = { skip: [key('Ei'), key('Senf')], add: [key('Olivenöl')] };
    const items = buildShoppingList(planOf(shop, 8), recipes, pantry, {});
    expect(items.find((i) => i.name.startsWith('Rinderhack'))!.lines[0].toBuy).toBe(800);
    expect(items.filter((i) => i.needsPurchase).some((i) => /^Ei|Senf/.test(i.name))).toBe(false);
  });

  it('mehrere Rezepte: gleiche Zutaten zusammengeführt, nur ausgewählte Mengen addiert', () => {
    const plan: WeekPlan = {
      ...planOf(),
      entries: [
        { id: 'e1', day: 0, slot: 'dinner', recipeId: 'frik', servings: 4, pinned: false, shop: { add: [key('Olivenöl')] } },
        { id: 'e2', day: 2, slot: 'dinner', recipeId: 'frik', servings: 4, pinned: false, shop: { skip: [key('Hackfleisch (Rind)')] } },
      ],
    };
    const items = buildShoppingList(plan, recipes, [], {});
    expect(items.find((i) => i.name.startsWith('Rinderhack'))!.lines[0].toBuy).toBe(500);
    expect(items.find((i) => i.name === 'Olivenöl')!.lines[0].toBuy).toBeCloseTo(2 * 15, 0);
    expect(items.filter((i) => i.name.startsWith('Rinderhack'))).toHaveLength(1);
  });

  it('ohne Auswahl (ältere Pläne, Events): Küchenbasics werden nicht automatisch gekauft', () => {
    const items = buildShoppingList(planOf(), recipes, [], {});
    expect(items.find((i) => i.name === 'Olivenöl')!.needsPurchase).toBe(false);
    expect(items.find((i) => i.name.startsWith('Rinderhack'))!.needsPurchase).toBe(true);
  });
});

describe('Küchenbasics und Wasser', () => {
  it('Voreinstellung und eigene Auswahl', () => {
    expect(isKitchenBasic('senf', FOOD_BY_ID.senf, 'Senf')).toBe(true);
    expect(isKitchenBasic('senf', FOOD_BY_ID.senf, 'Senf', { senf: false })).toBe(false);
    expect(isKitchenBasic('haferflocken', FOOD_BY_ID.haferflocken, 'Haferflocken')).toBe(false);
    expect(isKitchenBasic('haferflocken', FOOD_BY_ID.haferflocken, 'Haferflocken', { haferflocken: true })).toBe(true);
    // Paniermehl eigenständig – unabhängig von Mehl
    expect(isKitchenBasic('weizenmehl', FOOD_BY_ID.weizenmehl, 'Paniermehl', { weizenmehl: true })).toBe(false);
    expect(isKitchenBasic('weizenmehl', FOOD_BY_ID.weizenmehl, 'Paniermehl', { paniermehl: true })).toBe(true);
    expect(isKitchenBasic('name:salz', FOOD_BY_ID.gewuerz, 'Salz', { gewuerz: false })).toBe(false);
  });

  it('spätere Änderung der Küchenbasics verändert bestätigte Auswahlen nicht', () => {
    const shop = { add: [key('Paniermehl')] };
    const items = buildShoppingList(planOf(shop), recipes, [], {}, 1, undefined, { basics: { paniermehl: true } });
    expect(items.find((i) => /mehl/i.test(i.name))!.needsPurchase).toBe(true);
  });

  it('Leitungswasser nie, Mineralwasser normal', () => {
    expect(isTapWater({ foodId: 'wasser', name: 'Wasser' })).toBe(true);
    expect(isTapWater({ foodId: 'wasser', name: 'Mineralwasser (Sprudel)' })).toBe(false);
    const r = { ...frik, ingredients: [ing('w1', 'Wasser', 200, 'ml', 'wasser'), ing('w2', 'Mineralwasser', 500, 'ml', 'wasser')] } as Recipe;
    const items = buildShoppingList(planOf(), { frik: r }, [], {});
    expect(items.filter((i) => i.needsPurchase).map((i) => i.name)).toEqual(['Mineralwasser']);
  });
});
