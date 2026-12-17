/**
 * Eignung eines Rezepts für eine Person – mit Ersatzzutaten.
 *
 * Status:
 *  - suitable  „Geeignet“
 *  - adapt     „Mit Anpassung geeignet“ (Austausch, Weglassen oder getrennte Zubereitung)
 *  - unsuitable „Nicht geeignet“
 *  - unknown   „Verträglichkeit nicht ausreichend bekannt“
 *
 * Ein Rezept wird bei Histaminintoleranz nie als „garantiert verträglich“ gekennzeichnet:
 * Frische, Lagerung, Verarbeitung und individuelle Verträglichkeit bleiben Teil der Bewertung.
 */
import { FOOD_BY_ID, Food } from './foods';
import { Issue, IssueClass, checkIngredient, ingredientFood, rulesOf } from './rules';
import { DietRules, Ingredient, Profile, Recipe } from './types';

export type Suitability = 'suitable' | 'adapt' | 'unsuitable' | 'unknown';

export const SUITABILITY_LABEL: Record<Suitability, string> = {
  suitable: 'Geeignet',
  adapt: 'Mit Anpassung geeignet',
  unsuitable: 'Nicht geeignet',
  unknown: 'Verträglichkeit nicht ausreichend bekannt',
};
export const SUITABILITY_ICON: Record<Suitability, string> = {
  suitable: 'checkmark-circle',
  adapt: 'swap-horizontal',
  unsuitable: 'close-circle',
  unknown: 'help-circle',
};
const RANK: Record<Suitability, number> = { suitable: 0, adapt: 1, unknown: 2, unsuitable: 3 };
export const worst = (a: Suitability, b: Suitability): Suitability => (RANK[a] >= RANK[b] ? a : b);

/**
 * Ersatztabelle: Zutat → geeignete Alternativen (in Reihenfolge der Eignung).
 * 'omit' = darf weggelassen werden (Aromazutaten, Garnitur).
 */
export const SUBSTITUTES: Record<string, (string | 'omit')[]> = {
  weizenmehl: ['reismehl', 'buchweizenmehl'],
  dinkelmehl: ['reismehl', 'buchweizenmehl'],
  nudeln: ['nudeln_gf', 'reis', 'quinoa'],
  vollkornnudeln: ['nudeln_gf', 'reis', 'quinoa'],
  brot: ['brot_gf', 'reiswaffeln'],
  vollkornbrot: ['brot_gf', 'reiswaffeln'],
  haferflocken: ['haferflocken_gf', 'hirse'],
  milch: ['milch_lf', 'mandeldrink', 'sojadrink', 'hafermilch'],
  milch_lf: ['mandeldrink', 'sojadrink', 'hafermilch'],
  joghurt: ['sojajoghurt', 'kokosjoghurt'],
  magerquark: ['sojajoghurt', 'kokosjoghurt'],
  skyr: ['sojajoghurt', 'kokosjoghurt'],
  huettenkaese: ['tofu', 'sojajoghurt'],
  frischkaese: ['hummus', 'kokosjoghurt'],
  sahne: ['kokosmilch'],
  butter: ['rapsoel', 'olivenoel'],
  feta: ['tofu', 'hefeflocken', 'omit'],
  mozzarella: ['tofu', 'omit'],
  parmesan: ['hefeflocken', 'omit'],
  gouda: ['hefeflocken', 'omit'],
  tomate: ['paprika', 'karotte'],
  kirschtomate: ['gurke', 'paprika'],
  tomatendose: ['kuerbis', 'karotte'],
  zwiebel: ['fenchel', 'omit'],
  knoblauch: ['omit'],
  petersilie: ['omit'],
  zitrone: ['omit'],
  essig: ['omit'],
  wein: ['gemuesebruehe', 'omit'],
  haehnchen: ['pute', 'tofu', 'kichererbsen'],
  pute: ['haehnchen', 'tofu', 'kichererbsen'],
  rind: ['pute', 'haehnchen', 'linsen'],
  rinderhack: ['pute', 'linsen', 'tofu'],
  schwein: ['pute', 'haehnchen', 'tofu'],
  speck: ['omit'],
  salami: ['putenaufschnitt', 'omit'],
  lachs: ['haehnchen', 'tofu', 'kichererbsen'],
  thunfisch: ['haehnchen', 'kichererbsen'],
  raeucherlachs: ['putenaufschnitt', 'omit'],
  garnelen: ['haehnchen', 'tofu'],
  kabeljau: ['haehnchen', 'tofu'],
  ei: ['chiasamen', 'leinsamen', 'tofu'],
  tofu: ['kichererbsen', 'haehnchen', 'linsen'],
  tempeh: ['kichererbsen', 'haehnchen'],
  sojadrink: ['hafermilch', 'mandeldrink', 'milch_lf'],
  sojajoghurt: ['kokosjoghurt'],
  edamame: ['erbsen', 'kichererbsen'],
  tamari: ['jodsalz', 'omit'],
  mandeln: ['kuerbiskerne', 'sonnenblumenkerne'],
  nuesse: ['kuerbiskerne', 'sonnenblumenkerne'],
  cashew: ['kuerbiskerne', 'sonnenblumenkerne'],
  erdnuesse: ['kuerbiskerne', 'sonnenblumenkerne'],
  erdnussmus: ['sesam', 'sonnenblumenkerne'],
  mandeldrink: ['hafermilch', 'sojadrink', 'milch_lf'],
  hafermilch: ['mandeldrink', 'sojadrink', 'milch_lf'],
  apfel: ['heidelbeeren', 'erdbeeren', 'banane'],
  birne: ['heidelbeeren', 'erdbeeren', 'banane'],
  mango: ['heidelbeeren', 'erdbeeren'],
  melone: ['heidelbeeren', 'erdbeeren'],
  weintrauben: ['heidelbeeren', 'erdbeeren'],
  honig: ['omit'],
  ahornsirup: ['omit'],
  datteln: ['banane', 'omit'],
  sonnenblumenoel: ['rapsoel', 'olivenoel'],
  sauerkraut: ['gurke', 'karotte'],
  spinat: ['brokkoli', 'zucchini'],
  aubergine: ['zucchini'],
  avocado: ['gurke', 'omit'],
  champignons: ['zucchini', 'omit'],
  kakao: ['omit'],
  proteinpulver: ['reisprotein'],
  gemuesebruehe: ['wasser'],
  gewuerz: ['jodsalz'],
};

