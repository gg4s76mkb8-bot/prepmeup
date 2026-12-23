/** Einkaufsliste: Rezeptzuordnung, Frischeplanung, eigene Artikel, Kategorien. */
import { buyHint, freshClass, freshNotes, planTrips } from '../freshness';
import { FOOD_BY_ID } from '../foods';
import { buildShoppingList, mainShopDay } from '../shopping';
import { guessAisle, suggestItems, visibleIn, encodeItems, decodeItems } from '../shopItems';
import { Recipe, ShopItem, WeekPlan } from '../types';

const recipe = (id: string, title: string, ings: Recipe['ingredients'], servings = 1): Recipe =>
  ({ id, title, servings, ingredients: ings, steps: [], tags: [], minutes: 20, createdAt: 0, updatedAt: 0 }) as unknown as Recipe;
const plan = (entries: Partial<WeekPlan['entries'][number]>[], batches: WeekPlan['batches'] = [], extra: Partial<WeekPlan> = {}): WeekPlan => ({
  weekStart: '2026-12-21',
  entries: entries.map((e, i) => ({ id: `e${i}`, day: 0, slot: 'dinner', recipeId: '', servings: 1, pinned: false, ...e })) as WeekPlan['entries'],
  batches,
  createdAt: 0,
  auto: false,
  ...extra,
});

const salad = recipe('salad', 'Nudelsalat', [
  { id: '1', name: 'Gurke', foodId: 'gurke', amount: 1, unit: 'Stück' },
  { id: '2', name: 'Nudeln', foodId: 'nudeln', amount: 100, unit: 'g' },
]);
const bowl = recipe('bowl', 'Gurken-Bowl', [{ id: '1', name: 'Gurke', foodId: 'gurke', amount: 2, unit: 'Stück' }]);
const fish = recipe('fish', 'Lachs mit Reis', [{ id: '1', name: 'Lachs', foodId: 'lachs', amount: 150, unit: 'g' }]);
const chicken = recipe('chicken', 'Hähnchenpfanne', [{ id: '1', name: 'Hähnchen', foodId: 'haehnchen', amount: 150, unit: 'g' }]);
const all = { salad, bowl, fish, chicken };

describe('Rezeptzuordnung', () => {
  it('fasst je Zutat zusammen und listet Tag, Rezept und Teilmenge chronologisch', () => {
    const p = plan([
      { day: 2, recipeId: 'bowl' },
      { day: 0, recipeId: 'salad', servings: 3 },
    ]);
    const items = buildShoppingList(p, all, [], {});
    const gurke = items.filter((i) => i.key === 'gurke');
    expect(gurke).toHaveLength(1);
    expect(gurke[0].uses.map((u) => [u.day, u.title, u.text])).toEqual([
      [0, 'Nudelsalat', '3'],
      [2, 'Gurken-Bowl', '2'],
    ]);
    expect(gurke[0].uses[0].recipeId).toBe('salad');
    const nudeln = items.find((i) => i.key === 'nudeln')!;
    expect(nudeln.uses[0].text).toBe('300 g');
  });

  it('Meal Prep zählt am Kochtag', () => {
    const p = plan([{ day: 3, recipeId: 'salad', batchId: 'b1' }, { day: 4, recipeId: 'salad', batchId: 'b1' }], [{ id: 'b1', recipeId: 'salad', cookDay: -1, totalServings: 2 }]);
    const gurke = buildShoppingList(p, all, [], {}).find((i) => i.key === 'gurke')!;
    expect(gurke.uses).toHaveLength(1);
    expect(gurke.uses[0].day).toBe(-1);
    expect(gurke.uses[0].text).toBe('2');
    expect(mainShopDay([{ id: 'x', kind: 'batch', label: '', ingredients: [], people: [], day: -1 }], 0)).toBe(-1);
  });

  it('Vorrat deckt die frühesten Verwendungen, oben steht die zu kaufende Gesamtmenge', () => {
    const p = plan([{ day: 0, recipeId: 'salad', servings: 3 }, { day: 2, recipeId: 'bowl' }]);
    const g = buildShoppingList(p, all, [{ foodKey: 'gurke', name: 'Gurke', amount: 1, unit: 'Stück', opened: false }], {}).find((i) => i.key === 'gurke')!;
    expect(g.lines[0].toBuy).toBe(4);
    expect(g.uses.map((u) => u.text)).toEqual(['3', '2']); // Zuordnung zeigt den echten Rezeptbedarf
  });
});

