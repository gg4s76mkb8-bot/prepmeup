/**
 * Abnahmetests aus dem „Prepmeup – Ernährungsbriefing“ (Version 1.0, Kapitel 06)
 * plus Prüfungen der übrigen verbindlichen Regeln.
 */
import { recipeNutrition, nutritionFor } from '../nutrition';
import { dayBalance, dayHints, generateWeek, planHints, poolInfo, suggestSupplement, weekSummary } from '../planner';
import { deviation, energyEstimate, mealTargets, proteinTarget } from '../protein';
import { autoPlannable, checkRecipe, glutenOf, histamineOf, GLUTEN_NOTE } from '../rules';
import { SEED_RECIPES } from '../__fixtures__/recipes';
import { bringExportText, buildShoppingList, requirements } from '../shopping';
import { mealPrepPlan, MEALPREP_SAFETY, HISTAMINE_PREP_NOTE } from '../mealprep';
import { printHtml } from '../print';
import { weekShareText } from '../shareText';
import { Ingredient, Profile, Recipe, SLOTS, WeekPlan } from '../types';
import { BRIEF_PROFILE, defaultProfile } from '../../store/store';

const brief: Profile = { ...defaultProfile, ...BRIEF_PROFILE, age: 30, onboarded: true };
const byId: Record<string, Recipe> = Object.fromEntries(SEED_RECIPES.map((r) => [r.id, r]));
const week = '2026-12-14';

let n = 0;
const ing = (name: string, amount: number | undefined, unit: Ingredient['unit'], foodId?: string, extra: Partial<Ingredient> = {}): Ingredient => ({
  id: `t${n++}`,
  name,
  amount,
  unit,
  foodId,
  ...extra,
});
const recipe = (id: string, ingredients: Ingredient[], extra: Partial<Recipe> = {}): Recipe => ({
  id,
  title: id,
  servings: 1,
  ingredients,
  steps: ['Zubereiten'],
  category: 'Hauptgericht',
  mealTypes: ['lunch', 'dinner'],
  tags: [],
  favorite: false,
  createdAt: 0,
  updatedAt: 0,
  ...extra,
});
const planWith = (entries: WeekPlan['entries'], batches: WeekPlan['batches'] = []): WeekPlan => ({ weekStart: week, entries, batches, createdAt: 0, auto: false });

describe('Abnahme 1: Proteinziel', () => {
  it('70 kg × 2,0 ergibt exakt 140 g Protein pro Tag; 75 kg ergeben 150 g', () => {
    expect(proteinTarget(brief).target).toBe(140);
    expect(proteinTarget(brief).exact).toBe(140);
    expect(proteinTarget({ ...brief, weightKg: 75 }).target).toBe(150);
  });
  it('Beispielverteilung 35 / 40 / 40 / 25 g', () => {
    expect(mealTargets(140, brief.mealShares)).toEqual({ breakfast: 35, lunch: 40, dinner: 40, snack: 25 });
  });
  it('Toleranz ±10 g: Abweichungen werden transparent angezeigt', () => {
    expect(deviation(131, 140, 10).status).toBe('within');
    expect(deviation(129, 140, 10)).toMatchObject({ status: 'below', text: '11 g unter dem Ziel' });
    expect(deviation(152, 140, 10)).toMatchObject({ status: 'above', text: '12 g über dem Ziel' });
    expect(deviation(129, 140, 12).status).toBe('within'); // konfigurierbar
  });
  it('optionale Energieschätzung nach Mifflin-St Jeor, ohne Defizit', () => {
    const e = energyEstimate(brief)!; // 10×70 + 6,25×185 − 5×30 − 161 = 1545,25
    expect(e.bmr).toBeCloseTo(1545.25, 2);
    expect(e.tdee).toBeCloseTo(1545.25 * 1.6, 2);
    expect(energyEstimate({ ...brief, heightCm: undefined })).toBeUndefined();
    expect(energyEstimate({ ...brief, sex: 'male' })!.bmr).toBeCloseTo(1711.25, 2);
  });
});

