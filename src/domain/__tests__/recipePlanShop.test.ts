import { eventSources, newEvent } from '../events';
import { planTrips } from '../freshness';
import { choiceRows } from '../shopChoice';
import { buildShoppingList, carryKey, dropCarried, firstShopDay, mainShopDay, planSources, shopItemSources, weekShoppingSources } from '../shopping';
import { Ingredient, Recipe, ShopItem, WeekPlan } from '../types';

const ing = (id: string, name: string, amount: number | undefined, unit: Ingredient['unit'], foodId?: string): Ingredient => ({ id, name, amount, unit, foodId });
const recipe = (id: string, title: string, servings: number, ingredients: Ingredient[], extra: Partial<Recipe> = {}): Recipe =>
  ({ id, title, servings, ingredients, steps: ['x'], tags: [], favorite: false, createdAt: 1, updatedAt: 1, ...extra }) as unknown as Recipe;

const himb = recipe('himb', 'Himbeerkuchen', 12, [
  ing('h1', 'Himbeeren', 250, 'g'),
  ing('h2', 'Eier', 3, 'Stück', 'ei'),
  ing('h3', 'Magerquark laktosefrei', 500, 'g', 'quark_lf'),
  ing('h4', 'Weizenmehl', 250, 'g', 'weizenmehl'),
  ing('h5', 'Zucker', 150, 'g', 'zucker'),
  ing('h6', 'Backpulver', 1, 'Päckchen', 'backpulver'),
  ing('h7', 'Rapsöl', 50, 'ml', 'rapsoel'),
  ing('h8', 'Salz', 1, 'Prise', 'gewuerz'),
], { kinds: ['cake'] });
const muff = recipe('muff', 'Frühstücksmuffins', 2, [ing('m1', 'Eier', 3, 'Stück', 'ei'), ing('m2', 'Banane', 2, 'Stück', 'banane')]);
const recipes = { himb, muff };
const plan = (w: string, entries: WeekPlan['entries']): WeekPlan => ({ weekStart: w, entries, batches: [], createdAt: 1, auto: false });
const cur = plan('2026-12-28', [{ id: 'e_himb', day: 6, slot: 'snack', recipeId: 'himb', servings: 12, pinned: false }]);
const next = plan('2027-01-04', [{ id: 'e_muff', day: 0, slot: 'breakfast', recipeId: 'muff', servings: 2, pinned: false }]);

