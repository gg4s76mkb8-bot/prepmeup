import { FOOD_BY_ID, matchFood } from '../foods';
import { recipeNutrition, scaleIngredients } from '../nutrition';
import { generateWeek, dayBalance, suggestSupplement } from '../planner';
import { proteinTarget, mealTargets } from '../protein';
import { SEED_RECIPES } from '../__fixtures__/recipes';
import { buildShoppingList, leftoverHints, requirements } from '../shopping';
import { extractInstagramUrl, parseCaption, parseIngredientLine } from '../instagram';
import { recipeShareText, weekShareText } from '../shareText';
import { fmtQty } from '../units';
import { Profile, Recipe, SLOTS, WeekPlan } from '../types';
import { defaultProfile } from '../../store/store';

const byId: Record<string, Recipe> = Object.fromEntries(SEED_RECIPES.map((r) => [r.id, r]));
const profile: Profile = { ...defaultProfile, weightKg: 65, age: 32, sex: 'female' };

describe('Proteinziel (dynamisch)', () => {
  it('rechnet Körpergewicht × gewählter Faktor', () => {
    const t = proteinTarget(profile);
    expect(t.factor).toBe(0.8);
    expect(t.exact).toBeCloseTo(52);
    expect(t.target).toBe(52);
    expect(t.calc).toBe('65 kg × 0,8 g/kg = 52 g pro Tag');
  });
  it('Geschlecht allein bestimmt den Faktor nicht; besondere Situationen ohne automatische Empfehlung', () => {
    const m = proteinTarget({ ...profile, sex: 'male', proteinFactor: 1.6 });
    const f = proteinTarget({ ...profile, sex: 'female', proteinFactor: 1.6 });
    expect(m.target).toBe(f.target);
    const preg = proteinTarget({ ...profile, condition: 'pregnant' });
    expect(preg.factor).toBe(0.8); // keine automatische Erhöhung
    expect(preg.needsReview).toBe(true);
    expect(preg.hints.join(' ')).toMatch(/keine automatische Standardempfehlung/);
    expect(proteinTarget({ ...profile, condition: 'kidney', manualProteinTarget: 50 }).needsReview).toBe(false);
  });
  it('manuelles Ziel hat Vorrang, Rechenwert wird trotzdem aktualisiert', () => {
    const t = proteinTarget({ ...profile, weightKg: 70, manualProteinTarget: 90 });
    expect(t.target).toBe(90);
    expect(t.suggested).toBe(56);
    expect(t.manual).toBe(true);
  });
  it('verteilt das Ziel auf die Mahlzeiten (Summe stimmt)', () => {
    const m = mealTargets(60);
    expect(m.breakfast + m.lunch + m.dinner + m.snack).toBe(60);
  });
});

describe('Nährwerte & Portionen', () => {
  it('Protein = Summe der Zutaten ÷ Portionen', () => {
    const r = byId.seed_ruehrei;
    const n = recipeNutrition(r);
    // 3 Eier à 55 g (12,5 g/100 g) + 150 g Zucchini (1,6) + 50 g Hüttenkäse (12) + 1 EL Kräuter (3) – Gewürze 0
    const expected = 3 * 55 * 0.125 + 150 * 0.016 + 50 * 0.12 + 15 * 0.03;
    expect(n.perServing.protein).toBeCloseTo(expected, 1);
    expect(n.estimated).toBe(true); // Stück/EL geschätzt
    expect(n.provisional).toBe(false);
  });
  it('alle Beispielrezepte haben berechenbare Nährwerte', () => {
    for (const r of SEED_RECIPES) {
      const n = recipeNutrition(r);
      expect({ title: r.title, missing: n.missing }).toEqual({ title: r.title, missing: [] });
      expect(n.perServing.protein).toBeGreaterThan(3);
    }
  });
  it('skaliert Zutaten auf eine andere Portionszahl', () => {
    const r = byId.seed_crepes; // 2 Portionen, 120 g Mehl
    const s = scaleIngredients(r, 5);
    expect(s[0].amount).toBeCloseTo(300);
    const total5 = recipeNutrition({ ...r, ingredients: s, servings: 5 }).total.protein;
    expect(total5).toBeCloseTo(recipeNutrition(r).total.protein * 2.5, 5);
  });
  it('markiert fehlende Werte als vorläufig und nutzt manuelle Korrekturen', () => {
    const r: Recipe = {
      ...byId.seed_skyr,
      ingredients: [
        { id: 'a', name: 'Skyr', amount: 200, unit: 'g', foodId: 'skyr', proteinPer100: 12 },
        { id: 'b', name: 'Drachenfrucht-Pulver', amount: 10, unit: 'g' },
        { id: 'c', name: 'Beeren', unit: 'g', foodId: 'beeren' },
      ],
    };
    const n = recipeNutrition(r);
    expect(n.perServing.protein).toBeCloseTo(24);
    expect(n.provisional).toBe(true);
    expect(n.missing.map((m) => m.reason)).toEqual(['Nährwert fehlt', 'Menge fehlt']);
  });
});

