import { SEED_RECIPES } from '../__fixtures__/recipes';
import { suggestKinds } from '../classify';
import { eventSources, newEvent, personalIntake, pregnancyRisks, rankEventRecipes } from '../events';
import { cleanMoments, customId, customMoments, hasMoment, inMoments, momentLabel, suggestMoments } from '../moments';
import { recipeShareText } from '../shareText';
import { dayBalance, generateWeek } from '../planner';
import { amountModelOf, amountText, batchFactor, batchNutrition, batchServings, entryIntake, isBatch, scaleBatch } from '../quantity';
import { defaultRules } from '../rules';
import { requirementsFromSources } from '../shopping';
import { Ingredient, Recipe, WeekPlan } from '../types';
import { defaultProfile } from '../../store/store';

const ing = (id: string, name: string, foodId: string | undefined, amount: number | undefined, unit: Ingredient['unit'] = 'g'): Ingredient => ({ id, name, foodId, amount, unit });
const base = (p: Partial<Recipe>): Recipe => ({
  id: 'r',
  title: 'Test',
  servings: 1,
  ingredients: [],
  steps: [],
  category: 'Salat',
  mealTypes: ['lunch'],
  tags: [],
  favorite: false,
  createdAt: 0,
  updatedAt: 0,
  ...p,
});

/** Beispiel aus der Anforderung: Mediterraner Nudelsalat */
const salad = base({
  id: 'nudelsalat',
  title: 'Mediterraner Nudelsalat',
  kinds: ['salad'],
  mealTypes: ['lunch', 'dinner'],
  ingredients: [ing('a', 'Glutenfreie Nudeln', 'nudeln_gf', 250), ing('b', 'Gurke', 'gurke', 1, 'Stück'), ing('c', 'Paprika', 'paprika', 2, 'Stück'), ing('d', 'Olivenöl', 'olivenoel', 3, 'EL'), ing('e', 'Salz', undefined, undefined, 'nach Geschmack')],
  steps: ['Nudeln kochen.', 'Alles mischen.'],
});

describe('Mengenmodell Rezeptmenge (Salate, Dips, Snackplatten)', () => {
  it('Salat ⇒ Original/doppelt, Kuchen ⇒ 12 Stücke, Inspiration ⇒ ohne Mengen, sonst Portionen', () => {
    expect(amountModelOf(salad)).toBe('batch');
    expect(amountModelOf(base({ kinds: ['cake'] }))).toBe('cake');
    expect(amountModelOf(base({ isIdea: true }))).toBe('inspiration');
    expect(amountModelOf(base({ kinds: ['lunch'] }))).toBe('servings');
    expect(isBatch(base({ kinds: ['dip'] }))).toBe(true);
    expect(isBatch(base({ kinds: ['platter'] }))).toBe(true);
  });
  it('bestehende Rezepte bleiben bei Portionen (keine neue Rezeptart ⇒ unverändert)', () => {
    for (const r of SEED_RECIPES) expect(isBatch(r)).toBe(false);
  });
  it('manuelle Wahl im Bearbeitungsmodus hat Vorrang (Salat als Hauptmahlzeit)', () => {
    expect(isBatch({ ...salad, amountModel: 'servings' })).toBe(false);
    expect(isBatch(base({ kinds: ['lunch'], amountModel: 'batch' }))).toBe(true);
  });
  it('doppelte Menge: alle Zutaten korrekt, Original unverändert, nie doppelt verdoppelt', () => {
    const d = scaleBatch(salad.ingredients, 2);
    expect(d.map((i) => i.amount)).toEqual([500, 2, 4, 6, undefined]);
    expect(salad.ingredients.map((i) => i.amount)).toEqual([250, 1, 2, 3, undefined]);
    // erneutes Umschalten rechnet immer vom Original
    expect(scaleBatch(salad.ingredients, batchFactor(salad, batchServings(salad, 2))).map((i) => i.amount)).toEqual([500, 2, 4, 6, undefined]);
    expect(scaleBatch(salad.ingredients, 1).map((i) => i.amount)).toEqual([250, 1, 2, 3, undefined]);
    expect(amountText(salad, batchServings(salad, 2))).toBe('Doppelte Menge');
  });
  it('Einkaufsliste übernimmt die gewählte Menge', () => {
    const ev = newEvent({ id: 'e', date: '2026-07-10', category: 'bbq', recipes: [{ recipeId: salad.id, servings: batchServings(salad, 2) }] });
    const req = requirementsFromSources(eventSources(ev, ev.date, 4, { [salad.id]: salad }));
    const nudeln = req.find((r) => /nudeln/i.test(r.name))!;
    expect(Object.values(nudeln.qty)[0]).toBe(500);
  });
  it('Nährwerte pro 100 g und für die gesamte Rezeptmenge – keine angenommene Portion', () => {
    const n = batchNutrition(salad);
    expect(n.grams).toBeGreaterThan(400);
    expect(n.per100).toBeDefined();
    expect(n.per100!.kcal).toBeCloseTo((n.total.kcal / n.grams) * 100, 5);
    expect(batchNutrition(salad, 2).total.kcal).toBeCloseTo(n.total.kcal * 2, 5);
  });
  it('persönliche Ziele: nur die eingetragene Verzehrmenge zählt, ohne Angabe nichts', () => {
    expect(entryIntake({ servings: 1 }, salad)).toEqual({ nutr: expect.objectContaining({ kcal: 0, protein: 0 }), unknown: true });
    const x = entryIntake({ servings: 2, eatGrams: 200 }, salad);
    expect(x.unknown).toBe(false);
    expect(x.nutr.kcal).toBeCloseTo(batchNutrition(salad).per100!.kcal * 2, 5);
    // doppelte Rezeptmenge ändert die persönliche Menge nicht
    expect(entryIntake({ servings: 1, eatGrams: 200 }, salad).nutr.kcal).toBeCloseTo(x.nutr.kcal, 5);
    const plan: WeekPlan = { weekStart: '2026-07-06', entries: [{ id: 'x', day: 0, slot: 'lunch', recipeId: salad.id, servings: 2, pinned: false }], batches: [], createdAt: 0, auto: false };
    const b = dayBalance(plan, 0, { [salad.id]: salad }, defaultProfile);
    expect(b.nutr.kcal).toBe(0);
    expect(b.missingValues.join(' ')).toMatch(/Verzehrmenge/);
  });
  it('der automatische Wochenplan plant keine Buffet-Mengen ein', () => {
    const plan = generateWeek({ recipes: [...SEED_RECIPES, salad], profile: defaultProfile, pantry: [], packs: {}, weekStart: '2026-07-06' });
    expect(plan.entries.some((e) => e.recipeId === salad.id)).toBe(false);
  });
  it('Teilen nennt die gewählte Menge', () => {
    const t = recipeShareText(salad, batchServings(salad, 2));
    expect(t).toMatch(/ZUTATEN \(Doppelte Menge\)/);
    expect(t).toMatch(/500 g Glutenfreie Nudeln/);
  });
  it('Rezeptart „Salat“ wird erkannt', () => {
    expect(suggestKinds(base({ title: 'Mediterraner Nudelsalat', ingredients: salad.ingredients }))).toContain('salad');
    expect(suggestKinds(base({ title: 'Cremiger Kräuterdip', ingredients: [ing('a', 'Frischkäse', 'frischkaese', 200)] }))).toContain('dip');
  });
});

