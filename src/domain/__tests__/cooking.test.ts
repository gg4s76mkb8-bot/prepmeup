import fs from 'fs';
import path from 'path';
import { autoStepIngredients, cookSteps, fmtClock, gotoStep, pauseTimer, remainingOf, resetTimer, resumable, setTimerMinutes, startTimer, stepTimers, tickTimer, timerFrom, type CookSession } from '../cooking';
import { matchFood } from '../foods';
import { scaleIngredients } from '../nutrition';
import { textToDraft } from '../recipeScan';
import type { Ingredient, Recipe } from '../types';

const fx = (f: string) => fs.readFileSync(path.join(__dirname, '../__fixtures__/text', f), 'utf8');
const ing = (id: string, name: string, amount: number | undefined, unit: Ingredient['unit'], group?: string): Ingredient => ({ id, name, amount, unit, group, foodId: matchFood(name)?.id });
const recipe = (ingredients: Ingredient[], steps: string[], servings = 4): Recipe =>
  ({ id: 'r', title: 'Test', servings, ingredients, steps, kinds: ['dinner'], category: 'Abendessen', mealTypes: [], tags: [], favorite: false, createdAt: 0, updatedAt: 0 }) as Recipe;
const lines = (s: ReturnType<typeof cookSteps>[number]) => s.items.map((i) => [i.amount, i.name, i.detail].filter(Boolean).join(' '));

describe('Tränchentorte: Zutaten je Schritt', () => {
  const { draft } = textToDraft(fx('traenchentorte.txt'));
  const r = recipe(draft.ingredients.map(({ issues: _i, raw: _r, ...x }) => x), draft.steps, 12);
  const steps = cookSteps(r, r.ingredients, r.steps);
  it('6 Schritte mit Überschriften', () => {
    expect(steps.map((s) => s.title)).toEqual(['Knetteig zubereiten', 'Teig ausrollen', 'Quarkfüllung zubereiten', 'Backen', 'Baiser zubereiten', 'Abkühlen lassen']);
  });
  it('Knetteig, Quarkfüllung und Baiser getrennt – gleichnamige Zutaten aus der richtigen Gruppe', () => {
    expect(lines(steps[0])).toEqual(['150 g Weizenmehl', '1 TL Backpulver', '75 g Zucker', '1 Päckchen Vanillinzucker', '1 Stück Ei', '50 g Butter']);
    expect(steps[0].items.every((i) => i.group === 'Für den Knetteig')).toBe(true);
    expect(steps[1].items).toEqual([]);
    expect(lines(steps[2])).toEqual(['1 Dose Mandarinen', '500 g Magerquark', '150 g Zucker', '1 Päckchen Vanillinzucker', '3 Stück Eigelb', '1 Päckchen Vanillepuddingpulver', '100 ml Speiseöl', '3 TL Zitronensaft', '250 ml Milch']);
    expect(steps[2].items.every((i) => i.group === 'Für die Quarkfüllung')).toBe(true);
    expect(steps[3].items).toEqual([]);
    expect(lines(steps[4])).toEqual(['3 Stück Eiweiß', '100 g Feinkörniger Zucker']);
    expect(steps[4].items.map((i) => i.note)).toEqual(['Größe M', undefined]);
  });
  it('Timer: 60 Minuten backen, 10 Minuten weiterbacken – keine Temperatur als Zeit', () => {
    expect(steps[3].timers.map((t) => [t.label, t.minutes])).toEqual([['Backen', 60]]);
    expect(steps[4].timers.map((t) => [t.label, t.minutes])).toEqual([['Backen', 10]]);
    expect(steps[0].timers).toEqual([]);
  });
});