describe('Abnahme 2: Gluten (strenger Modus)', () => {
  it('Rezept mit Dinkelmehl wird nicht freigegeben', () => {
    const r = recipe('dinkel', [ing('Dinkelmehl', 200, 'g', 'dinkelmehl'), ing('Eier', 2, 'Stück', 'ei')]);
    const c = checkRecipe(r, brief.rules);
    expect(c.status).toBe('blocked');
    expect(c.issues[0].text).toMatch(/glutenhaltig/);
    expect(autoPlannable(r, brief.rules)).toBe(false);
  });
  it('Dinkel auch ohne Lebensmittel-Zuordnung (Freitext) wird erkannt', () => {
    expect(glutenOf(ing('Dinkelvollkornmehl Type 1050', 100, 'g'))).toBe('contains');
    expect(glutenOf(ing('Buchweizenmehl', 100, 'g', 'buchweizenmehl'))).toBe('free');
  });
  it('nicht als glutenfrei bestätigter Hafer wird nicht freigegeben – bestätigter schon', () => {
    const oats = recipe('hafer', [ing('Haferflocken', 60, 'g', 'haferflocken')]);
    expect(checkRecipe(oats, brief.rules).status).toBe('review');
    expect(autoPlannable(oats, brief.rules)).toBe(false);
    const confirmed = recipe('hafer2', [ing('Haferflocken', 60, 'g', 'haferflocken', { glutenFreeConfirmed: true })]);
    expect(autoPlannable(confirmed, brief.rules)).toBe(true);
    expect(autoPlannable(recipe('hafer3', [ing('Haferflocken, glutenfrei', 60, 'g', 'haferflocken_gf')]), brief.rules)).toBe(true);
  });
  it('unbekannte Zutaten, Brühe und Gewürzmischungen werden nicht als sicher freigegeben', () => {
    expect(checkRecipe(recipe('u', [ing('Zauberpulver', 5, 'g')]), brief.rules).status).toBe('review');
    expect(glutenOf(ing('Gemüsebrühe', 1, 'TL', 'gemuesebruehe'))).toBe('check');
    expect(glutenOf(ing('Currypulver', 1, 'TL', 'gewuerz'))).toBe('check');
    expect(glutenOf(ing('Salz', 1, 'Prise', 'gewuerz'))).toBe('free');
  });
  it('Hinweis zur EU-Kennzeichnung (≤ 20 mg/kg)', () => {
    expect(GLUTEN_NOTE).toMatch(/20 mg Gluten\/kg/);
  });
});

describe('Abnahme 3: Schwein, Sperren, Histamin', () => {
  it('Rezept mit Schwein wird ausgeschlossen', () => {
    const r = recipe('schwein', [ing('Schweinefilet', 300, 'g', 'schwein')]);
    expect(checkRecipe(r, brief.rules).status).toBe('blocked');
    expect(checkRecipe(recipe('speck', [ing('Bacon-Würfel', 50, 'g')]), brief.rules).issues.map((i) => i.rule)).toContain('pork');
  });
  it('individuell gesperrte Zutat wird ausgeschlossen', () => {
    const rules = { ...brief.rules, blocked: [{ key: 'zucchini', name: 'Zucchini' }] };
    const c = checkRecipe(byId.seed_ruehrei, rules);
    expect(c.status).toBe('blocked');
    expect(c.issues.some((i) => i.rule === 'blocked')).toBe(true);
  });
  it('fermentierter Sojajoghurt mit unklarem Status wird im strengen Histaminmodus nicht vorgeschlagen', () => {
    const soy = recipe('soja', [ing('Sojajoghurt', 200, 'g', 'sojajoghurt'), ing('Heidelbeeren', 100, 'g', 'heidelbeeren')], { mealTypes: ['breakfast'] });
    expect(histamineOf(soy.ingredients[0], brief.rules).state).toBe('unclear');
    expect(checkRecipe(soy, brief.rules).status).toBe('review');
    for (let i = 0; i < 4; i++) {
      const plan = generateWeek({ recipes: [...SEED_RECIPES, soy], profile: brief, pantry: [], packs: {}, weekStart: week, seed: String(i) });
      const used = plan.entries.map((e) => [...SEED_RECIPES, soy].find((r) => r.id === e.recipeId)!);
      expect(used.some((r) => r.ingredients.some((x) => x.foodId === 'sojajoghurt'))).toBe(false);
    }
    // nach bestätigter Verträglichkeit wird er wieder freigegeben
    const ok = { ...brief.rules, tolerances: { sojajoghurt: 'ok' as const } };
    expect(checkRecipe(soy, ok).status).toBe('ok');
  });
  it('Unverträgliches (gereifter Käse, Sojasauce, Essig, Räucherfisch) wird ausgeschlossen; „mark“-Modus kennzeichnet Unklares nur', () => {
    for (const x of [ing('Parmesan', 20, 'g', 'parmesan'), ing('Sojasauce', 1, 'EL', 'tamari'), ing('Balsamico', 1, 'EL', 'essig'), ing('Räucherlachs', 100, 'g', 'raeucherlachs')])
      expect(checkRecipe(recipe('x', [x]), brief.rules).status).toBe('blocked');
    const tomato = recipe('t', [ing('Tomaten', 200, 'g', 'tomate')]);
    expect(checkRecipe(tomato, brief.rules).status).toBe('review');
    expect(checkRecipe(tomato, { ...brief.rules, histamine: 'mark' }).status).toBe('ok');
    expect(checkRecipe(tomato, { ...brief.rules, histamine: 'mark' }).issues[0].level).toBe('info');
    expect(checkRecipe(tomato, { ...brief.rules, tolerances: { tomate: 'no' } }).status).toBe('blocked');
  });
  it('Ergänzungsvorschläge folgen denselben Regeln', () => {
    const s = suggestSupplement(20, brief, [], undefined, byId)!;
    expect(['magerquark', 'huettenkaese', 'ei', 'kuerbiskerne', 'mandeln']).toContain(s.food.id);
  });
});

