/**
 * Wochenübersicht: kompakte Ziele (Protein, Gemüse, Obst) und gebündelte, lösungsorientierte Hinweise.
 * Die Ausschlusslogik (checkRecipe/poolInfo) bleibt unverändert – hier wird nur zusammengefasst.
 */
import { DAY_SHORT } from './dates';
import { alternativesText, meatBudget, meatMealCount } from './lowMeat';
import { plannable, poolInfo, weekSummary } from './planner';
import { checkRecipe, rulesOf } from './rules';
import { Profile, Recipe, SLOTS, Slot, WeekPlan } from './types';
import { fmtNum } from './units';

const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const MONTHS_SHORT = ['Jan.', 'Feb.', 'März', 'Apr.', 'Mai', 'Juni', 'Juli', 'Aug.', 'Sept.', 'Okt.', 'Nov.', 'Dez.'];

const parse = (ymd: string) => {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, m - 1, d);
};

/** „21. – 27. Dezember“ · „28. Dez. – 3. Jan. 2027“ (Jahr nur, wenn es vom aktuellen abweicht). */
export function weekRangeLabel(weekStart: string, today = new Date()): string {
  const a = parse(weekStart);
  const b = new Date(a.getFullYear(), a.getMonth(), a.getDate() + 6);
  const year = b.getFullYear() !== today.getFullYear() || a.getFullYear() !== today.getFullYear() ? ` ${b.getFullYear()}` : '';
  if (a.getMonth() === b.getMonth()) return `${a.getDate()}. – ${b.getDate()}. ${MONTHS[b.getMonth()]}${year}`;
  return `${a.getDate()}. ${MONTHS_SHORT[a.getMonth()]} – ${b.getDate()}. ${MONTHS_SHORT[b.getMonth()]}${year}`;
}

/** „Mittwoch, 23. Dezember“ */
export function dayHeading(weekStart: string, day: number, long: string[]): string {
  const a = parse(weekStart);
  const d = new Date(a.getFullYear(), a.getMonth(), a.getDate() + day);
  return `${long[day]}, ${d.getDate()}. ${MONTHS[d.getMonth()]}`;
}

export interface GoalValue {
  /** geplant über die Woche */
  value: number;
  /** Wochenziel = Tagesziel × 7 */
  goal: number;
  /** 0 … (kann > 1 sein) */
  pct: number;
}

export interface WeekGoals {
  protein: GoalValue;
  veg: GoalValue;
  fruit: GoalValue;
  mealCount: number;
  plannedDays: number;
  provisional: boolean;
  message: string;
}

const gv = (value: number, daily: number): GoalValue => {
  const goal = Math.max(0, daily) * 7;
  return { value, goal, pct: goal > 0 ? value / goal : 0 };
};

/** Geplante (nicht verzehrte) Wochenwerte im Verhältnis zu den individuellen Tageszielen × 7. */
export function weekGoals(plan: WeekPlan | undefined, recipes: Record<string, Recipe>, profile: Profile): WeekGoals {
  const sum = weekSummary(plan, recipes, profile);
  const tot = sum.days.reduce((a, d) => ({ protein: a.protein + d.nutr.protein, veg: a.veg + d.nutr.veg, fruit: a.fruit + d.nutr.fruit }), { protein: 0, veg: 0, fruit: 0 });
  const d0 = sum.days[0];
  const g = {
    protein: gv(tot.protein, d0.target),
    veg: gv(tot.veg, d0.vegGoal),
    fruit: gv(tot.fruit, d0.fruitGoal),
  };
  const mealCount = sum.days.reduce((a, d) => a + d.mealCount, 0);
  const pcts = [g.protein, g.veg, g.fruit].filter((x) => x.goal > 0).map((x) => x.pct);
  const min = pcts.length ? Math.min(...pcts) : 0;
  // kein künstliches Lob ohne eingeplante Mahlzeiten
  const message = mealCount === 0 ? 'Zeit für eine leckere Woche.' : min >= 0.85 ? 'Du bist auf einem guten Weg!' : min >= 0.6 ? 'Deine Woche nimmt Form an.' : 'Mit kleinen Ergänzungen erreichst du deine Ziele.';
  return { ...g, mealCount, plannedDays: sum.plannedDays, provisional: sum.days.some((d) => d.provisional), message };
}

