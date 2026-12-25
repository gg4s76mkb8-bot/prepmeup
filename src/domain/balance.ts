/**
 * Intelligenter Nährstoffausgleich je Person.
 *
 * - Unterscheidet geplante und tatsächlich verzehrte Mahlzeiten.
 * - Prüft Energie, Protein, Kohlenhydrate, Fett, Ballaststoffe, Gemüse/Obst täglich und
 *   Mikronährstoffe (Eisen, Calcium, Magnesium, Zink, Jod, Vitamin C, Vitamin D, B12, Folat, Omega-3)
 *   im mehrtägigen Durchschnitt – ohne exakte tägliche Erfüllung zu erzwingen.
 * - Vorschläge in fester Reihenfolge: 1. vorhandene Mahlzeit anpassen, 2. Vorrat nutzen,
 *   3. Beilage, 4. Snack, 5. weiteres Rezept.
 * - Keine Mangeldiagnosen, keine Supplemente als „notwendige Behandlung“.
 */
import { Diner, adaptForDiner, componentOf } from './adaptation';
import { FOOD_BY_ID, Food, Micro } from './foods';
import { Nutr, ZERO, add, recipeNutrition } from './nutrition';
import { entryIntake, isBatch } from './quantity';
import { Deviation, deviation } from './protein';
import { MICROS, MICRO_LABEL, MICRO_SOURCES_TEXT } from './references';
import { checkIngredient } from './rules';
import { checkForRules } from './suitability';
import { PantryItem, PlanEntry, Recipe, SLOTS, WeekPlan } from './types';
import { fmtNum } from './units';

export interface PersonTargets {
  protein?: number;
  kcal?: number;
  carbs?: number;
  fat?: number;
  fiber?: number;
  veg?: number;
  fruit?: number;
  /** Toleranz Protein (g) */
  tolerance?: number;
}

/** Zusätzliche persönliche Portion aus einem Ereignis (z. B. ein Stück Kuchen) */
export interface ExtraIntake {
  day: number;
  personId: string;
  nutrition: Nutr;
  label: string;
  eaten?: boolean;
}

export interface PersonDay {
  day: number;
  planned: Nutr;
  eaten: Nutr;
  /** Anzahl Mahlzeiten mit „gegessen“-Haken */
  eatenMeals: number;
  plannedMeals: number;
  micros: Micro[];
  estimated: boolean;
  deviations: Partial<Record<'protein' | 'kcal' | 'carbs' | 'fat' | 'fiber' | 'veg' | 'fruit', Deviation>>;
}

export const dinesAt = (e: PlanEntry, personId: string) => (e.people?.length ? e.people.includes(personId) : personId === 'me');

export function isAbsent(plan: WeekPlan, personId: string, day: number, slot: string) {
  return !!plan.absent?.[personId]?.includes(`${day}:${slot}`);
}

/** Nährwerte einer Person für einen Tag – mit individueller Portion und Varianten. */
export function personDay(plan: WeekPlan | undefined, day: number, diner: Diner, recipes: Record<string, Recipe>, targets: PersonTargets, extras: ExtraIntake[] = []): PersonDay {
  let planned = { ...ZERO };
  let eaten = { ...ZERO };
  let eatenMeals = 0;
  let plannedMeals = 0;
  let estimated = false;
  const micros = new Set<Micro>();
  for (const e of plan?.entries ?? []) {
    if (e.day !== day || !dinesAt(e, diner.id) || (plan && isAbsent(plan, diner.id, day, e.slot))) continue;
    const r = recipes[e.recipeId];
    if (!r) continue;
    const portion = e.portions?.[diner.id];
    const d = { ...diner, portion: portion ?? (e.people?.length ? diner.portion : e.servings) };
    const a = adaptForDiner(r, d, e.slot);
    // ohne Personenzuordnung: Portionszahl des Eintrags proportional (bisheriges Verhalten)
    const n = e.people?.length || portion ? a.nutrition : recipeNutrition({ ...r, servings: r.servings }).perServing;
    // Rezeptmenge (Salat, Dip, Platte): nur die angegebene Verzehrmenge zählt – sonst nichts
    const nn = isBatch(r) ? entryIntake(e, r).nutr : e.people?.length || portion ? n : scaleN(n, e.servings);
    planned = add(planned, nn);
    plannedMeals++;
    if (e.eaten?.[diner.id]) {
      eaten = add(eaten, nn);
      eatenMeals++;
    }
    if (a.estimated) estimated = true;
    for (const m of recipeNutrition(r).micro) micros.add(m);
  }
  for (const x of extras.filter((x) => x.day === day && x.personId === diner.id)) {
    planned = add(planned, x.nutrition);
    if (x.eaten) eaten = add(eaten, x.nutrition);
  }
  const tol = targets.tolerance ?? 10;
  const deviations: PersonDay['deviations'] = {};
  if (targets.protein) deviations.protein = deviation(Math.round(planned.protein), targets.protein, tol);
  if (targets.kcal) deviations.kcal = deviation(Math.round(planned.kcal), targets.kcal, Math.round(targets.kcal * 0.1), 'kcal');
  if (targets.carbs) deviations.carbs = deviation(Math.round(planned.carbs), targets.carbs, Math.round(targets.carbs * 0.15));
  if (targets.fat) deviations.fat = deviation(Math.round(planned.fat), targets.fat, Math.round(targets.fat * 0.2));
  if (targets.fiber) deviations.fiber = deviation(Math.round(planned.fiber), targets.fiber, 5);
  if (targets.veg) deviations.veg = deviation(Math.round(planned.veg), targets.veg, Math.round(targets.veg * 0.15));
  if (targets.fruit) deviations.fruit = deviation(Math.round(planned.fruit), targets.fruit, Math.round(targets.fruit * 0.2));
  return { day, planned, eaten, eatenMeals, plannedMeals, micros: [...micros], estimated, deviations };
}