const planWith = (entries: WeekPlan['entries'], batches: WeekPlan['batches'] = []): WeekPlan => ({
  weekStart: '2026-12-14',
  entries,
  batches,
  createdAt: 0,
  auto: false,
});

describe('Einkaufsliste', () => {
  it('fasst g/kg und Stück↔g (mit Stückgewicht) zusammen, ohne Stückgewicht nicht', () => {
    const r1: Recipe = { ...byId.seed_skyr, id: 'x1', servings: 1, ingredients: [
      { id: '1', name: 'Zucchini', amount: 1, unit: 'kg', foodId: 'zucchini' },
      { id: '2', name: 'Milch', amount: 0.5, unit: 'l', foodId: 'milch' },
      { id: '3', name: 'Paprika', amount: 2, unit: 'Stück', foodId: 'paprika' },
      { id: '4', name: 'Hausgemachte Sauce', amount: 1, unit: 'Stück' },
    ] };
    const r2: Recipe = { ...byId.seed_skyr, id: 'x2', servings: 1, ingredients: [
      { id: '5', name: 'Zucchini', amount: 250, unit: 'g', foodId: 'zucchini' },
      { id: '6', name: 'Milch', amount: 300, unit: 'ml', foodId: 'milch' },
      { id: '7', name: 'Paprika', amount: 100, unit: 'g', foodId: 'paprika' },
      { id: '8', name: 'Hausgemachte Sauce', amount: 50, unit: 'g' },
    ] };
    const reqs = requirements(
      planWith([
        { id: 'a', day: 0, slot: 'lunch', recipeId: 'x1', servings: 1, pinned: false },
        { id: 'b', day: 1, slot: 'lunch', recipeId: 'x2', servings: 1, pinned: false },
      ]),
      { x1: r1, x2: r2 },
    );
    const q = (k: string) => reqs.find((r) => r.key === k)!.qty;
    expect(q('zucchini')).toEqual({ g: 1250 });
    expect(fmtQty(1250, 'g')).toBe('1,25 kg');
    expect(q('milch')).toEqual({ ml: 800 });
    expect(q('paprika')).toEqual({ g: 400 }); // 2 × 150 g + 100 g
    expect(q('name:hausgemachte sauce')).toEqual({ Stück: 1, g: 50 }); // keine Umrechnung hinterlegt
  });

  it('Meal-Prep-Charge wird einmal mit der gesamten Kochmenge eingekauft', () => {
    const plan = planWith(
      [
        { id: 'a', day: 0, slot: 'lunch', recipeId: 'seed_dal', servings: 1, pinned: false, batchId: 'b1' },
        { id: 'b', day: 1, slot: 'lunch', recipeId: 'seed_dal', servings: 1, pinned: false, batchId: 'b1' },
      ],
      [{ id: 'b1', recipeId: 'seed_dal', cookDay: -1, totalServings: 4 }],
    );
    const reqs = requirements(plan, byId);
    expect(reqs.find((r) => r.key === 'linsen')!.qty).toEqual({ g: 300 }); // ganzes Rezept (4 Portionen)
    // Nährwerte nur für die eingeplanten Portionen
    const b0 = dayBalance(plan, 0, byId, profile);
    expect(b0.nutr.protein).toBeCloseTo(recipeNutrition(byId.seed_dal).perServing.protein);
  });

  it('zieht Vorrat ab, rechnet Packungen und zeigt Reste mit passenden Rezepten', () => {
    const plan = planWith([
      { id: 'a', day: 0, slot: 'breakfast', recipeId: 'seed_skyr', servings: 1.5, pinned: false }, // 300 g Skyr
      { id: 'b', day: 0, slot: 'snack', recipeId: 'seed_edamame', servings: 1, pinned: false }, // 150 g Edamame
    ]);
    const items = buildShoppingList(plan, byId, [{ foodKey: 'edamame', name: 'Edamame', amount: 100, unit: 'g', opened: true }], {});
    const skyr = items.find((i) => i.key === 'skyr')!;
    expect(skyr.lines[0]).toMatchObject({ need: 300, have: 0, toBuy: 300, buy: 500, packs: 1, leftover: 200 });
    const ed = items.find((i) => i.key === 'edamame')!;
    expect(ed.lines[0]).toMatchObject({ need: 150, have: 100, toBuy: 50, buy: 400, leftover: 350 });
    expect(ed.fromOpenPack).toBe(true);
    const hints = leftoverHints(items, SEED_RECIPES, new Set());
    const h = hints.find((x) => x.key === 'skyr')!;
    expect(h.text).toBe('Du kaufst 500 g Skyr natur und brauchst 300 g. Für die übrigen 200 g passen diese Rezepte:');
    expect(h.recipes.map((r) => r.id)).toContain('seed_skyr');
  });

  it('Packungsgröße lässt sich abschalten', () => {
    const plan = planWith([{ id: 'a', day: 0, slot: 'snack', recipeId: 'seed_skyr', servings: 1, pinned: false }]);
    const items = buildShoppingList(plan, byId, [], { skyr: null });
    expect(items.find((i) => i.key === 'skyr')!.lines[0].buy).toBeUndefined();
  });
});