describe('Beispiele aus der Anforderung', () => {
  it('„Kartoffeln vorbereiten“ mit 500 g Kartoffeln', () => {
    const r = recipe([ing('k', 'Kartoffeln', 500, 'g'), ing('s', 'Salz', undefined, 'nach Gefühl')], ['Kartoffeln schälen und in kleine, gleichmäßige Würfel schneiden.', 'Die Kartoffeln in Salzwasser 20–25 Minuten kochen.']);
    const s = cookSteps(r, r.ingredients, r.steps);
    expect(s[0].title).toBe('Kartoffeln vorbereiten');
    expect(lines(s[0])).toEqual(['500 g Kartoffeln']);
    // zweite Erwähnung: nur Hinweis, keine erfundene Menge; Salz nach Gefühl
    expect(s[1].items.map((i) => [i.name, i.amount, i.detail])).toEqual([['Kartoffeln', '', 'aus Schritt 1'], ['Salz', 'Nach Gefühl', undefined]]);
    expect(s[1].timers[0]).toMatchObject({ label: 'Kochen', minutes: 20, options: [20, 25] });
  });
  it('„Teig vorbereiten“: 250 g Mehl, 4 Eier, 500 ml Milch – umgerechnet auf die gewählte Portionszahl', () => {
    const r = recipe([ing('m', 'Mehl', 250, 'g'), ing('e', 'Eier', 4, 'Stück'), ing('mi', 'Milch', 500, 'ml')], ['Mehl, Eier und Milch miteinander verrühren.'], 4);
    expect(cookSteps(r, r.ingredients, r.steps)[0]).toMatchObject({ title: 'Teig zubereiten' });
    expect(lines(cookSteps(r, r.ingredients, r.steps)[0])).toEqual(['250 g Mehl', '4 Stück Eier', '500 ml Milch']);
    expect(lines(cookSteps(r, scaleIngredients(r, 2), r.steps)[0])).toEqual(['125 g Mehl', '2 Stück Eier', '250 ml Milch']);
  });
  it('Teilmengen: eindeutige Angaben werden gezeigt, sonst „Ein Teil der …“ – nie erfunden', () => {
    const r = recipe(
      [ing('m', 'Mehl', 250, 'g'), ing('mi', 'Milch', 500, 'ml'), ing('z', 'Zucker', 100, 'g'), ing('b', 'Butter', 50, 'g')],
      ['Mehl mit der Hälfte der Milch glatt rühren.', 'Die restliche Milch und 60 g Zucker unterrühren. Einen Teil der Butter schmelzen.', 'Restlichen Zucker darüberstreuen, die übrige Butter in Flöckchen verteilen.'],
      4,
    );
    const s = cookSteps(r, scaleIngredients(r, 8), r.steps);
    expect(lines(s[0])).toEqual(['500 g Mehl', '500 ml Milch Hälfte von 1.000 ml']);
    expect(lines(s[1])).toEqual(['500 ml Milch Rest von 1.000 ml', '120 g Zucker von 200 g', 'Ein Teil Butter der 100 g']);
    expect(lines(s[2])).toEqual(['80 g Zucker Rest von 200 g', 'Rest Butter von 100 g']);
  });
  it('Alternativen/Ersatzprodukte: angezeigte Zutaten und Schritte werden verwendet', () => {
    const r = recipe([ing('mi', 'Milch', 500, 'ml')], ['Milch erwärmen.']);
    const shown = [{ ...r.ingredients[0], name: 'Haferdrink', foodId: matchFood('Haferdrink')?.id }];
    expect(lines(cookSteps(r, shown, ['Haferdrink erwärmen.'])[0])).toEqual(['500 ml Haferdrink']);
  });
  it('nie erwähnte Zutaten landen im Schritt ihrer Gruppe bzw. im ersten Schritt', () => {
    const r = recipe([ing('a', 'Paniermehl', 50, 'g', 'Für die Streusel'), ing('b', 'Mehl', 100, 'g', 'Für den Teig'), ing('c', 'Prise Muskat', 1, 'Prise')], ['Mehl verkneten.', 'Die Streusel darüber geben.']);
    const s = cookSteps(r, r.ingredients, r.steps);
    expect(s[1].items.map((i) => i.id)).toEqual(['a']);
    expect(s[0].items.map((i) => i.id).sort()).toEqual(['b', 'c']);
  });
  it('manuelle Zuordnung hat Vorrang; mehrfach zugeordnet ⇒ „Ein Teil“', () => {
    const r = recipe([ing('m', 'Mehl', 250, 'g'), ing('z', 'Zucker', 100, 'g')], ['Alles mischen.', 'Backen.']);
    expect(autoStepIngredients(r.steps, r.ingredients)).toEqual([['m', 'z'], []]);
    const s = cookSteps({ ...r, stepIngredients: [['m'], ['m', 'z']] }, r.ingredients, r.steps);
    expect(lines(s[0])).toEqual(['Ein Teil Mehl der 250 g']);
    expect(lines(s[1])).toEqual(['Ein Teil Mehl der 250 g', '100 g Zucker']);
  });
  it('Überschrift aus „Teig: …“ übernommen', () => {
    const r = recipe([ing('m', 'Mehl', 250, 'g')], ['Teig: Mehl und Wasser verkneten.']);
    expect(cookSteps(r, r.ingredients, r.steps)[0]).toMatchObject({ title: 'Teig', text: 'Mehl und Wasser verkneten.' });
  });
});