describe('Rezeptplanung ↔ Einkaufsliste', () => {
  test('Einkaufstag: Fr. heute, Zubereitung So., Einkauf Sa. ⇒ Samstag', () => {
    const src = planSources(cur, recipes, 1);
    expect(mainShopDay(src, undefined, { shopDays: [5], today: 4 })).toBe(5);
    // ohne Einkaufstag: sofort (heute)
    expect(mainShopDay(src, undefined, { today: 4 })).toBe(4);
    // Einkaufstag liegt nach der Zubereitung ⇒ vorher (spätestens heute) einkaufen
    expect(mainShopDay(planSources(plan('w', [{ id: 'x', day: 4, slot: 'dinner', recipeId: 'muff', servings: 2, pinned: false }]), recipes, 1), undefined, { shopDays: [5], today: 4 })).toBe(4);
    // ohne neue Optionen unverändert
    expect(mainShopDay(src, 5)).toBe(5);
    expect(mainShopDay(src)).toBe(0);
  });

  test('Frische Ware: am letzten Einkaufstag im Frischefenster statt am Kochtag', () => {
    // empfindliches Obst (Himbeeren, 2 Tage) am So. (Tag 6), Haupteinkauf Mo. – eigene Einkaufstage Mo. und Sa.
    expect(planTrips([{ day: 6, qty: 250 }], 'tender', 0, false, [0, 5, 7, 12]).map((t) => t.day)).toEqual([5]);
    expect(planTrips([{ day: 6, qty: 250 }], 'tender', 0, false).map((t) => t.day)).toEqual([6]);
    // Fisch nur am Tag selbst – kein passender Einkaufstag ⇒ frisch am Kochtag
    expect(planTrips([{ day: 6, qty: 300 }], 'fish', 0, false, [0, 5, 7, 12]).map((t) => t.day)).toEqual([6]);
  });

  test('Rezepte der Folgewoche vor deren erstem Einkaufstag stehen schon auf dieser Liste – ohne Dubletten', () => {
    const own = planSources(cur, recipes, 1);
    const nxt = planSources(next, recipes, 1);
    const first = firstShopDay([5]);
    const w = weekShoppingSources(own, nxt, { nextFirstShop: first });
    expect(w.fromNext.map((s) => s.id)).toEqual(['e_muff']);
    expect(w.fromNext[0].day).toBe(7);
    const items = buildShoppingList(undefined, recipes, [], {}, 1, w.sources, { shopDays: [5], today: 4 });
    const eggs = items.find((i) => i.key === 'ei')!;
    expect(eggs.lines[0].toBuy).toBe(6);
    expect(eggs.uses.map((u) => `${u.day}:${u.title}`)).toEqual(['6:Himbeerkuchen', '7:Frühstücksmuffins']);
    expect(eggs.parts.map((p) => p.day)).toEqual([5]);
    // künftige Folgewoche: dort nicht noch einmal
    const later = weekShoppingSources(nxt, [], { ownFirstShop: first });
    expect(later.sources).toHaveLength(0);
    expect(later.movedToPrev.map((s) => s.id)).toEqual(['e_muff']);
    // ohne Einkaufstage bleibt alles in seiner Woche
    expect(weekShoppingSources(own, nxt).fromNext).toHaveLength(0);
  });

  test('Schon in der Vorwoche eingekauft ⇒ nach dem Wochenwechsel nicht erneut', () => {
    const nxt = planSources(next, recipes, 1);
    const left = dropCarried(nxt, { [carryKey('e_muff', 'ei')]: '1' });
    expect(left[0].ingredients.map((i) => i.name)).toEqual(['Banane']);
    expect(dropCarried(nxt, {})).toBe(nxt);
  });

  test('Einkaufswagen: Rezept ohne Wochenplan mit Auswahl auf der Liste', () => {
    const it: ShopItem = { id: 'si1', name: 'Himbeerkuchen', week: '2026-12-28', createdAt: 1, updatedAt: 1, recipe: { recipeId: 'himb', title: 'Himbeerkuchen', servings: 6, shop: { add: ['backpulver'], skip: ['ei'] } } };
    const src = shopItemSources([it], recipes);
    expect(src[0]).toMatchObject({ id: 'si1', kind: 'extra', recipeTitle: 'Himbeerkuchen' });
    const items = buildShoppingList(undefined, recipes, [], {}, 1, src, { manual: [it] });
    const buy = items.filter((i) => i.needsPurchase).map((i) => i.key);
    expect(buy).toContain('backpulver');
    expect(buy).not.toContain('ei');
    expect(buy).not.toContain('zucker');
    // halbe Menge (6 von 12 Stücken), kein „eigener Artikel“ mit dem Rezeptnamen
    expect(items.find((i) => i.key === 'quark_lf')!.lines[0].toBuy).toBe(250);
    expect(items.some((i) => i.name === 'Himbeerkuchen')).toBe(false);
  });

  test('Ereignis: Einkaufsauswahl gilt für die Rezepte des Ereignisses', () => {
    const ev = { ...newEvent({ id: 'ev1', date: '2027-01-03' }), recipes: [{ recipeId: 'himb', servings: 12 }], shop: { skip: ['ei'], add: ['zucker'] } };
    const src = eventSources(ev, ev.date, 6, recipes);
    expect(src[0].shop).toEqual({ skip: ['ei'], add: ['zucker'] });
    const items = buildShoppingList(undefined, recipes, [], {}, 1, src);
    const buy = items.filter((i) => i.needsPurchase).map((i) => i.key);
    expect(buy).toContain('zucker');
    expect(buy).not.toContain('ei');
    // Auswahl: Zucker und Backpulver standardmäßig unter „vielleicht zu Hause“
    const rows = choiceRows(eventSources({ ...ev, shop: undefined }, ev.date, 6, recipes), { pantry: [], packs: {}, recipes });
    expect(rows.filter((r) => r.section === 'home').map((r) => r.name)).toEqual(expect.arrayContaining(['Zucker', 'Backpulver', 'Rapsöl']));
  });
});