const scaleN = (n: Nutr, k: number): Nutr => ({
  protein: n.protein * k,
  kcal: n.kcal * k,
  fat: n.fat * k,
  carbs: n.carbs * k,
  fiber: n.fiber * k,
  veg: n.veg * k,
  fruit: n.fruit * k,
});

export interface MicroCoverage {
  micro: Micro;
  label: string;
  /** Tage mit nennenswerter Quelle */
  days: number;
  ok: boolean;
  sources: string;
}

/** Mikronährstoffe im Wochenverlauf: Quelle an mindestens 3 von 7 Tagen gilt als berücksichtigt. */
export function microCoverage(days: PersonDay[], minDays = 3): MicroCoverage[] {
  return MICROS.map((m) => {
    const n = days.filter((d) => d.micros.includes(m)).length;
    return { micro: m, label: MICRO_LABEL[m], days: n, ok: n >= Math.min(minDays, days.length), sources: MICRO_SOURCES_TEXT[m] };
  });
}

export const MICRO_BALANCE_NOTE =
  'Mikronährstoffe werden über mehrere Tage betrachtet. Die Anzeige beruht auf eingeplanten Quellen und gerundeten Daten – sie ist keine Mengenbilanz und keine Mangeldiagnose. Nahrungsergänzungsmittel empfiehlt Prepmeup nicht automatisch; bei Fragen ärztlich oder fachlich beraten lassen.';

export type SuggestionKind = 'adjust' | 'pantry' | 'side' | 'snack' | 'recipe';
export const SUGGESTION_ORDER: SuggestionKind[] = ['adjust', 'pantry', 'side', 'snack', 'recipe'];

export interface BalanceSuggestion {
  kind: SuggestionKind;
  text: string;
  protein: number;
  entryId?: string;
  foodId?: string;
  recipeId?: string;
  grams?: number;
}

const SIDE_IDS = ['skyr', 'magerquark', 'huettenkaese', 'sojajoghurt', 'edamame', 'kichererbsen', 'ei', 'kuerbiskerne'];

const foodOk = (f: Food, diner: Diner) =>
  !!diner.rules && checkIngredient({ id: 'x', name: f.name, foodId: f.id, unit: 'g', amount: 100 }, diner.rules).every((x) => x.level === 'info');

/**
 * Vorschläge zum Schließen einer Proteinlücke (z. B. 140 g Ziel, 118 g geplant → 22 g).
 * Reihenfolge laut Briefing; jede Stufe liefert höchstens einen Vorschlag.
 */