describe('Timer', () => {
  it('Zeitangaben erkennen: Minuten, Spannen, Stunden, Sekunden', () => {
    expect(stepTimers('Den Kuchen 45 Minuten bei 180 °C Ober-/Unterhitze backen.').map((t) => [t.label, t.minutes])).toEqual([['Backen', 45]]);
    expect(stepTimers('Den Teig 1 Std. gehen lassen.')[0]).toMatchObject({ label: 'Gehen lassen', minutes: 60 });
    expect(stepTimers('30 Sekunden rühren.')[0].minutes).toBe(0.5);
    expect(stepTimers('Für 4 Personen.')).toEqual([]);
  });
  it('Zeitstempel statt Hochzählen: Starten, Pausieren, Fortsetzen, Zurücksetzen, Anpassen, Ablauf', () => {
    let t = timerFrom(stepTimers('45 Minuten backen.', 3)[0], 3);
    expect(fmtClock(remainingOf(t, 0))).toBe('45:00');
    t = startTimer(t, 1000);
    expect(fmtClock(remainingOf(t, 1000 + 61_000))).toBe('43:59');
    t = pauseTimer(t, 1000 + 600_000);
    expect(t.state).toBe('paused');
    expect(remainingOf(t, 9e9)).toBe(35 * 60000);
    t = startTimer(t, 2e6);
    expect(tickTimer(t, 2e6 + 35 * 60000).state).toBe('done');
    expect(resetTimer(t)).toMatchObject({ state: 'idle', remainingMs: 45 * 60000 });
    expect(setTimerMinutes(t, 50, 0)).toMatchObject({ state: 'running', remainingMs: 50 * 60000, endsAt: 50 * 60000 });
    expect(fmtClock(65 * 60000)).toBe('1:05:00');
  });
});

describe('Kochfortschritt', () => {
  const s: CookSession = { recipeId: 'r', step: 0, done: [], servings: 4, total: 6, timers: [], startedAt: 0, updatedAt: 0 };
  it('vorwärts springen markiert übersprungene Schritte als erledigt, zurück behält sie', () => {
    const a = gotoStep(s, 3, 1);
    expect(a).toMatchObject({ step: 3, done: [0, 1, 2] });
    expect(gotoStep(a, 1, 2)).toMatchObject({ step: 1, done: [0, 1, 2] });
    expect(gotoStep(a, 6, 3).step).toBe(6);
  });
  it('Weiterkochen nur bei begonnenem, aktuellem Fortschritt mit gleicher Schrittzahl', () => {
    expect(resumable(s, 6, 1)).toBe(false);
    const a = gotoStep(s, 2, 10);
    expect(resumable(a, 6, 20)).toBe(true);
    expect(resumable(a, 5, 20)).toBe(false);
    expect(resumable(a, 6, 10 + 4 * 864e5)).toBe(false);
  });
});