describe('Abnahme 4: Gemüse und Obst', () => {
  it('300 g Brokkoli + 300 g Karotten + 200 g Kartoffeln = 600 g anrechenbares Gemüse; Obst separat', () => {
    const r = recipe('veg', [
      ing('Brokkoli', 300, 'g', 'brokkoli'),
      ing('Karotten', 300, 'g', 'karotte'),
      ing('Kartoffeln', 200, 'g', 'kartoffel'),
      ing('Apfel', 150, 'g', 'apfel'),
      ing('Reis', 80, 'g', 'reis'),
    ]);
    const nut = recipeNutrition(r).total;
    expect(nut.veg).toBe(600);
    expect(nut.fruit).toBe(150);
  });
  it('Ballaststoffe, Fett und Kohlenhydrate werden je 100 g berechnet', () => {
    const r = recipe('fib', [ing('Haferflocken, glutenfrei', 100, 'g', 'haferflocken_gf')]);
    const t = recipeNutrition(r).total;
    expect(t).toMatchObject({ protein: 13.5, kcal: 370, fat: 7, carbs: 59, fiber: 10 });
  });
});

describe('Abnahme 5: Portionen verdoppeln', () => {
  it('verdoppelt Einkaufsbedarf und Gesamtnährwerte, nicht die Werte pro Portion', () => {
    const r = byId.seed_rindbowl;
    const one = nutritionFor(r, r.servings);
    const two = nutritionFor(r, r.servings * 2);
    expect(two.total.protein).toBeCloseTo(one.total.protein * 2, 6);
    expect(two.total.veg).toBeCloseTo(one.total.veg * 2, 6);
    expect(two.perServing.protein).toBeCloseTo(one.perServing.protein, 6);
    const p1 = planWith([{ id: 'a', day: 0, slot: 'lunch', recipeId: r.id, servings: 2, pinned: false }]);
    const p2 = planWith([{ id: 'a', day: 0, slot: 'lunch', recipeId: r.id, servings: 4, pinned: false }]);
    const g1 = requirements(p1, byId).find((x) => x.key === 'rind')!.qty.g;
    const g2 = requirements(p2, byId).find((x) => x.key === 'rind')!.qty.g;
    expect(g2).toBeCloseTo(g1 * 2, 6);
    // Personenzahl skaliert ebenso
    expect(requirements(p1, byId, 2).find((x) => x.key === 'rind')!.qty.g).toBeCloseTo(g1 * 2, 6);
    // Tagesbilanz pro Person bleibt bei mehr Personen gleich
    expect(dayBalance(p1, 0, byId, { ...brief, people: 3 }).nutr.protein).toBeCloseTo(dayBalance(p1, 0, byId, brief).nutr.protein);
  });
});

