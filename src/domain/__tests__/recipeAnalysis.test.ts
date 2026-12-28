/**
 * Zentrale Rezeptanalyse – verbindlicher Regressionstest „Tränchentorte“ und weitere Formate
 * (Zutatengruppen, Mengenzusätze, Backform/Stückzahl, Zeiten, Temperaturen, Nährwerte gesamt/pro Stück).
 */
import fs from 'fs';
import path from 'path';
import { textToDraft } from '../recipeScan';
import { classifyRecipe, suggestKinds } from '../classify';
import { checkSourceNutrition, ingredientBasis, recipeNutrition } from '../nutrition';
import { requirementsFromSources } from '../shopping';
import { durationsOf, tempsOf, yieldOf } from '../textImport';
import { NOT_IN_TEXT, aiToText, checkAgainstSource } from '../textAi';
import { recipeShareText } from '../shareText';
import type { Recipe } from '../types';

const fx = (f: string) => fs.readFileSync(path.join(__dirname, '../__fixtures__/text', f), 'utf8');
type Draft = ReturnType<typeof textToDraft>['draft'];
const asRecipe = (d: Draft, servings: number, extra: Partial<Recipe> = {}): Recipe => ({
  id: 'r1', title: d.title, servings, ingredients: d.ingredients.map(({ issues: _i, raw: _r, ...x }) => x), steps: d.steps,
  category: '', mealTypes: [], tags: [], favorite: false, createdAt: 1, updatedAt: 1, ...extra,
});