export interface Substitution {
  ingredientId: string;
  from: string;
  /** Ersatz-Lebensmittel oder undefined = weglassen */
  to?: Food;
  omit: boolean;
  reason: string;
  cls: IssueClass;
}

/** Bester Ersatz für eine Zutat, der alle Regeln der Person erfüllt. */
export function findSubstitute(ing: Ingredient, rules: DietRules, cls: IssueClass = 'preference'): { to?: Food; omit: boolean } | undefined {
  const food = ingredientFood(ing);
  const key = food?.id ?? '';
  const candidates = SUBSTITUTES[key] ?? [];
  for (const c of candidates) {
    if (c === 'omit') {
      // Weglassen nur bei Aromazutaten/Garnitur, nie bei der Hauptkomponente
      if (!food || food.kind === 'spice' || food.kind === 'veg' || food.kind === 'fruit' || food.kind === 'other' || food.kind === 'fat' || food.kind === 'dairy') return { omit: true };
      continue;
    }
    const to = FOOD_BY_ID[c];
    if (!to) continue;
    const trial: Ingredient = { ...ing, name: to.name, foodId: to.id, glutenFreeConfirmed: false };
    const issues = checkIngredient(trial, rules).filter((x) => x.level !== 'info');
    if (issues.length === 0) return { to, omit: false };
  }
  void cls;
  return undefined;
}

export interface PersonCheck {
  status: Suitability;
  /** Probleme ohne Lösung */
  open: Issue[];
  substitutions: Substitution[];
  /** Hinweise: Kreuzkontakt, Histamin-Frische, getrennte Zubereitung */
  notes: string[];
  /** Mindestens eine Allergie betroffen – nie „bedenkenlos“ für alle */
  allergyRelevant: boolean;
  /** Ein Bestandteil muss getrennt zubereitet werden */
  separate: boolean;
}

export function checkForRules(recipe: Recipe, rules: DietRules): PersonCheck {
  const subs: Substitution[] = [];
  const open: Issue[] = [];
  const notes = new Set<string>();
  let status: Suitability = 'suitable';
  let allergyRelevant = false;
  for (const ing of recipe.ingredients) {
    const issues = checkIngredient(ing, rules).filter((x) => x.level !== 'info');
    if (!issues.length) continue;
    const blocking = issues.filter((x) => x.level === 'block');
    const review = issues.filter((x) => x.level === 'review');
    const cls = blocking[0]?.cls ?? review[0]?.cls ?? 'preference';
    if (issues.some((x) => x.cls === 'allergy')) allergyRelevant = true;
    // Unbekannte/ungeprüfte Zutat (z. B. Hafer ohne Kennzeichnung): erst Austausch versuchen
    const sub = findSubstitute(ing, rules, cls);
    if (sub) {
      subs.push({
        ingredientId: ing.id,
        from: ing.name,
        to: sub.to,
        omit: sub.omit,
        reason: (blocking[0] ?? review[0]).text,
        cls,
      });
      status = worst(status, 'adapt');
      if (cls === 'allergy') notes.add('Allergie: Austausch getrennt zubereiten – eigene Utensilien, Kreuzkontakt vermeiden.');
      if (cls === 'medical') notes.add('Zöliakie: getrennt zubereiten, gereinigte Geräte und Flächen verwenden.');
      continue;
    }
    if (blocking.length) {
      open.push(...blocking);
      status = worst(status, 'unsuitable');
    } else {
      open.push(...review);
      status = worst(status, 'unknown');
    }
  }
  if (rules.histamine !== 'off') notes.add('Histamin: Verträglichkeit hängt auch von Frische, Lagerung und Verarbeitung ab – nicht garantiert verträglich.');
  return { status, open, substitutions: subs, notes: [...notes], allergyRelevant, separate: subs.length > 0 };
}

export function checkForPerson(recipe: Recipe, p: Profile): PersonCheck {
  return checkForRules(recipe, rulesOf(p));
}

/** Rezept mit angewendeten Ersetzungen (für Nährwerte und Einkauf der persönlichen Portion). */
export function applySubstitutions(recipe: Recipe, subs: Substitution[]): Recipe {
  const by = new Map(subs.map((s) => [s.ingredientId, s]));
  return {
    ...recipe,
    ingredients: recipe.ingredients
      .filter((i) => !by.get(i.id)?.omit)
      .map((i) => {
        const s = by.get(i.id);
        if (!s?.to) return i;
        return { ...i, name: s.to.name, foodId: s.to.id, glutenFreeConfirmed: false, proteinPer100: undefined, kcalPer100: undefined };
      }),
  };
}