describe('Abnahme 6: Einkaufsliste zusammenführen', () => {
  it('150 g + 200 g Zucchini ergeben genau eine Position mit 350 g', () => {
    const a = recipe('a', [ing('Zucchini', 150, 'g', 'zucchini')]);
    const b = recipe('b', [ing('Zucchini', 200, 'g', 'zucchini')]);
    const plan = planWith([
      { id: '1', day: 0, slot: 'lunch', recipeId: 'a', servings: 1, pinned: false },
      { id: '2', day: 1, slot: 'dinner', recipeId: 'b', servings: 1, pinned: false },
    ]);
    const items = buildShoppingList(plan, { a, b }, [], {});
    const z = items.filter((i) => i.name.startsWith('Zucchini'));
    expect(z).toHaveLength(1);
    expect(z[0].lines).toHaveLength(1);
    expect(z[0].lines[0]).toMatchObject({ unit: 'g', need: 350 });
    expect(bringExportText(items)).toBe('Zucchini 350 g');
  });
  it('exakter Bedarf und gerundete Einkaufsmenge getrennt; Bring!-Export ohne Duplikate', () => {
    const plan = planWith([
      { id: '1', day: 0, slot: 'breakfast', recipeId: 'seed_chia', servings: 1, pinned: false },
      { id: '2', day: 1, slot: 'breakfast', recipeId: 'seed_porridge', servings: 1, pinned: false },
    ]);
    const items = buildShoppingList(plan, byId, [], {});
    const quark = items.find((i) => i.key === 'magerquark')!;
    expect(quark.lines[0].need).toBe(300); // 150 + 150
    expect(quark.lines[0].buy).toBe(500); // optional gerundet auf Packung
    const text = bringExportText(items);
    const lines = text.split('\n');
    expect(new Set(lines.map((l) => l.split(' ')[0])).size).toBe(lines.length);
    expect(lines).toContain('Magerquark 300 g');
    expect(bringExportText(items, { rounded: true }).split('\n')).toContain('Magerquark 500 g');
    expect(text).not.toMatch(/Zimt|Gewürze/); // Basics/Gewürze nicht exportiert
  });
});

describe('Abnahme 7: sichtbare Hinweise, keine stille Lockerung', () => {
  it('fehlende Nährwerte erzeugen einen Hinweis; unbekannt ≠ 0', () => {
    const r = recipe('miss', [ing('Hähnchenbrust', 200, 'g', 'haehnchen'), ing('Geheimzutat', 30, 'g'), ing('Kokosdrink', 100, 'ml')]);
    const nut = recipeNutrition(r);
    expect(nut.provisional).toBe(true);
    expect(nut.missing.map((m) => m.reason)).toEqual(['Nährwert fehlt', 'Nährwert fehlt']);
    const flüssig = recipeNutrition(recipe('fl', [{ ...ing('Saft', 200, 'ml'), foodId: 'apfel' }]));
    expect(flüssig.missing[0].reason).toBe('Dichte fehlt'); // Flüssigkeit ohne Dichte nicht umrechnen
    const plan = planWith([{ id: '1', day: 0, slot: 'lunch', recipeId: 'miss', servings: 1, pinned: false }]);
    const hints = dayHints(dayBalance(plan, 0, { miss: r }, brief));
    expect(hints.some((h) => h.startsWith('Nährwerte unvollständig'))).toBe(true);
  });
  it('nicht erfüllbare Zielkombination: Hinweis statt Lockerung', () => {
    // nur unpassende Rezepte → Plan bleibt leer und meldet das
    const only = [byId.seed_bolo, byId.seed_dal, byId.seed_tempeh];
    const plan = generateWeek({ recipes: only, profile: brief, pantry: [], packs: {}, weekStart: week });
    expect(plan.entries).toHaveLength(0);
    const hints = planHints(plan, Object.fromEntries(only.map((r) => [r.id, r])), brief);
    expect(hints.join(' ')).toMatch(/nicht automatisch eingeplant/);
    expect(hints.join(' ')).toMatch(/kein freigegebenes Rezept/);
  });
});

