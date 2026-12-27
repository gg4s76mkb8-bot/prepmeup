/**
 * Genussmomente kategorienübergreifend: Welche Rezepte passen – auch ohne ausdrückliche Zuordnung?
 *
 * Drei getrennte Ebenen im Datenmodell:
 *   • Rezeptkategorien (Recipe.kinds: Dessert, Kuchen, Salat …)
 *   • Anlässe (Recipe.moments.occasions: Weihnachten, Babyparty …)
 *   • Ernährungskennzeichnungen (classify.ts: glutenfrei, vegan …)
 * Ein Rezept ist nur einmal gespeichert. Alles hier wird bei jeder Anzeige neu abgeleitet, also folgen alle
 * Ansichten jeder Änderung sofort. Automatische Vorschläge lassen sich abwählen (moments.hidden).
 */
import { RecipeKind, kindsOf } from './classify';
import { pregnancyRisks } from './events';
import { OCC_RE } from './moments';
import type { Recipe } from './types';

type R = Pick<Recipe, 'title' | 'tags' | 'kinds' | 'mealTypes' | 'moments' | 'ingredients' | 'presentation'>;

/** Dessert im Namen – eindeutig genug, um ein älteres Rezept der Kategorie „Desserts“ zuzuordnen */
const DESSERT_TITLE = /dessert|nachtisch|pudding|mousse|tiramisu|panna cotta|crème brûlée|creme brulee|crumble|nicecream|(?<![rpw])eis\b|eisbecher|parfait|kompott|trifle|schichtdessert|cheesecake im glas|zabaione|grütze|tartufo/;

/** Gehört das Rezept in die Kategorie „Desserts“? (Kategorie, früher nur als Genussmoment geführt, oder eindeutiger Name) */
export function isDessert(r: Pick<Recipe, 'title' | 'kinds' | 'mealTypes' | 'moments'>): boolean {
  const k = kindsOf(r);
  if (k.includes('dessert')) return true;
  if (r.moments?.types.includes('dessert')) return true;
  if (k.includes('breakfast') || k.includes('cake') || k.includes('pastry') || k.includes('drink')) return false;
  return DESSERT_TITLE.test(r.title.toLowerCase());
}

/** Rezeptkategorie → Rezeptart der Genussmomente */
const KIND_TYPE: Partial<Record<RecipeKind, string>> = {
  dessert: 'dessert',
  cake: 'baking',
  pastry: 'baking',
  dip: 'dips',
  finger: 'finger',
  platter: 'platter',
  salad: 'salad',
  snack: 'snacks',
  drink: 'drinks',
};

const hiddenOf = (r: Pick<Recipe, 'moments'>) => new Set(r.moments?.hidden ?? []);

/** Rezeptarten aus der Kategorie (automatisch) */
export function autoTypes(r: R): string[] {
  const out = new Set<string>();
  for (const k of kindsOf(r)) {
    const t = KIND_TYPE[k];
    if (t) out.add(t);
  }
  if (isDessert(r)) out.add('dessert');
  if (kindsOf(r).includes('breakfast') && (r.presentation?.text || r.presentation?.photos?.length)) out.add('breakfast');
  return [...out];
}

/** Babyparty-Vorschlag nur, wenn die Zutaten bekannt sind und keine für Schwangere kritisch ist – unklar zählt nie als geeignet. */
export const pregnancyOk = (r: Pick<Recipe, 'ingredients' | 'title'>): boolean => r.ingredients.length > 0 && pregnancyRisks(r).length === 0;

/** Anlässe, die aus Rezeptart, Name und Merkmalen folgen (Vorschläge, abwählbar) */
export function autoOccasions(r: R): string[] {
  const types = new Set([...autoTypes(r), ...(r.moments?.types ?? [])]);
  const text = `${r.title} ${(r.tags ?? []).join(' ')}`.toLowerCase();
  const out = new Set(OCC_RE.filter(([, re]) => re.test(text)).map(([id]) => id));
  const k = new Set(kindsOf(r));
  const has = (...ids: string[]) => ids.some((id) => types.has(id));
  const party = has('finger', 'dips', 'platter', 'dessert', 'baking');
  if (party || has('salad')) out.add('girls');
  if (party) out.add('birthday');
  if (k.has('breakfast') || has('baking', 'dips', 'finger', 'platter')) out.add('brunch');
  if (has('salad', 'dips', 'finger', 'platter')) out.add('summer');
  if (party || has('salad')) {
    if (pregnancyOk(r)) out.add('babyshower');
    else out.delete('babyshower');
  }
  return [...out];
}

export interface MomentView {
  occasions: string[];
  types: string[];
  /** automatisch abgeleitete (nicht ausdrücklich gewählte) Einträge */
  auto: Set<string>;
}

/** Wirksame Anlässe und Rezeptarten: ausdrücklich gewählt ∪ automatisch – abgewählte Vorschläge */
export function momentsOf(r: R): MomentView {
  const hidden = hiddenOf(r);
  const exO = r.moments?.occasions ?? [];
  const exT = r.moments?.types ?? [];
  const auto = new Set<string>();
  const occasions = [...exO];
  for (const id of autoOccasions(r)) if (!exO.includes(id) && !hidden.has(id)) { occasions.push(id); auto.add(id); }
  const types = [...exT];
  for (const id of autoTypes(r)) if (!exT.includes(id) && !hidden.has(id)) { types.push(id); auto.add(id); }
  return { occasions, types, auto };
}

/** Erscheint das Rezept unter „Genussmomente“? Ausdrücklich zugeordnet, genussgeeignete Rezeptart oder schön angerichtet. */
export function isMoment(r: R): boolean {
  const m = momentsOf(r);
  if (m.occasions.length || m.types.length) return true;
  return !!(r.presentation?.text?.trim() || r.presentation?.photos?.length);
}

export const fitsMoment = (r: R, id: string): boolean => {
  const m = momentsOf(r);
  return m.occasions.includes(id) || m.types.includes(id);
};

/** Hinweis bei ausdrücklich der Babyparty zugeordneten Rezepten mit kritischen Zutaten */
export function babyshowerWarning(r: R): string | undefined {
  if (!r.moments?.occasions.includes('babyshower')) return undefined;
  if (!r.ingredients.length) return 'Für Schwangere: Zutaten prüfen';
  const risk = pregnancyRisks(r);
  return risk.length ? `Für Schwangere prüfen: ${risk.slice(0, 2).join(', ')}` : undefined;
}