describe('Automatischer Wochenplan', () => {
  const recipes = SEED_RECIPES;
  const week = '2026-12-14';
  it('enthält an allen sieben Tagen vier Mahlzeiten und Meal-Prep-Chargen', () => {
    const plan = generateWeek({ recipes, profile, pantry: [], packs: {}, weekStart: week });
    for (let d = 0; d < 7; d++) {
      const slots = plan.entries.filter((e) => e.day === d).map((e) => e.slot).sort();
      expect(slots).toEqual([...SLOTS].sort());
    }
    expect(plan.batches.length).toBeGreaterThanOrEqual(2);
    for (const b of plan.batches) {
      const eaters = plan.entries.filter((e) => e.batchId === b.id);
      expect(eaters.length).toBeGreaterThanOrEqual(2);
      expect(eaters.every((e) => e.day > b.cookDay)).toBe(true);
    }
  });
  it('erreicht das Proteinziel an (fast) jedem Tag und plant Gemüse ein', () => {
    const plan = generateWeek({ recipes, profile, pantry: [], packs: {}, weekStart: week });
    const balances = [0, 1, 2, 3, 4, 5, 6].map((d) => dayBalance(plan, d, byId, profile));
    for (const b of balances) expect(b.nutr.protein).toBeGreaterThanOrEqual(b.target * 0.95);
    const avgVeg = balances.reduce((s, b) => s + b.nutr.veg, 0) / 7;
    expect(avgVeg).toBeGreaterThan(250);
  });
  it('beachtet Ernährungsfilter', () => {
    const p = { ...profile, dietFilters: ['Vegan', 'Glutenfrei'] };
    const plan = generateWeek({ recipes, profile: p, pantry: [], packs: {}, weekStart: week });
    expect(plan.entries).toHaveLength(28);
    for (const e of plan.entries) expect(byId[e.recipeId].tags).toEqual(expect.arrayContaining(['Vegan', 'Glutenfrei']));
  });
  it('fixierte Mahlzeiten bleiben beim neuen Vorschlag erhalten', () => {
    const first = generateWeek({ recipes, profile, pantry: [], packs: {}, weekStart: week, seed: '0' });
    const pinned = first.entries.filter((e) => e.slot === 'dinner' && e.day === 2)[0];
    pinned.pinned = true;
    pinned.recipeId = 'seed_lachs';
    const second = generateWeek({ recipes, profile, pantry: [], packs: {}, weekStart: week, base: first, seed: '1' });
    expect(second.entries.find((e) => e.id === pinned.id)).toMatchObject({ recipeId: 'seed_lachs', day: 2, slot: 'dinner', pinned: true });
    expect(second.entries.filter((e) => e.day === 2 && e.slot === 'dinner')).toHaveLength(1);
    expect(second.entries).toHaveLength(28);
  });
  it('bevorzugt Rezepte mit Zutaten aus geöffneten Packungen', () => {
    const count = (pantry: any[]) => {
      let n = 0;
      for (let i = 0; i < 6; i++) {
        const plan = generateWeek({ recipes, profile, pantry, packs: {}, weekStart: week, seed: String(i) });
        n += plan.entries.filter((e) => byId[e.recipeId].ingredients.some((x) => x.foodId === 'tempeh')).length;
      }
      return n;
    };
    expect(count([{ foodKey: 'tempeh', name: 'Tempeh', amount: 200, unit: 'g', opened: true }])).toBeGreaterThan(count([]));
  });
  it('schlägt bei Lücke eine konkrete Ergänzung vor – bevorzugt aus dem Vorrat', () => {
    const s = suggestSupplement(15, profile, [{ foodKey: 'magerquark', name: 'Magerquark', amount: 250, unit: 'g', opened: false }], undefined, byId)!;
    expect(s.food.id).toBe('magerquark');
    expect(s.amountText).toBe('125 g Magerquark');
    expect(s.reason).toBe('hast du im Vorrat');
    const vegan = suggestSupplement(15, { ...profile, dietFilters: ['Vegan'] }, [], undefined, byId)!;
    expect(['edamame', 'tofu', 'sojajoghurt', 'kichererbsen', 'tempeh', 'mandeln', 'proteinpulver']).toContain(vegan.food.id);
  });
});

