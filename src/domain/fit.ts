/**
 * „Passt zu meinem Profil“ – dieselbe Einstufung wie die Rezeptkennzeichnungen.
 *
 * Ein Rezept passt nur, wenn die Profilprüfung keine Ausschlüsse oder offenen Punkte ergibt UND jedes Merkmal,
 * das zu einer Unverträglichkeit bzw. Ernährungsform gehört, bestätigt ist. Ein offenes Merkmal
 * (z. B. „Glutenfrei?“ bei Schokostückchen) zählt nicht als Übereinstimmung.
 */
import { CatId, CatResult, classifyRecipe } from './classify';
import { checkRecipe } from './rules';
import type { DietRules, Recipe } from './types';

/** Merkmale, die für das Profil bestätigt sein müssen. */
export function requiredCats(rules: DietRules): CatId[] {
  const out: CatId[] = [];
  if (rules.strictGluten || rules.celiac) out.push('glutenFree');
  if (rules.lactose) out.push('lactoseFree');
  if (rules.diet === 'vegan') out.push('vegan');
  else if (rules.diet === 'vegetarian') out.push('vegetarian');
  else if (rules.diet === 'pescetarian') out.push('meatless');
  if (rules.histamine !== 'off') out.push('histamineLow');
  return out;
}

export interface ProfileFit {
  fit: boolean;
  /** für das Profil nötige Merkmale, die noch offen sind */
  open: CatResult[];
  /** für das Profil nötige Merkmale, die nicht zutreffen */
  failed: CatResult[];
}

export function profileFit(recipe: Recipe, rules: DietRules, cats: CatResult[] = classifyRecipe(recipe)): ProfileFit {
  if (recipe.isIdea || !recipe.ingredients.length) return { fit: false, open: [], failed: [] };
  const need = requiredCats(rules).map((id) => cats.find((c) => c.id === id)!).filter(Boolean);
  const confirmed = (id: CatId) => cats.find((c) => c.id === id)?.state === 'yes';
  const check = checkRecipe(recipe, rules);
  // Offene Punkte der Profilprüfung, die durch eine bestätigte Kennzeichnung geklärt sind, zählen nicht.
  const histamineOk = (key?: string) => !!key && rules.tolerances[key] === 'ok';
  const pending = check.issues.filter((i) => {
    if (i.level === 'block') return true;
    if (i.level !== 'review') return false;
    if ((i.rule === 'gluten' || (i.rule === 'unknown' && i.cls !== 'allergy')) && confirmed('glutenFree')) return false;
    if (i.rule === 'histamine' && confirmed('histamineLow')) return false;
    return true;
  });
  const histamineOpen = check.issues.some((i) => i.rule === 'histamine' && i.level !== 'block' && !histamineOk(i.key));
  const open = need.filter((c) => c.state === 'unclear' && !(c.id === 'histamineLow' && !histamineOpen && !pending.some((p) => p.rule === 'histamine')));
  // Histamin: persönliche Verträglichkeit („Ist für mich verträglich“) hat Vorrang vor der allgemeinen Einstufung
  const histamineBlocked = check.issues.some((i) => i.rule === 'histamine' && i.level === 'block');
  const failed = need.filter((c) => c.state === 'no' && !(c.id === 'histamineLow' && !histamineBlocked && !histamineOpen));
  return { fit: pending.length === 0 && open.length === 0 && failed.length === 0, open, failed };
}