describe('Tränchentorte (verbindlicher Regressionstest)', () => {
  const { draft, extras } = textToDraft(fx('traenchentorte.txt'));
  const info = extras.info!;
  const byGroup = (g: string) => draft.ingredients.filter((i) => i.group === g);

  it('Titel, Kategorien Kuchen + Dessert', () => {
    expect(draft.title).toBe('Tränchentorte mit Mandarinen und Baiser');
    expect(info.kinds).toEqual(['cake', 'dessert']);
  });
  it('1 Kuchen mit 12 Stücken, Springform 26 cm – keine Portionsfrage', () => {
    expect(info.yield).toEqual({ form: 'Springform', size: '26 cm', pieces: 12 });
    expect(draft.servings).toBe(12);
  });
  it('Zeiten: 50 Min. Zubereitung, 70 Min. Backen (60 + 10), Abkühlen ohne erfundene Dauer', () => {
    expect(info.times).toMatchObject({ prep: 50, bake: 70, bakeParts: [60, 10], cool: true, approx: true });
    expect(draft.minutes).toBe(50);
    expect(extras.bakeTime).toBe('ca. 70 Min. (60 + 10 Min.)');
  });
  it('beide Backtemperaturen mit Heizart', () => {
    expect(info.temps).toEqual([{ c: 180, mode: 'Ober-/Unterhitze' }, { c: 160, mode: 'Heißluft' }]);
    expect(extras.temperature).toBe('180 °C Ober-/Unterhitze, 160 °C Heißluft');
  });
  it('3 Zutatengruppen, 17 Positionen (6 + 9 + 2)', () => {
    expect(info.groups.map((g) => g.name)).toEqual(['Für den Knetteig', 'Für die Quarkfüllung', 'Für das Baiser']);
    expect(draft.ingredients).toHaveLength(17);
    expect(byGroup('Für den Knetteig')).toHaveLength(6);
    expect(byGroup('Für die Quarkfüllung')).toHaveLength(9);
    expect(byGroup('Für das Baiser')).toHaveLength(2);
  });
  it('Mengen, Einheiten, Zusätze korrekt getrennt', () => {
    const f = (name: string, g?: string) => draft.ingredients.find((i) => i.name === name && (!g || i.group === g));
    expect(f('Backpulver')).toMatchObject({ amount: 1, unit: 'TL', note: 'gestrichen', foodId: 'backpulver' });
    expect(f('Vanillinzucker', 'Für den Knetteig')).toMatchObject({ amount: 1, unit: 'Päckchen' });
    expect(f('Vanillinzucker', 'Für die Quarkfüllung')).toMatchObject({ amount: 1, unit: 'Päckchen' });
    expect(f('Ei')).toMatchObject({ amount: 1, unit: 'Stück', note: 'Größe M', foodId: 'ei' });
    expect(f('Eigelb')).toMatchObject({ amount: 3, unit: 'Stück', note: 'Größe M', foodId: 'eigelb' });
    expect(f('Eiweiß')).toMatchObject({ amount: 3, unit: 'Stück', note: 'Größe M', foodId: 'eiweiss' });
    expect(f('Mandarinen')).toMatchObject({ amount: 1, unit: 'Dose', note: '285 g Abtropfgewicht', unitSize: { amount: 285, unit: 'g' } });
    expect(f('Speiseöl')).toMatchObject({ amount: 100, unit: 'ml' });
  });
  it('keine Überschriften, Zeiten, Nährwerte oder Sätze als Zutaten', () => {
    const names = draft.ingredients.map((i) => i.name).join(' | ');
    expect(names).not.toMatch(/Springform|Zeiten|Kategorien|Menge|Zubereitung|Backzeit|kcal|Nährwerte|auskühlen|Minuten/i);
    expect(draft.ingredients.every((i) => i.amount !== undefined)).toBe(true);
  });
  it('6 vollständige Zubereitungsschritte, Backphasen bleiben erhalten', () => {
    expect(draft.steps).toHaveLength(6);
    expect(draft.steps[0]).toMatch(/^Mehl und Backpulver mischen.*kurz kalt stellen\.$/);
    expect(draft.steps[3]).toMatch(/60 Minuten bei 180 °C Ober-\/Unterhitze.*160 °C Heißluft/);
    expect(draft.steps[4]).toMatch(/etwa 10 Minuten weiterbacken/);
  });
  it('Nährwerte gesamt und pro Stück getrennt, nicht doppelt gezählt, plausibel', () => {
    expect(info.nutritionSets).toEqual([
      { kcal: 4530, protein: 118, fat: 176, carbs: 584, per: 'recipe' },
      { kcal: 378, protein: 9.8, fat: 14.7, carbs: 48.7, per: 'piece' },
    ]);
    expect(checkSourceNutrition({ total: info.nutritionSets[0], perServing: info.nutritionSets[1], basis: '' }, 12)).toEqual([]);
  });
  it('keine Kennzeichnung glutenfrei, laktosefrei oder vegan', () => {
    expect(info.claims).toEqual([]);
    const r = asRecipe(draft, 12, { kinds: ['cake', 'dessert'] });
    const st = Object.fromEntries(classifyRecipe(r).map((c) => [c.id, c.state]));
    expect([st.glutenFree, st.lactoseFree, st.vegan]).toEqual(['no', 'no', 'no']);
    expect(suggestKinds(r)).toContain('cake');
  });
  it('Nährwerte aus den Zutaten berechenbar; Vorlage nur ergänzend und nur für unveränderte Zutaten', () => {
    const r = asRecipe(draft, 12, { kinds: ['cake'], pieces: 12 });
    const n = recipeNutrition(r);
    expect(n.unknown).toEqual([]);
    expect(n.perServing.kcal).toBeGreaterThan(300);
    expect(n.perServing.kcal).toBeLessThan(460);
    // Vorlage greift, wenn eine Zutat keine Werte liefert …
    const ings = [...r.ingredients, { id: 'x', name: 'Geheimzutat', amount: 1, unit: 'Stück' as const }];
    const src = { total: info.nutritionSets[0], perServing: info.nutritionSets[1], basis: ingredientBasis(ings) };
    const withSrc = recipeNutrition({ ...r, ingredients: ings, sourceNutrition: src });
    expect(withSrc.fromSource).toEqual(['kcal', 'protein', 'carbs', 'fat']);
    expect(withSrc.perServing.kcal).toBeCloseTo(378);
    // … aber nicht mehr nach einer Änderung der Zutaten
    const changed = recipeNutrition({ ...r, ingredients: [...ings, { id: 'y', name: 'Zucker', amount: 10, unit: 'g' as const }], sourceNutrition: src });
    expect(changed.fromSource).toEqual([]);
  });
  it('Einkaufsliste: gleiche Zutaten aus verschiedenen Gruppen zusammengerechnet', () => {
    const r = asRecipe(draft, 12, { kinds: ['cake'] });
    const req = requirementsFromSources([{ id: 's', kind: 'extra', label: 'x', recipeTitle: r.title, recipeId: r.id, ingredients: r.ingredients, people: ['me'] } as never], { everything: true });
    const sugar = req.find((x) => x.food?.id === 'zucker');
    expect(sugar?.qty).toEqual({ g: 325 });
    const vz = req.find((x) => x.food?.id === 'vanillezucker');
    expect(Object.values(vz!.qty)[0]).toBe(vz!.qty.g ? 16 : 2);
  });
});