describe('Instagram-Import', () => {
  it('erkennt Post- und Reel-Links, auch in geteiltem Text', () => {
    expect(extractInstagramUrl('Schau mal: https://www.instagram.com/reel/C9xYz_12AB/?igsh=abc123')).toBe(
      'https://www.instagram.com/reel/C9xYz_12AB/',
    );
    expect(extractInstagramUrl('https://instagram.com/p/AbC-12/')).toBe('https://www.instagram.com/p/AbC-12/');
    expect(extractInstagramUrl('https://example.com/p/abc')).toBeUndefined();
  });
  it('parst eine Caption in einen Entwurf, ohne Mengen zu erfinden', () => {
    const caption = `High Protein Pancakes 🥞
Perfekt für die ganze Woche! Für 2 Portionen, fertig in 15 Minuten.

Zutaten:
- 100g Haferflocken
- 250 g Magerquark
- 2 Eier
- 1/2 TL Backpulver
- Beeren nach Belieben
- 1-2 EL Ahornsirup

Zubereitung:
1. Alles im Mixer pürieren.
2. In einer Pfanne kleine Pancakes ausbacken.
3. Mit Beeren servieren.

#mealprep #highprotein #fitfood`;
    const d = parseCaption(caption, 'https://www.instagram.com/reel/XYZ/');
    expect(d.title).toBe('High Protein Pancakes');
    expect(d.servings).toBe(2);
    expect(d.minutes).toBe(15);
    expect(d.ingredients.map((i) => [i.name, i.amount, i.unit, i.foodId])).toEqual([
      ['Haferflocken', 100, 'g', 'haferflocken'],
      ['Magerquark', 250, 'g', 'magerquark'],
      ['Eier', 2, 'Stück', 'ei'],
      ['Backpulver', 0.5, 'TL', 'backpulver'],
      ['Beeren', undefined, 'nach Gefühl', 'beeren'],
      ['Ahornsirup', 2, 'EL', 'ahornsirup'],
    ]);
    expect(d.ingredients[4].issues).toEqual([]); // „nach Belieben“ = bewusst ohne Menge
    // Spanne bleibt erhalten („1–2 EL“), kein willkürlicher Einzelwert, kein Hinweis
    expect(d.ingredients[5].rangeMin).toBe(0.5);
    expect(d.ingredients[5].issues).toEqual([]);
    expect(d.steps).toEqual(['Alles im Mixer pürieren.', 'In einer Pfanne kleine Pancakes ausbacken.', 'Mit Beeren servieren.']);
    expect(d.missing).toEqual([]);
    expect(d.taken).toContain('Quellenlink');
  });
  it('erkennt Zutaten ohne Überschrift und englische Einheiten', () => {
    expect(parseIngredientLine('2 tbsp peanut butter')).toMatchObject({ amount: 2, unit: 'EL', foodId: 'erdnussmus' });
    expect(parseIngredientLine('Haferflocken 50g')).toMatchObject({ name: 'Haferflocken', amount: 50, unit: 'g' });
    expect(parseIngredientLine('Salz')).toMatchObject({ amount: undefined });
  });
});