export function suggestForGap(
  gap: number,
  day: number,
  plan: WeekPlan | undefined,
  diner: Diner,
  recipes: Record<string, Recipe>,
  pantry: PantryItem[],
): BalanceSuggestion[] {
  if (gap < 3 || !diner.rules) return [];
  const out: BalanceSuggestion[] = [];
  // 1) vorhandene Mahlzeit anpassen: Proteinkomponente der Mahlzeit mit der besten Proteindichte erhöhen
  const todays = (plan?.entries ?? []).filter((e) => e.day === day && dinesAt(e, diner.id));
  let bestAdj: BalanceSuggestion | undefined;
  for (const e of todays) {
    const r = recipes[e.recipeId];
    if (!r || checkForRules(r, diner.rules).status === 'unsuitable') continue;
    const protComp = r.ingredients.filter((i) => componentOf(i) === 'protein');
    if (!protComp.length) continue;
    const per = recipeNutrition({ ...r, ingredients: protComp, manualPerServing: undefined }).perServing.protein;
    if (per < 4) continue;
    const add = Math.min(gap, per * 0.75);
    const factor = Math.round((add / per) * 4) / 4 || 0.25;
    const sug: BalanceSuggestion = {
      kind: 'adjust',
      entryId: e.id,
      recipeId: r.id,
      protein: Math.round(per * factor),
      text: `${r.title}: Proteinkomponente um ${fmtNum(factor * 100)} % erhöhen (+${fmtNum(per * factor)} g Protein)`,
    };
    if (!bestAdj || sug.protein > bestAdj.protein) bestAdj = sug;
  }
  if (bestAdj) out.push(bestAdj);
  // 2) bereits eingekaufte Lebensmittel
  const pf = pantry
    .filter((p) => p.amount > 0)
    .map((p) => ({ p, f: FOOD_BY_ID[p.foodKey] }))
    .filter((x): x is { p: PantryItem; f: Food } => !!x.f && x.f.protein >= 8 && foodOk(x.f, diner))
    .sort((a, b) => b.f.protein - a.f.protein)[0];
  if (pf) {
    const g = Math.min(pf.p.unit === 'g' ? pf.p.amount : 250, Math.ceil(((gap / pf.f.protein) * 100) / 25) * 25);
    out.push({ kind: 'pantry', foodId: pf.f.id, grams: g, protein: Math.round((g * pf.f.protein) / 100), text: `Aus dem Vorrat: ${fmtNum(g)} g ${pf.f.name} (+${fmtNum((g * pf.f.protein) / 100)} g Protein)` });
  }
  // 3) Beilage
  const side = SIDE_IDS.map((id) => FOOD_BY_ID[id]).find((f) => f && foodOk(f, diner) && f.id !== pf?.f.id);
  if (side) {
    const g = side.id === 'ei' ? 110 : Math.min(250, Math.ceil(((gap / side.protein) * 100) / 25) * 25);
    out.push({ kind: 'side', foodId: side.id, grams: g, protein: Math.round((g * side.protein) / 100), text: `Beilage ergänzen: ${side.id === 'ei' ? '2 Eier' : `${fmtNum(g)} g ${side.name}`} (+${fmtNum((g * side.protein) / 100)} g Protein)` });
  }
  // 4) Snack aus der Rezeptsammlung
  const planned = new Set(todays.map((e) => e.recipeId));
  const cands = Object.values(recipes).filter((r) => !r.isIdea && !isBatch(r) && checkForRules(r, diner.rules!).status === 'suitable');
  const snack = cands
    .filter((r) => r.mealTypes.includes('snack') && !planned.has(r.id))
    .map((r) => ({ r, p: recipeNutrition(r).perServing.protein }))
    .filter((x) => x.p >= Math.min(8, gap * 0.4))
    .sort((a, b) => Math.abs(a.p - gap) - Math.abs(b.p - gap))[0];
  if (snack) out.push({ kind: 'snack', recipeId: snack.r.id, protein: Math.round(snack.p), text: `Snack: ${snack.r.title} (+${fmtNum(snack.p)} g Protein)` });
  // 5) weiteres Rezept – nur wenn die Lücke groß ist
  if (gap >= 20) {
    const extra = cands
      .filter((r) => !planned.has(r.id) && r.id !== snack?.r.id && SLOTS.some((s) => r.mealTypes.includes(s)))
      .map((r) => ({ r, p: recipeNutrition(r).perServing.protein }))
      .sort((a, b) => b.p - a.p)[0];
    if (extra) out.push({ kind: 'recipe', recipeId: extra.r.id, protein: Math.round(extra.p), text: `Weiteres Rezept: ${extra.r.title} (+${fmtNum(extra.p)} g Protein)` });
  }
  return out.sort((a, b) => SUGGESTION_ORDER.indexOf(a.kind) - SUGGESTION_ORDER.indexOf(b.kind));
}

/** Wochenbilanz einer Person. */
export function personWeek(plan: WeekPlan | undefined, diner: Diner, recipes: Record<string, Recipe>, targets: PersonTargets, extras: ExtraIntake[] = []) {
  const days = [0, 1, 2, 3, 4, 5, 6].map((d) => personDay(plan, d, diner, recipes, targets, extras));
  const withMeals = days.filter((d) => d.plannedMeals > 0);
  const avg = withMeals.length ? withMeals.reduce((s, d) => add(s, d.planned), ZERO) : ZERO;
  const n = Math.max(1, withMeals.length);
  const average: Nutr = scaleN(avg, 1 / n);
  return {
    days,
    average,
    proteinWeek: targets.protein ? deviation(Math.round(average.protein), targets.protein, targets.tolerance ?? 10) : undefined,
    micro: microCoverage(withMeals),
    estimated: days.some((d) => d.estimated),
  };
}