describe('Frischeplanung', () => {
  it('klassifiziert Lebensmittel', () => {
    expect(freshClass(FOOD_BY_ID.lachs)).toBe('fish');
    expect(freshClass(FOOD_BY_ID.rinderhack)).toBe('mince');
    expect(freshClass(FOOD_BY_ID.haehnchen)).toBe('meat');
    expect(freshClass(FOOD_BY_ID.erbsen)).toBe('frozen');
    expect(freshClass(FOOD_BY_ID.nudeln)).toBe('stable');
    expect(freshClass(FOOD_BY_ID.kartoffel)).toBe('stable');
    expect(freshClass(FOOD_BY_ID.salat)).toBe('tender');
    expect(freshClass(undefined, 'Klopapier')).toBeUndefined();
  });

  it('frischer Fisch: am Kochtag kaufen', () => {
    const p = plan([{ day: 2, recipeId: 'fish' }, { day: 0, recipeId: 'salad' }]);
    const l = buildShoppingList(p, all, [], {}).find((i) => i.key === 'lachs')!;
    expect(l.hint).toBe('Am Mi. frisch kaufen');
    expect(l.parts).toHaveLength(1);
    expect(l.parts[0].day).toBe(2);
    expect(l.parts[0].key).toBe('lachs');
  });

  it('Fleisch: Fenster von zwei Tagen', () => {
    const p = plan([{ day: 4, recipeId: 'chicken' }, { day: 0, recipeId: 'salad' }]);
    const h = buildShoppingList(p, all, [], {}).find((i) => i.key === 'haehnchen')!;
    expect(h.hint).toBe('Am Do. oder Fr. kaufen');
    // Histamin: am Zubereitungstag
    const hh = buildShoppingList(p, all, [], {}, 1, undefined, { histamine: true }).find((i) => i.key === 'haehnchen')!;
    expect(hh.hint).toBe('Am Fr. kaufen');
    expect(hh.notes.join(' ')).toMatch(/baut vorhandenes Histamin aber nicht ab/);
    expect(hh.notes.join(' ')).not.toMatch(/histaminfrei|garantiert/);
  });

  it('aufgeteilter Frischeinkauf mit eigenen Haken je Einkauf', () => {
    const p = plan([{ day: 2, recipeId: 'fish', servings: 2 }, { day: 4, recipeId: 'fish', servings: 4 }]);
    const l = buildShoppingList(p, all, [], {}).find((i) => i.key === 'lachs')!;
    expect(l.parts.map((x) => [x.day, x.qty, x.key])).toEqual([
      [2, 300, 'lachs@2'],
      [4, 600, 'lachs@4'],
    ]);
    expect(l.hint).toBe('Frisch kaufen: Mi. (300 g), Fr. (600 g)');
    expect(l.lines[0].toBuy).toBe(900);
  });

  it('haltbare Lebensmittel und Wocheneinkauf ohne Hinweis', () => {
    const p = plan([{ day: 5, recipeId: 'salad' }, { day: 0, recipeId: 'bowl' }]);
    const items = buildShoppingList(p, all, [], {});
    expect(items.find((i) => i.key === 'nudeln')!.hint).toBeUndefined();
    const g = items.find((i) => i.key === 'gurke')!;
    expect(g.parts.length).toBe(2); // Gurke hält einige Tage – Sa. wird nachgekauft
    expect(buyHint(planTrips([{ day: 1 }], 'stable', 0), 'stable', String)).toBeUndefined();
    expect(freshNotes('stable', true)).toEqual([]);
  });
});

