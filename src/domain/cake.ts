/**
 * Portionslogik für Kuchen: 1 Kuchen = 12 Stücke (oder die Stückzahl laut Vorlage, z. B. 16).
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

/** Stückzahl eines Kuchens: laut Vorlage (z. B. 16), sonst 12. */
export const cakePieces = (r: Pick<Recipe, 'pieces'> | undefined): number => (r?.pieces && r.pieces >= 1 && r.pieces <= 64 ? Math.round(r.pieces) : CAKE_PIECES);
/** „1 Kuchen · 12 Stücke“ */
export const cakeLabel = (r?: Pick<Recipe, 'pieces'>): string => `1 Kuchen · ${cakePieces(r)} Stücke`;

/** Portionszahl, mit der gerechnet wird: Kuchen in Stücken (Standard 12). */
export const recipeServings = (r: Pick<Recipe, 'kinds' | 'servings' | 'pieces'>): number => (isCake(r) ? cakePieces(r) : Math.max(1, r.servings || 1));

/** Bezeichnung einer Portion: „Stück“ bei Kuchen, sonst „Portion“. */
export const portionWord = (r: Pick<Recipe, 'kinds'> | undefined, n = 1): string => (isCake(r) ? 'Stück' : n === 1 ? 'Portion' : 'Portionen');

/**
 * Gespeicherte Rezepte vereinheitlichen: Kuchen erhalten 12 Stücke, Zutatenmengen bleiben (ganzer Kuchen).
 * Manuell festgelegte Nährwerte pro Portion werden so umgerechnet, dass die Gesamtwerte gleich bleiben.
 */
export function normalizeCake<T extends Recipe>(r: T): T {
  const n = cakePieces(r);
  if (!isCake(r) || r.servings === n) return r;
  const old = Math.max(1, r.servings || 1);
  const m = r.manualPerServing;
  const k = old / n;
  return {
    ...r,
    servings: n,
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