describe('weitere Formate', () => {
  it('Blechkuchen (Markdown): Gruppen „Für den …“ und „Streusel:“, Blech mit Maß, 20 Stücke, Zeiten in einer Zeile', () => {
    const { draft, extras } = textToDraft(fx('streuselkuchen-blech.txt'));
    const info = extras.info!;
    expect(draft.title).toBe('Apfel-Streuselkuchen vom Blech');
    expect(info.yield).toMatchObject({ form: 'Backblech', size: '30 × 40 cm', pieces: 20 });
    expect(info.groups.map((g) => [g.name, g.lines.length])).toEqual([['Für den Hefeteig', 6], ['Für den Belag', 3], ['Streusel', 3]]);
    expect(draft.ingredients).toHaveLength(12);
    expect(info.times).toMatchObject({ prep: 25, bake: 40, rest: 60 });
    expect(info.temps).toEqual([{ c: 180, mode: 'Umluft' }]);
    expect(info.nutritionSets).toEqual([{ kcal: 290, protein: 4, fat: 10, carbs: 46, per: 'piece' }]);
    expect(draft.steps).toHaveLength(5);
  });
  it('Bowl mit Dressing: Gruppen ohne „Für“, Portionen, zwei Kategorien, Nährwerte pro Portion', () => {
    const { draft, extras } = textToDraft(fx('bowl-dressing.txt'));
    const info = extras.info!;
    expect(draft.servings).toBe(2);
    expect(info.kinds).toEqual(['lunch', 'dinner']);
    expect(info.times.prep).toBe(30);
    expect(info.groups.map((g) => [g.name, g.lines.length])).toEqual([['Bowl', 4], ['Dressing', 4]]);
    expect(draft.steps).toHaveLength(4);
    expect(info.nutritionSets).toEqual([{ kcal: 640, protein: 45, fat: 30, carbs: 50, per: 'serving' }]);
    expect(draft.ingredients.map((i) => i.name)).not.toContain('Bowl');
  });
  it('Hilfsfunktionen: Dauer, Temperatur, Menge', () => {
    expect(durationsOf('ca. 60 Minuten plus 10 Minuten')).toEqual([60, 10]);
    expect(durationsOf('1,5 Std.')).toEqual([90]);
    expect(tempsOf('Umluft 160 °C oder 180 °C Ober- und Unterhitze; Gas Stufe 3')).toEqual([{ c: 160, mode: 'Umluft' }, { c: 180, mode: 'Ober-/Unterhitze' }]);
    expect(yieldOf('Ergibt 24 Muffins')).toEqual({ pieces: 24 });
    expect(yieldOf('1 Kastenform (30 cm)')).toEqual({ form: 'Kastenform', size: '30 cm' });
    expect(yieldOf('Für 4 Personen')).toEqual({ servings: 4 });
  });
});

