/**
 * Portionslogik für Kuchen: 1 Kuchen = 12 Stücke – fest.
 *
 * Gilt, sobald die Rezeptart „Kuchen“ automatisch erkannt oder manuell gewählt ist. Die Zutatenmengen
 * beschreiben immer den ganzen Kuchen und bleiben beim Umstellen unverändert; Nährwerte pro Stück sind
 * die Gesamtnährwerte geteilt durch 12 (gerundet wird erst in der Anzeige). Andere Rezeptarten behalten
 * die frei wählbare Portionszahl.
 */
import type { Recipe } from './types';

export const CAKE_PIECES = 12;
export const CAKE_LABEL = `1 Kuchen · ${CAKE_PIECES} Stücke`;

/** Rezeptart „Kuchen“ gewählt bzw. erkannt (bestätigte Rezeptarten des Rezepts). */
export const isCake = (r: Pick<Recipe, 'kinds'> | undefined): boolean => !!r?.kinds?.includes('cake');

/** Portionszahl, mit der gerechnet wird: Kuchen immer 12 Stücke. */
export const recipeServings = (r: Pick<Recipe, 'kinds' | 'servings'>): number => (isCake(r) ? CAKE_PIECES : Math.max(1, r.servings || 1));

/** Bezeichnung einer Portion: „Stück“ bei Kuchen, sonst „Portion“. */
export const portionWord = (r: Pick<Recipe, 'kinds'> | undefined, n = 1): string => (isCake(r) ? 'Stück' : n === 1 ? 'Portion' : 'Portionen');

/**
 * Gespeicherte Rezepte vereinheitlichen: Kuchen erhalten 12 Stücke, Zutatenmengen bleiben (ganzer Kuchen).
 * Manuell festgelegte Nährwerte pro Portion werden so umgerechnet, dass die Gesamtwerte gleich bleiben.
 */
export function normalizeCake<T extends Recipe>(r: T): T {
  if (!isCake(r) || r.servings === CAKE_PIECES) return r;
  const old = Math.max(1, r.servings || 1);
  const m = r.manualPerServing;
  const k = old / CAKE_PIECES;
  return {
    ...r,
    servings: CAKE_PIECES,
    manualPerServing: m ? { protein: m.protein === undefined ? undefined : m.protein * k, kcal: m.kcal === undefined ? undefined : m.kcal * k } : m,
  };
}

export const normalizeCakes = <T extends Recipe>(rs: Record<string, T>): Record<string, T> => {
  let changed = false;
  const out: Record<string, T> = {};
  for (const [id, r] of Object.entries(rs)) {
    out[id] = r ? normalizeCake(r) : r;
    if (out[id] !== r) changed = true;
  }
  return changed ? out : rs;
};
