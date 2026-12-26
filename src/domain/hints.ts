/**
 * Kompakte Verträglichkeitshinweise direkt hinter einer Zutat, z. B. „Weizenmehl (glutenhaltig)“.
 *
 * - Eindeutige Eigenschaften (glutenhaltig, mit Laktose, histaminhaltig) erscheinen immer.
 * - Unsichere Eigenschaften („ggf. glutenhaltig“, „ggf. mit Laktose“, „potenziell histaminreich“,
 *   „Angaben prüfen“) erscheinen, wenn sie für das eigene Profil relevant sind – unklar wird nie
 *   als verträglich gewertet.
 * - Sicherheitsrelevantes aus dem Profil (Allergie, gesperrte oder persönlich unverträgliche Zutat,
 *   Ernährungsform) steht vorne.
 * Die Hinweise werden aus der Zutat berechnet und ändern sich daher mit jedem Austausch.
 */
import { ALLERGEN_LABEL } from './foods';
import { allergensOf, glutenOf, histamineDefault, histamineOf, ingredientFood, isBlocked, plantBased, porkOf, toleranceKey } from './rules';
import type { DietRules, Ingredient } from './types';

const lower = (s: string) => s.toLowerCase();
/** Zutaten ohne Relevanz für Gluten, Laktose oder Histamin */
const NEUTRAL = new Set(['wasser', 'salz']);

export function ingredientHints(ing: Ingredient, rules?: DietRules): string[] {
  const name = ing.name.trim();
  if (!name || NEUTRAL.has(ing.foodId ?? '') || /^(wasser|salz)\b/i.test(name)) return [];
  const food = ingredientFood(ing);
  const n = lower(name);
  const out: string[] = [];
  const add = (t: string) => {
    if (!out.includes(t)) out.push(t);
  };

  // 1) Sicherheitsrelevantes aus dem eigenen Profil
  if (rules) {
    for (const a of rules.allergies ?? []) if (allergensOf(ing).includes(a)) add(`Allergen: ${ALLERGEN_LABEL[a]}`);
    if (isBlocked(ing, rules)) add('von dir gesperrt');
    if (rules.tolerances[toleranceKey(ing)] === 'no') add('für dich unverträglich');
    if (rules.noPork && porkOf(ing) === 'yes') add('mit Schwein');
    if (rules.fructose && food?.fructose === 'high') add('fruktosereich');
  }

  // 2) Gluten
  const g = glutenOf(ing);
  if (g === 'contains') add('glutenhaltig');
  else if (g === 'check' && rules?.strictGluten) add('ggf. glutenhaltig');

  // 3) Laktose (laktosefreie Produkte ohne Hinweis)
  const lactoseFreeProduct = !!food?.claimed?.includes('lactoseFree') || !!food?.claimed?.includes('vegan') || !!food?.id.endsWith('_lf');
  if (food?.lactose === 'high' && !lactoseFreeProduct) add('mit Laktose');
  else if (rules?.lactose && !lactoseFreeProduct && food && (food.composite || (food.dairy === 'animal' && food.lactose !== 'high'))) add('ggf. mit Laktose');

  // 4) Histamin – persönliche Verträglichkeit hat Vorrang; produkt- und lagerungsabhängiges als „potenziell“
  const h = rules ? histamineOf(ing, rules) : { state: histamineDefault(ing), personal: false };
  if (!(h.personal && h.state === 'ok')) {
    if (h.state === 'no' && !h.personal) add('histaminhaltig');
    else if (rules && rules.histamine !== 'off' && food && (h.state === 'unclear' || food.fish || (/hack|wurst|schinken|salami/.test(n) && !plantBased({ name: n, foodId: food.id })))) add('potenziell histaminreich');
  }

  // 5) Nicht erkannte Zutat: bei Einschränkungen nie als verträglich werten
  const restricted = !!rules && (rules.strictGluten || !!rules.lactose || rules.histamine !== 'off' || !!rules.allergies?.length);
  // unbekannte Zutat: keine Vermutung, sondern Hinweis zur Prüfung der Produktangaben
  if (!food && restricted && !out.some((t) => t === 'glutenhaltig' || t === 'histaminhaltig')) add('Angaben prüfen');

  // Eindeutiges vor Unsicherem: „histaminhaltig, ggf. mit Laktose“
  const unsure = (t: string) => /^(ggf\.|potenziell|Angaben)/.test(t);
  return [...out.filter((t) => !unsure(t)), ...out.filter(unsure)];
}

/** „(glutenhaltig, mit Laktose)“ oder leer */
export const hintText = (hints: string[]) => (hints.length ? `(${hints.join(', ')})` : '');