export type IssueGroup = 'tolerance' | 'missing' | 'goals';
export const ISSUE_GROUP_LABEL: Record<IssueGroup, string> = { tolerance: 'Verträglichkeiten', missing: 'Fehlende Mahlzeiten', goals: 'Ernährungsziele' };

export type IssueAction =
  | { kind: 'swap'; entryId: string; day: number; slot: Slot; label: string }
  | { kind: 'recipe'; recipeId: string; label: string }
  | { kind: 'rules'; label: string }
  | { kind: 'import'; label: string }
  | { kind: 'new'; slot: Slot; label: string }
  | { kind: 'find'; day: number; slot: Slot; label: string }
  | { kind: 'propose'; label: string }
  | { kind: 'day'; day: number; label: string };

export interface PlanIssue {
  id: string;
  group: IssueGroup;
  text: string;
  /** Konflikt mit hinterlegten Allergien/Unverträglichkeiten in einer eingeplanten Mahlzeit */
  safety?: boolean;
  actions: IssueAction[];
}

const SLOT_NOM: Record<Slot, string> = { breakfast: 'Frühstück', lunch: 'Mittagessen', dinner: 'Abendessen', snack: 'Snack' };
const days = (ds: number[]) => ds.map((d) => DAY_SHORT[d]).join(', ');