describe('Genussmomente', () => {
  it('Vorschlag aus Titel und Rezeptart', () => {
    expect(suggestMoments({ title: 'Mini-Caprese-Spieße', tags: [], kinds: ['finger'] })).toEqual({ occasions: [], types: ['finger', 'antipasti'] });
    expect(suggestMoments({ title: 'Weihnachtlicher Frischkäse-Dip', tags: [], kinds: ['dip'] })).toEqual({ occasions: ['christmas'], types: ['dips'] });
    expect(suggestMoments({ title: 'Linsen-Dal', tags: [], kinds: ['lunch'] })).toBeUndefined();
  });
  it('mehrere Anlässe und Rezeptarten, eigene Kategorien, kein doppelter Datensatz', () => {
    const r = base({ moments: { occasions: ['girls', 'christmas', customId('Jubiläum')], types: ['finger', 'dips'] } });
    expect(inMoments(r)).toBe(true);
    expect(hasMoment(r, 'christmas') && hasMoment(r, 'dips')).toBe(true);
    expect(momentLabel(customId('Jubiläum'))).toBe('Jubiläum');
    expect(customMoments([r]).occasions).toEqual(['c:Jubiläum']);
    expect(cleanMoments({ occasions: [], types: [] })).toBeUndefined();
    expect(inMoments(base({}))).toBe(false);
  });
});

describe('Genussmomente in der Eventplanung', () => {
  const dip = base({ id: 'dip', title: 'Cremiger Kräuterdip', kinds: ['dip'], category: 'Dips & Aufstriche', ingredients: [ing('a', 'Frischkäse', 'frischkaese', 200), ing('b', 'Schnittlauch', 'schnittlauch', 10)], moments: { occasions: ['girls'], types: ['dips'] } });
  const lachs = base({ id: 'lachs', title: 'Räucherlachs-Röllchen', kinds: ['finger'], ingredients: [ing('a', 'Räucherlachs', undefined, 200), ing('b', 'Frischkäse', 'frischkaese', 100)], moments: { occasions: ['babyshower'], types: ['finger'] } });
  it('passende Rezepte aus den Genussmomenten werden zuerst vorgeschlagen', () => {
    const ev = newEvent({ id: 'g', date: '2026-12-18', category: 'girls', adults: 6 });
    const ranked = rankEventRecipes([...SEED_RECIPES, dip], ev, defaultRules());
    expect(ranked[0].recipe.id).toBe('dip');
    expect(ranked[0].reasons.join(' ')).toMatch(/Genussmoment: Mädelsabend/);
  });
  it('Babyparty: schwangerschaftsrelevante Zutaten werden markiert', () => {
    expect(pregnancyRisks(lachs)).toContain('Räucherlachs');
    expect(pregnancyRisks(dip)).toEqual([]);
    const ev = newEvent({ id: 'b', date: '2026-12-18', category: 'babyshower', adults: 8 });
    ev.req.must.pregnancy = true;
    const ranked = rankEventRecipes([lachs, dip], ev, defaultRules());
    const l = ranked.find((x) => x.recipe.id === 'lachs')!;
    expect(l.reasons.join(' ')).toMatch(/Schwangerschaft: Räucherlachs prüfen/);
  });
  it('Buffet-Mengen fließen nicht in die persönliche Bilanz', () => {
    const ev = newEvent({ id: 'm', date: '2026-12-18', category: 'girls', mode: 'extra', myPortion: 1, recipes: [{ recipeId: 'dip', servings: 2 }] });
    expect(personalIntake(ev, { day: 4, date: ev.date }, { dip })).toBeUndefined();
  });
});