describe('KI-gestützte Gliederung (optional)', () => {
  const ai = {
    recipe: true,
    title: 'Tränchentorte mit Mandarinen und Baiser',
    categories: ['Kuchen', 'Dessert'],
    yield: '1 Springform (26 cm), 12 Stücke',
    times: ['Zubereitung: ca. 50 Minuten', 'Backzeit: ca. 60 Minuten plus 10 Minuten für das Baiser', 'Anschließend vollständig auskühlen lassen'],
    temperatures: ['180 °C Ober-/Unterhitze', '160 °C Heißluft'],
    groups: [
      { name: 'Für den Knetteig', ingredients: [{ amount: '1', unit: 'TL', name: 'Backpulver', note: 'gestrichen' }, { amount: '1', unit: null, name: 'Ei', note: 'Größe M' }] },
      { name: 'Für das Baiser', ingredients: [{ amount: '3', unit: null, name: 'Eiweiß', note: 'Größe M' }, { amount: '50', unit: 'g', name: 'Kokosraspeln', note: null }] },
    ],
    steps: ['Teig kneten.', 'Backen.'],
    nutrition: [{ scope: 'gesamt' as const, text: '4.530 kcal | 118 g Protein' }, { scope: 'pro Stück' as const, text: 'ca. 378 kcal | 9,8 g Protein' }],
    description: null,
    storage: null,
    notes: [],
  };
  it('Ergebnis läuft durch dieselbe Analyse (Gruppen, Zeiten, Temperaturen, Nährwerte)', () => {
    const { draft, extras } = textToDraft(aiToText(ai));
    const info = extras.info!;
    expect(draft.title).toBe('Tränchentorte mit Mandarinen und Baiser');
    expect(info.kinds).toEqual(['cake', 'dessert']);
    expect(info.yield).toMatchObject({ form: 'Springform', size: '26 cm', pieces: 12 });
    expect(info.times).toMatchObject({ prep: 50, bake: 70, cool: true });
    expect(info.temps).toHaveLength(2);
    expect(draft.ingredients.map((i) => [i.group, i.name, i.note])).toEqual([
      ['Für den Knetteig', 'Backpulver', 'gestrichen'],
      ['Für den Knetteig', 'Ei', 'Größe M'],
      ['Für das Baiser', 'Eiweiß', 'Größe M'],
      ['Für das Baiser', 'Kokosraspeln', undefined],
    ]);
    expect(info.nutritionSets.map((n) => [n.per, n.kcal])).toEqual([['recipe', 4530], ['piece', 378]]);
    expect(draft.steps).toEqual(['Teig kneten.', 'Backen.']);
  });
  it('Gegenprobe: was nicht im Originaltext steht, wird markiert', () => {
    const { draft } = textToDraft(aiToText(ai));
    expect(checkAgainstSource(draft.ingredients, fx('traenchentorte.txt'))).toBe(1);
    expect(draft.ingredients.find((i) => i.name === 'Kokosraspeln')?.issues).toContain(NOT_IN_TEXT);
    expect(draft.ingredients.find((i) => i.name === 'Eiweiß')?.issues).not.toContain(NOT_IN_TEXT);
  });
});

describe('Teilen mit Zutatengruppen', () => {
  it('Gruppen als Zwischenzeilen, Zusätze in Klammern', () => {
    const { draft } = textToDraft(fx('traenchentorte.txt'));
    const r = { id: 'r1', title: draft.title, servings: 12, pieces: 12, kinds: ['cake', 'dessert'], category: 'Kuchen', mealTypes: [], tags: [], favorite: false, ingredients: draft.ingredients.map(({ issues: _i, raw: _r, ...x }) => x), steps: draft.steps, createdAt: 0, updatedAt: 0 } as unknown as Recipe;
    const t = recipeShareText(r);
    expect(t).toMatch(/Für den Knetteig:\n• 150 g Weizenmehl/);
    expect(t).toMatch(/Für das Baiser:\n/);
    expect(t).toMatch(/1 TL Backpulver \(gestrichen\)/);
  });
});

it('Bring!-Kachel „Zucchini / 1 Stück“ bleibt eine Mengenangabe (keine Ausbeute)', () => {
  const { draft, extras } = textToDraft('Ofengemüse\nKarotten\n300 g\nZucchini\n1 Stück\nOlivenöl\n2 EL\nRosmarin\n1 Zweig');
  expect(draft.ingredients.map((i) => [i.amount, i.unit, i.name])).toEqual([[300, 'g', 'Karotten'], [1, 'Stück', 'Zucchini'], [2, 'EL', 'Olivenöl'], [1, 'Zweig', 'Rosmarin']]);
  expect(extras.info?.yield.pieces).toBeUndefined();
});