/** Gebündelte Hinweise zum Plan – je Ursache genau einmal, mit passender Aktion. */
export function planIssues(plan: WeekPlan | undefined, recipes: Record<string, Recipe>, profile: Profile, kind: 'draft' | 'accepted' = 'draft'): PlanIssue[] {
  const out: PlanIssue[] = [];
  if (!plan) return out;
  const rules = rulesOf(profile);
  // 1) Verträglichkeiten: eingeplante Rezepte mit Konflikt (je Rezept einmal)
  const byRecipe = new Map<string, typeof plan.entries>();
  for (const e of plan.entries) byRecipe.set(e.recipeId, [...(byRecipe.get(e.recipeId) ?? []), e]);
  for (const [rid, es] of byRecipe) {
    const r = recipes[rid];
    if (!r) continue;
    const chk = checkRecipe(r, rules);
    if (chk.status === 'ok') continue;
    const why = chk.issues.filter((i) => i.level !== 'info').map((i) => i.text).slice(0, 2).join('; ');
    const first = es[0];
    out.push({
      id: `conflict-${rid}`,
      group: 'tolerance',
      safety: chk.status === 'blocked',
      text: `${r.title} (${days([...new Set(es.map((e) => e.day))].sort())}) ${chk.status === 'blocked' ? 'passt nicht zu deinen Verträglichkeiten' : 'bitte prüfen'}${why ? `: ${why}` : ''}.`,
      actions: [
        { kind: 'swap', entryId: first.id, day: first.day, slot: first.slot, label: 'Passende Alternative finden' },
        { kind: 'recipe', recipeId: rid, label: 'Zutaten prüfen' },
      ],
    });
  }
  const info = poolInfo(Object.values(recipes), profile);
  const excluded = info.review + info.blocked;
  if (excluded > 0) {
    const reasons = Object.entries(info.reasons).map(([k, v]) => `${k} ${v}`).join(', ');
    out.push({
      id: 'pool',
      group: 'tolerance',
      text: `${excluded} von ${info.total} Rezepten werden wegen deines Profils nicht automatisch eingeplant (${reasons}). Die Ausschlussregeln bleiben bestehen.`,
      actions: [{ kind: 'rules', label: 'Rezepte ansehen' }],
    });
  }
  // 2) Fehlende Mahlzeiten: für eine Mahlzeit gibt es kein freigegebenes Rezept
  for (const s of SLOTS) {
    const missing = [0, 1, 2, 3, 4, 5, 6].filter((d) => !plan.entries.some((e) => e.day === d && e.slot === s));
    if (!plan.auto || !missing.length || info.bySlot[s] > 0) continue;
    out.push({
      id: `missing-${s}`,
      group: 'missing',
      text: `Dein ${SLOT_NOM[s]} ist noch offen – es gibt dafür noch kein passendes Rezept.`,
      actions: [
        { kind: 'import', label: 'Rezept importieren' },
        { kind: 'new', slot: s, label: 'Neues Rezept hinzufügen' },
      ],
    });
  }
  // 3) Ernährungsziele
  const sum = weekSummary(plan, recipes, profile);
  const low = sum.days.filter((d) => d.mealCount > 0 && d.protein.status === 'below').map((d) => d.day);
  if (low.length)
    out.push({
      id: 'protein',
      group: 'goals',
      text: `Protein an ${low.length} ${low.length === 1 ? 'Tag' : 'Tagen'} unter deinem Ziel (${days(low)}).`,
      actions: [{ kind: 'day', day: low[0], label: 'Ergänzung ansehen' }, ...(kind === 'accepted' ? [{ kind: 'propose' as const, label: 'Woche neu vorschlagen' }] : [])],
    });
  const vegLow = sum.days.filter((d) => d.mealCount > 0 && d.nutr.veg < d.vegGoal - 0.5).map((d) => d.day);
  if (vegLow.length)
    out.push({
      id: 'veg',
      group: 'goals',
      text: `Gemüse an ${vegLow.length} ${vegLow.length === 1 ? 'Tag' : 'Tagen'} unter ${fmtNum(profile.vegGoalG)} g – z. B. eine Portion gegartes Gemüse ergänzen.`,
      actions: [{ kind: 'day', day: vegLow[0], label: 'Tag ansehen' }],
    });
  const budget = meatBudget(profile);
  if (budget !== undefined) {
    const meat = meatMealCount(plan.entries, recipes);
    if (meat > budget)
      out.push({
        id: 'meat',
        group: 'goals',
        text: `Wenig Fleisch: ${meat} fleischhaltige Mahlzeiten statt höchstens ${budget}. Proteinquellen für dich: ${alternativesText(profile)}.`,
        actions: kind === 'accepted' ? [{ kind: 'propose', label: 'Woche neu vorschlagen' }] : [],
      });
  }
  return out;
}

/** Positive Information zu „Wenig Fleisch“ (kein Hinweis, nur in den Details). */
export function lowMeatInfo(plan: WeekPlan | undefined, recipes: Record<string, Recipe>, profile: Profile): string | undefined {
  const budget = meatBudget(profile);
  if (budget === undefined || !plan) return undefined;
  const meat = meatMealCount(plan.entries, recipes);
  if (meat > budget) return undefined;
  return `Wenig Fleisch: ${meat} von höchstens ${budget} Mahlzeiten mit Fleisch. Protein kommt u. a. aus ${alternativesText(profile)}.`;
}

/** Rezepte, die wegen der Verträglichkeiten nicht automatisch eingeplant werden – mit Grund. */
export function excludedRecipes(recipes: Recipe[], profile: Profile): { recipe: Recipe; status: 'review' | 'blocked'; reason: string }[] {
  const rules = rulesOf(profile);
  const out: { recipe: Recipe; status: 'review' | 'blocked'; reason: string }[] = [];
  for (const r of recipes) {
    if (!plannable(r)) continue;
    const c = checkRecipe(r, rules);
    if (c.status === 'ok') continue;
    out.push({ recipe: r, status: c.status, reason: c.issues.filter((i) => i.level !== 'info').map((i) => i.text)[0] ?? 'bitte prüfen' });
  }
  return out.sort((a, z) => Number(z.status === 'blocked') - Number(a.status === 'blocked') || a.recipe.title.localeCompare(z.recipe.title, 'de'));
}