describe('Teilen', () => {
  it('Rezepttext enthält Zutaten, Schritte und Quellenlink', () => {
    const t = recipeShareText({ ...byId.seed_crepes, sourceUrl: 'https://www.instagram.com/p/ABC/' }, 4);
    expect(t).toContain('Glutenfreie vegane Crêpes');
    expect(t).toContain('• 240 g Buchweizenmehl');
    expect(t).toContain('Quelle: https://www.instagram.com/p/ABC/');
  });
  it('Rezepttext nur mit Titel, Zutaten, Zubereitung und Quelle', () => {
    const t = recipeShareText({ ...byId.seed_crepes, sourceUrl: 'https://example.com/r' }, 4);
    expect(t.split('\n')[0]).toBe('Glutenfreie vegane Crêpes');
    expect(t).toContain('ZUTATEN (für 4 Portionen)');
    expect(t).toContain('ZUBEREITUNG');
    for (const no of ['kcal', 'Protein', 'Lagerung', 'Allergene', 'Histamin', 'Vegan, ', 'Geteilt mit', '🍽']) expect(t).not.toContain(no);
    expect(t.trim().split('\n').pop()).toBe('Quelle: https://example.com/r');
  });
  it('Wochenplan-Text listet jeden Tag mit Bilanz', () => {
    const plan = generateWeek({ recipes: SEED_RECIPES, profile, pantry: [], packs: {}, weekStart: '2026-12-14' });
    const t = weekShareText(plan, byId, profile);
    expect(t).toContain('Wochenplan 14.12. – 20.12.2026');
    for (const d of ['Montag', 'Sonntag']) expect(t).toContain(d);
    expect(t).toContain('MEAL PREP');
    expect(t.match(/Protein geplant/g)).toHaveLength(7);
  });
});

it('Nährwerttabelle: Stückgewichte sind plausibel', () => {
  expect(FOOD_BY_ID.ei.pieceG).toBe(55);
  expect(matchFood('Rote Linsen')?.id).toBe('linsen');
  expect(matchFood('Kirschtomaten')?.id).toBe('tomate');
});
