/**
 * Meal Prep als Planungsregel mit Lebensmittelsicherheit (Briefing Kapitel 06).
 */
import { DAY_LONG, DAY_SHORT, cookDayLabel } from './dates';
import { scaleIngredients } from './nutrition';
import { Ingredient, PlanEntry, Profile, Recipe, SLOT_LABEL, Slot, WeekPlan } from './types';
import { rulesOf } from './rules';
import { fmtNum } from './units';

export const MEALPREP_SAFETY: string[] = [
  'Gegarte Speisen rasch in flachen Behältern abkühlen und spätestens innerhalb von zwei Stunden kühlen bzw. einfrieren.',
  'Reis besonders zügig abkühlen (flach ausbreiten) und gekühlt lagern.',
  'Nicht tagelang im Kühlschrank lagern: vorgekochte Portionen innerhalb von 1–2 Tagen essen, spätere Portionen direkt einfrieren.',
  'Kühlkette einhalten (Kühlschrank ≤ 7 °C, besser 4 °C); Eingefrorenes im Kühlschrank auftauen.',
  'Gegarte Mahlzeiten gründlich und durchgehend heiß erhitzen – und nur einmal aufwärmen.',
];

export const HISTAMINE_PREP_NOTE =
  'Histamin: Bereits gebildetes Histamin wird durch Einfrieren oder Erhitzen nicht entfernt. Prepmeup gibt Portionen nicht automatisch aufgrund einer Lagerzeit oder Erhitzung frei – bei Unsicherheit frisch zubereiten.';

/** Letzter Verzehrtag ohne Einfrieren: Kochtag + 2 (histaminarm: + 1). */
export function fridgeDays(profile?: Profile) {
  return profile && rulesOf(profile).histamine !== 'off' ? 1 : 2;
}

export interface PrepLabel {
  /** Etikett für den Behälter, z. B. „Mo · Mittagessen · Hähnchen-Bowl · 1 Portion“ */
  text: string;
  day: number;
  slot: Slot;
  servings: number;
  storage: 'Kühlschrank' | 'Tiefkühler';
  /** Hinweis zum Auftauen/Verzehr */
  hint: string;
}

export interface PrepTask {
  batchId: string;
  recipe: Recipe;
  totalServings: number;
  ingredients: Ingredient[];
  steps: string[];
  minutes?: number;
  labels: PrepLabel[];
  storage?: string;
}

export interface PrepSession {
  cookDay: number;
  title: string;
  tasks: PrepTask[];
  /** geschätzter Zeitbedarf (Summe der Rezeptzeiten, parallele Arbeit nicht abgezogen) */
  minutes?: number;
  minutesText: string;
}

export interface PrepPlan {
  sessions: PrepSession[];
  /** Abendessen und andere Mahlzeiten, die frisch gekocht werden */
  fresh: { day: number; slot: Slot; recipe: Recipe; servings: number }[];
  safety: string[];
  histamineNote?: string;
}

export function mealPrepPlan(plan: WeekPlan | undefined, recipes: Record<string, Recipe>, profile?: Profile): PrepPlan {
  const people = Math.max(1, profile?.people ?? 1);
  const keep = fridgeDays(profile);
  const sessions = new Map<number, PrepSession>();
  for (const b of plan?.batches ?? []) {
    const r = recipes[b.recipeId];
    if (!r) continue;
    const entries = (plan?.entries ?? []).filter((e) => e.batchId === b.id).sort((a, c) => a.day - c.day);
    const labels: PrepLabel[] = entries.map((e: PlanEntry) => {
      const frozen = e.day - b.cookDay > keep;
      const portions = e.servings * people;
      return {
        text: `${DAY_SHORT[e.day]} · ${SLOT_LABEL[e.slot]} · ${r.title} · ${fmtNum(portions, 1)} ${portions === 1 ? 'Portion' : 'Portionen'}`,
        day: e.day,
        slot: e.slot,
        servings: portions,
        storage: frozen ? 'Tiefkühler' : 'Kühlschrank',
        hint: frozen
          ? `einfrieren; ab ${DAY_LONG[Math.max(0, e.day - 1)]} im Kühlschrank auftauen, gründlich erhitzen`
          : `gekühlt lagern, bis ${DAY_LONG[e.day]} verbrauchen, gründlich erhitzen`,
      };
    });
    const total = b.totalServings * people;
    const task: PrepTask = {
      batchId: b.id,
      recipe: r,
      totalServings: total,
      ingredients: scaleIngredients(r, total),
      steps: [...r.steps, `Auf ${labels.length} Behälter verteilen, flach abkühlen lassen und beschriften.`],
      minutes: r.minutes,
      labels,
      storage: r.storage,
    };
    let s = sessions.get(b.cookDay);
    if (!s) {
      s = { cookDay: b.cookDay, title: `Meal Prep ${cookDayLabel(b.cookDay)}`, tasks: [], minutesText: '' };
      sessions.set(b.cookDay, s);
    }
    s.tasks.push(task);
  }
  for (const s of sessions.values()) {
    const known = s.tasks.filter((t) => t.minutes !== undefined);
    s.minutes = known.length ? known.reduce((a, t) => a + (t.minutes ?? 0), 0) + 10 * s.tasks.length : undefined;
    s.minutesText =
      s.minutes !== undefined
        ? `ca. ${s.minutes} Min. inkl. Abfüllen${known.length < s.tasks.length ? ' (Zeit einzelner Rezepte fehlt)' : ''}`
        : 'Zeitbedarf unbekannt';
  }
  const fresh = (plan?.entries ?? [])
    .filter((e) => !e.batchId && recipes[e.recipeId] && e.slot === 'dinner')
    .sort((a, b) => a.day - b.day)
    .map((e) => ({ day: e.day, slot: e.slot, recipe: recipes[e.recipeId], servings: e.servings * people }));
  return {
    sessions: [...sessions.values()].sort((a, b) => a.cookDay - b.cookDay),
    fresh,
    safety: MEALPREP_SAFETY,
    histamineNote: profile && rulesOf(profile).histamine !== 'off' ? HISTAMINE_PREP_NOTE : undefined,
  };
}

/** Standard-Lagerhinweis, wenn ein Rezept keinen eigenen hat. */
export function storageText(r: Recipe, profile?: Profile): string {
  const base = r.storage ?? (r.tags.includes('Meal Prep') ? 'Abgekühlt in flachen Behältern 1–2 Tage im Kühlschrank; länger nur eingefroren.' : 'Am besten frisch genießen; Reste rasch kühlen und am Folgetag verbrauchen.');
  return profile && rulesOf(profile).histamine !== 'off' ? `${base} Histaminarm: möglichst frisch essen oder direkt nach dem Abkühlen einfrieren.` : base;
}
