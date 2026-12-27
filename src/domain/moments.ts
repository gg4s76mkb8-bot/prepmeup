/**
 * Genussmomente – Inspirationssammlung für besondere Anlässe innerhalb des Rezeptbuchs.
 *
 * Ein Rezept bleibt ein einziger Datensatz: Es erscheint in der normalen Rezeptübersicht und – sobald
 * mindestens ein Anlass oder eine Rezeptart gewählt ist – zusätzlich unter „Genussmomente“.
 * Eigene Anlässe und Rezeptarten werden als „c:Name“ gespeichert.
 */
import type { RecipeKind } from './classify';
import type { Recipe } from './types';

export interface MomentCat {
  id: string;
  label: string;
  icon: string;
}

export const OCCASIONS: MomentCat[] = [
  { id: 'christmas', label: 'Weihnachten', icon: 'snow-outline' },
  { id: 'newyear', label: 'Silvester', icon: 'sparkles-outline' },
  { id: 'easter', label: 'Ostern', icon: 'egg-outline' },
  { id: 'valentine', label: 'Valentinstag', icon: 'heart-outline' },
  { id: 'girls', label: 'Mädelsabend', icon: 'wine-outline' },
  { id: 'babyshower', label: 'Babyparty', icon: 'happy-outline' },
  { id: 'birthday', label: 'Geburtstag', icon: 'gift-outline' },
  { id: 'wedding', label: 'Hochzeit', icon: 'diamond-outline' },
  { id: 'summer', label: 'Sommerparty', icon: 'sunny-outline' },
  { id: 'bbq', label: 'Grillabend', icon: 'flame-outline' },
  { id: 'picnic', label: 'Picknick', icon: 'basket-outline' },
  { id: 'brunch', label: 'Brunch', icon: 'cafe-outline' },
  { id: 'dinnerparty', label: 'Dinnerparty', icon: 'restaurant-outline' },
];

export const MOMENT_TYPES: MomentCat[] = [
  { id: 'finger', label: 'Fingerfood', icon: 'hand-left-outline' },
  { id: 'dips', label: 'Dips & Aufstriche', icon: 'color-fill-outline' },
  { id: 'platter', label: 'Snackplatten', icon: 'grid-outline' },
  { id: 'antipasti', label: 'Antipasti', icon: 'leaf-outline' },
  { id: 'salad', label: 'Salate', icon: 'nutrition-outline' },
  { id: 'buffet', label: 'Buffet', icon: 'albums-outline' },
  { id: 'snacks', label: 'Snacks', icon: 'nutrition-outline' },
  { id: 'sweets', label: 'Süße Kleinigkeiten', icon: 'heart-circle-outline' },
  { id: 'dessert', label: 'Desserts', icon: 'ice-cream-outline' },
  { id: 'baking', label: 'Kuchen & Gebäck', icon: 'pie-chart-outline' },
  { id: 'drinks', label: 'Getränke & Mocktails', icon: 'wine-outline' },
  { id: 'breakfast', label: 'Kreative Frühstücksideen', icon: 'sunny-outline' },
];

const BUILTIN = new Map([...OCCASIONS, ...MOMENT_TYPES].map((c) => [c.id, c]));

export const CUSTOM_PREFIX = 'c:';
export const customId = (label: string) => `${CUSTOM_PREFIX}${label.trim().replace(/\s+/g, ' ')}`;
export const isCustom = (id: string) => id.startsWith(CUSTOM_PREFIX);
export const momentLabel = (id: string) => BUILTIN.get(id)?.label ?? (isCustom(id) ? id.slice(CUSTOM_PREFIX.length) : id);
export const momentIcon = (id: string) => BUILTIN.get(id)?.icon ?? 'star-outline';

export interface Moments {
  /** ausdrücklich gewählte Anlässe */
  occasions: string[];
  /** ausdrücklich gewählte Rezeptarten */
  types: string[];
  /** abgewählte automatische Vorschläge (Anlass oder Rezeptart) */
  hidden?: string[];
}

/** Rezept gehört zu den Genussmomenten (mindestens ein Anlass oder eine Rezeptart). */
export const inMoments = (r: Pick<Recipe, 'moments'>): boolean => !!r.moments && (r.moments.occasions.length > 0 || r.moments.types.length > 0);
export const momentIds = (r: Pick<Recipe, 'moments'>): string[] => (r.moments ? [...r.moments.occasions, ...r.moments.types] : []);
export const hasMoment = (r: Pick<Recipe, 'moments'>, id: string) => momentIds(r).includes(id);

/** Leere Auswahl als undefined speichern (Rezept erscheint dann nur in der normalen Übersicht). */
export const cleanMoments = (m: Moments | undefined): Moments | undefined => {
  if (!m) return undefined;
  const occasions = [...new Set(m.occasions.filter(Boolean))];
  const types = [...new Set(m.types.filter(Boolean))];
  const hidden = [...new Set((m.hidden ?? []).filter((x) => x && !occasions.includes(x) && !types.includes(x)))];
  if (!occasions.length && !types.length && !hidden.length) return undefined;
  return hidden.length ? { occasions, types, hidden } : { occasions, types };
};

