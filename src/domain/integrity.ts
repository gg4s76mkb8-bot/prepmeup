/**
 * Datenintegrität: Verweise auf nicht (mehr) vorhandene Rezepte werden entfernt,
 * damit Wochenpläne, Meal-Prep-Chargen und Einkaufslisten keine fehlerhaften Einträge enthalten.
 */
import { Recipe, WeekPlan, WeekState } from './types';

export function prunePlan(plan: WeekPlan | undefined, recipes: Record<string, Recipe>): WeekPlan | undefined {
  if (!plan) return plan;
  const entries = plan.entries.filter((e) => !!recipes[e.recipeId]);
  const batches = plan.batches.filter((b) => !!recipes[b.recipeId] && entries.some((e) => e.batchId === b.id));
  const kept = new Set(batches.map((b) => b.id));
  return { ...plan, entries: entries.map((e) => (e.batchId && !kept.has(e.batchId) ? { ...e, batchId: undefined } : e)), batches };
}

export interface PruneResult {
  weeks: Record<string, WeekState>;
  checked: Record<string, Record<string, string>>;
  /** Anzahl entfernter Planeinträge */
  removedEntries: number;
}

/** Entfernt alle Planeinträge ohne Rezept; Einkaufs-Haken betroffener Wochen werden zurückgesetzt. */
export function pruneOrphans(
  weeks: Record<string, WeekState>,
  checked: Record<string, Record<string, string>>,
  recipes: Record<string, Recipe>,
): PruneResult {
  let removed = 0;
  const outWeeks: Record<string, WeekState> = {};
  const outChecked = { ...checked };
  for (const [w, ws] of Object.entries(weeks)) {
    const before = (ws.accepted?.entries.length ?? 0) + (ws.draft?.entries.length ?? 0);
    const accepted = prunePlan(ws.accepted, recipes);
    const draft = prunePlan(ws.draft, recipes);
    const after = (accepted?.entries.length ?? 0) + (draft?.entries.length ?? 0);
    removed += before - after;
    if (before !== after) delete outChecked[w];
    const next: WeekState = {};
    if (accepted && accepted.entries.length) next.accepted = accepted;
    if (draft && draft.entries.length) next.draft = draft;
    if (next.accepted || next.draft) outWeeks[w] = next;
  }
  return { weeks: outWeeks, checked: outChecked, removedEntries: removed };
}

/** Kennzeichen der früher mitgelieferten Beispiel- und Demorezepte. */
export const isLegacyDemoRecipe = (id: string) => id.startsWith('seed_');