describe('Eigene Artikel', () => {
  const item = (o: Partial<ShopItem>): ShopItem => ({ id: 'i' + Math.random(), name: 'x', week: '2026-12-21', createdAt: 1, updatedAt: 1, ...o });

  it('ordnet Kategorien automatisch zu', () => {
    expect(guessAisle('Toilettenpapier')).toBe('Haushalt');
    expect(guessAisle('Klopapier')).toBe('Haushalt');
    expect(guessAisle('Zahnpasta')).toBe('Drogerie & Hygiene');
    expect(guessAisle('Katzenfutter')).toBe('Tierbedarf');
    expect(guessAisle('Mineralwasser')).toBe('Getränke & Pflanzendrinks');
    expect(guessAisle('Gurke')).toBe('Obst & Gemüse');
    expect(guessAisle('Irgendwas')).toBe('Sonstiges');
    expect(suggestItems('klo')).toEqual([]);
    expect(suggestItems('toil')).toContain('Toilettenpapier');
  });

  it('eigene Artikel stehen ohne Rezeptzuordnung auf der Liste und werden zusammengeführt', () => {
    const items = buildShoppingList(undefined, {}, [], {}, 1, [], {
      manual: [item({ name: 'Klopapier', aisle: 'Haushalt', amount: 1, unit: 'Packung' }), item({ name: 'Klopapier', aisle: 'Haushalt', amount: 1, unit: 'Packung' })],
    });
    expect(items).toHaveLength(1);
    expect(items[0].aisle).toBe('Haushalt');
    expect(items[0].uses).toEqual([]);
    expect(items[0].manual).toHaveLength(2);
    expect(items[0].lines[0].toBuy).toBe(2);
  });

  it('eigene Menge kommt zum Rezeptbedarf hinzu', () => {
    const p = plan([{ day: 0, recipeId: 'salad' }]);
    const g = buildShoppingList(p, all, [], {}, 1, undefined, { manual: [item({ name: 'Gurke', amount: 2, unit: 'Stück' })] }).find((i) => i.key === 'gurke')!;
    expect(g.lines[0].toBuy).toBe(3);
    expect(g.uses.map((u) => u.text)).toEqual(['1']);
    expect(g.manual).toHaveLength(1);
  });

  it('Wunsch-Einkaufstag', () => {
    const items = buildShoppingList(undefined, {}, [], {}, 1, [], { manual: [item({ name: 'Zahnpasta', aisle: 'Drogerie & Hygiene', day: 3 })] });
    expect(items[0].parts[0].day).toBe(3);
    expect(items[0].hint).toBe('Am Do. kaufen');
  });

  it('bleibt bis zum Abhaken in Folgewochen sichtbar und lässt sich speichern', () => {
    const a = item({ name: 'Müllbeutel' });
    expect(visibleIn(a, '2026-12-28')).toBe(true);
    expect(visibleIn(a, '2026-12-14')).toBe(false);
    const done = { ...a, done: true, doneWeek: '2026-12-21' };
    expect(visibleIn(done, '2026-12-21')).toBe(true);
    expect(visibleIn(done, '2026-12-28')).toBe(false);
    expect(decodeItems({ ...encodeItems([a]), broken: '{' })).toEqual([a]);
  });
});

describe('Druckansicht', () => {
  it('kompakt mit Zuordnung, Kaufhinweis und eigenen Artikeln – ohne Vorrats-/Packungsdetails', () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { shoppingPage } = require('../print');
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { defaultProfile } = require('../../store/store');
    const p = plan([{ day: 2, recipeId: 'fish' }, { day: 0, recipeId: 'salad', servings: 3 }]);
    const items = buildShoppingList(p, all, [{ foodKey: 'nudeln', name: 'Nudeln', amount: 100, unit: 'g', opened: true }], {}, 1, undefined, {
      manual: [{ id: 'k', name: 'Klopapier', aisle: 'Haushalt', week: '2026-12-21', createdAt: 1, updatedAt: 1 }],
    });
    const html: string = shoppingPage(p, items, { ...defaultProfile, people: 1 });
    expect(html).toContain('Für Mo. · Nudelsalat (3)');
    expect(html).toContain('Am Mi. frisch kaufen');
    expect(html).toContain('Klopapier');
    expect(html).toContain('Haushalt');
    expect(html).not.toMatch(/gerundet|Vorrat \d|Packung/);
  });
});

describe('Bring!-Import', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { bringOriginalUrl, findDuplicate, isBringLink } = require('../bring');
  it('liest die Originalseite aus dem Bring!-Link, sonst nichts', () => {
    const l = 'https://api.getbring.com/rest/bringrecipes/deeplink?url=https%3A%2F%2Fwww.example.org%2Frezept%2Fnudelsalat&source=web&baseQuantity=4';
    expect(isBringLink(l)).toBe(true);
    expect(bringOriginalUrl(l)).toBe('https://www.example.org/rezept/nudelsalat');
    expect(bringOriginalUrl('https://www.getbring.com/de/rezepte')).toBeUndefined();
    expect(isBringLink('https://example.org/?url=getbring.com')).toBe(false);
  });
  it('erkennt Dubletten über Originalseite oder Titel', () => {
    const rs = [{ id: 'a', title: 'Nudelsalat', sourceUrl: 'https://example.org/rezept/nudelsalat/' }, { id: 'b', title: 'Linsen-Dal' }];
    expect(findDuplicate(rs, 'Anderer Titel', 'http://www.example.org/rezept/nudelsalat?utm=1')?.id).toBe('a');
    expect(findDuplicate(rs, 'linsen dal')?.id).toBe('b');
    expect(findDuplicate(rs, 'Neu')).toBeUndefined();
  });
});