/** Eigene Anlässe/Rezeptarten aus allen Rezepten (für Filter und Auswahl). */
export function customMoments(recipes: Pick<Recipe, 'moments'>[]): Moments {
  const occasions = new Set<string>();
  const types = new Set<string>();
  for (const r of recipes) {
    r.moments?.occasions.filter(isCustom).forEach((x) => occasions.add(x));
    r.moments?.types.filter(isCustom).forEach((x) => types.add(x));
  }
  const by = (a: string, b: string) => momentLabel(a).localeCompare(momentLabel(b), 'de');
  return { occasions: [...occasions].sort(by), types: [...types].sort(by) };
}

export const OCC_RE: [string, RegExp][] = [
  ['christmas', /weihnacht|advent|plätzchen|lebkuchen|spekulatius|zimtstern|vanillekipferl|glühwein|stollen|christmas|xmas|nikolaus|winterlich/],
  ['newyear', /silvester|neujahr|raclette|fondue|bleigießen|new year/],
  ['easter', /oster|osterhase|hasen|easter|eierlikör/],
  ['valentine', /valentin|herzchen|herzförmig|\bherz\b|love|romantisch/],
  ['girls', /mädelsabend|mädels|girls ?night|ladies/],
  ['babyshower', /baby ?party|babyshower|baby ?shower|gender ?reveal/],
  ['birthday', /geburtstag|birthday|party ?torte|kindergeburtstag/],
  ['wedding', /hochzeit|wedding|candy ?bar/],
  ['summer', /sommerfest|sommerparty|sommerlich|sommer/],
  ['bbq', /grill|bbq|barbecue/],
  ['picnic', /picknick|picnic/],
  ['brunch', /brunch/],
  ['dinnerparty', /dinner ?party|vorspeise|amuse|menü/],
];

const TYPE_RE: [string, RegExp][] = [
  ['dips', /dips?\b|hummus|aufstrich|guacamole|tzatziki|baba ?ganoush|muhammara|frischkäsecreme|aioli|salsa\b|pesto/],
  ['finger', /fingerfood|spieß|spiess|häppchen|\bmini[- ]|bites\b|röllchen|crostini|bruschetta|canap|blätterteigstangen|pizzaschnecken|tartelette/],
  ['platter', /platte|board\b|charcuterie|grazing|snackbrett|käsebrett/],
  ['antipasti', /antipast|tapas|bruschetta|vitello|caprese/],
  ['salad', /salat/],
  ['buffet', /buffet/],
  ['sweets', /praline|trüffel|cake ?pops?|schoko-?erdbeeren|kugeln|konfekt|macarons?|cookies?|brownie ?bites/],
  ['drinks', /mocktail|cocktail|spritz|bowle|punsch|limonade|eistee|sangria|lassi/],
];

/**
 * Vorschlag für Genussmomente beim Import und Anlegen (der Nutzer bestätigt oder ändert).
 * Ohne eindeutigen Hinweis wird nichts vorgeschlagen – Alltagsrezepte bleiben in der normalen Übersicht.
 */
export function suggestMoments(r: Pick<Recipe, 'title' | 'tags'> & { kinds?: RecipeKind[] }): Moments | undefined {
  const t = `${r.title} ${(r.tags ?? []).join(' ')}`.toLowerCase();
  const occasions = OCC_RE.filter(([, re]) => re.test(t)).map(([id]) => id);
  const types = TYPE_RE.filter(([, re]) => re.test(t)).map(([id]) => id);
  const kinds = r.kinds ?? [];
  if (kinds.includes('finger') && !types.includes('finger')) types.push('finger');
  if (kinds.includes('dip') && !types.includes('dips')) types.push('dips');
  if (kinds.includes('platter') && !types.includes('platter')) types.push('platter');
  // Kuchen, Desserts, Salate und Getränke nur dann, wenn schon ein Anlass oder ein typisches Party-Format erkannt ist
  if (occasions.length || types.length) {
    if (kinds.includes('cake') || kinds.includes('pastry')) types.push('baking');
    if (kinds.includes('dessert')) types.push('dessert');
    if (kinds.includes('drink') && !types.includes('drinks')) types.push('drinks');
  }
  return cleanMoments({ occasions, types });
}

/** Ereigniskategorie (Eventplanung) → passender Anlass in den Genussmomenten */
export const EVENT_OCCASION: Record<string, string | undefined> = {
  christmas: 'christmas',
  newyear: 'newyear',
  easter: 'easter',
  valentine: 'valentine',
  girls: 'girls',
  babyshower: 'babyshower',
  birthday: 'birthday',
  wedding: 'wedding',
  summer: 'summer',
  bbq: 'bbq',
  picnic: 'picnic',
  brunch: 'brunch',
  dinnerparty: 'dinnerparty',
  buffet: undefined,
  party: undefined,
};