describe('Automatische Planung mit dem Beispielprofil', () => {
  const plan = generateWeek({ recipes: SEED_RECIPES, profile: brief, pantry: [], packs: {}, weekStart: week });
  it('7 Tage mit Frühstück, Mittag, Abend und mindestens einem Snack – nur freigegebene Rezepte', () => {
    for (let d = 0; d < 7; d++) for (const s of SLOTS) expect(plan.entries.some((e) => e.day === d && e.slot === s)).toBe(true);
    for (const e of plan.entries) expect(checkRecipe(byId[e.recipeId], brief.rules).status).toBe('ok');
    const used = new Set(plan.entries.map((e) => e.recipeId));
    expect(used.size).toBeGreaterThanOrEqual(10); // abwechslungsreich
  });
  it('erreicht Protein (±10 g) und Gemüse im Wochenschnitt', () => {
    const sum = weekSummary(plan, byId, brief);
    expect(sum.plannedDays).toBe(7);
    expect(sum.protein.status).not.toBe('below');
    expect(sum.daysProteinOk).toBeGreaterThanOrEqual(6);
    expect(sum.avg.veg).toBeGreaterThanOrEqual(450);
  });
  it('enthält kein Schwein, keine glutenhaltigen oder unklaren Zutaten', () => {
    const ids = plan.entries.flatMap((e) => byId[e.recipeId].ingredients.map((i) => i.foodId));
    for (const bad of ['schwein', 'speck', 'salami', 'dinkelmehl', 'haferflocken', 'sojajoghurt', 'tomate', 'spinat', 'tamari', 'lachs']) expect(ids).not.toContain(bad);
  });
});

describe('Abnahme 8: Wochenplan zeigt Werte, Abweichungen, Lagerhinweise und exportierbare Einkaufsliste', () => {
  const plan = generateWeek({ recipes: SEED_RECIPES, profile: brief, pantry: [], packs: {}, weekStart: week });
  it('Tages- und Wochenwerte mit Abweichung im geteilten Text', () => {
    const text = weekShareText(plan, byId, brief);
    expect(text).toMatch(/Protein geplant: .* von 140 g/);
    expect(text).toMatch(/WOCHE/);
    expect(text).toMatch(/Durchschnitt/);
    expect(text).toMatch(/LAGERUNG/);
  });
  it('Meal Prep: Sonntag, Mengen, Schritte, Zeit, beschriftete Portionen, Sicherheitsregeln', () => {
    const mp = mealPrepPlan(plan, byId, brief);
    expect(mp.sessions[0].cookDay).toBe(-1);
    const t = mp.sessions[0].tasks[0];
    expect(t.ingredients.length).toBeGreaterThan(2);
    expect(t.steps.length).toBeGreaterThan(2);
    expect(mp.sessions[0].minutesText).toMatch(/ca\. \d+ Min\./);
    expect(t.labels[0].text).toMatch(/^Mo · Mittagessen · /);
    // histaminarm: nicht tagelang im Kühlschrank → Dienstag-Portion einfrieren
    expect(t.labels.find((l) => l.day === 1)!.storage).toBe('Tiefkühler');
    expect(mp.safety).toEqual(MEALPREP_SAFETY);
    expect(MEALPREP_SAFETY.join(' ')).toMatch(/zwei Stunden/);
    expect(MEALPREP_SAFETY.join(' ')).toMatch(/Reis/);
    expect(MEALPREP_SAFETY.join(' ')).toMatch(/nur einmal aufwärmen/);
    expect(mp.histamineNote).toBe(HISTAMINE_PREP_NOTE);
    expect(mp.fresh.every((f) => f.slot === 'dinner')).toBe(true);
  });
  it('druckfähige A4-Seiten: Woche, Rezepte, Einkauf, Meal Prep', () => {
    const items = buildShoppingList(plan, byId, [], {});
    const html = printHtml(['week', 'recipes', 'shopping', 'mealprep'], plan, byId, brief, items);
    expect(html).toMatch(/@page \{ size: A4/);
    for (const t of ['Wochenübersicht', 'Rezepte', 'Einkaufsliste', 'Meal Prep', 'Lebensmittelsicherheit', 'Allergene', 'Lagerung']) expect(html).toContain(t);
  });
  it('Rezeptprüfung liefert Allergene und Histamin-Hinweise', () => {
    const c = checkRecipe(byId.seed_waffeln, brief.rules);
    expect(c.status).toBe('ok');
    expect(c.allergens).toEqual(expect.arrayContaining(['eggs', 'milk']));
    expect(c.allergens).not.toContain('gluten');
    expect(c.notes.join(' ')).toMatch(/Histamin/);
  });
  it('Pool-Übersicht nennt die Ausschlussgründe', () => {
    const info = poolInfo(SEED_RECIPES, brief);
    expect(info.released).toBeGreaterThanOrEqual(15);
    expect(info.reasons.Histamin).toBeGreaterThan(0);
    expect(info.reasons.Gluten).toBeGreaterThan(0);
  });
});
