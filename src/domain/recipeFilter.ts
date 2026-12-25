/**
 * Rezeptübersicht: Kategorien (Raster), optionale Suchfilter, Sortierung und saisonale Genussmomente.
 * Gefiltert wird nur nach nachvollziehbaren Rezeptdaten: eine Eigenschaft zählt nur, wenn sie
 * bestätigt ist (Kennzeichnung „ja“ bzw. vollständige Nährwertdaten). Unklar zählt nie als erfüllt.
 */
import { CatId, classifyRecipe, dietOfTag, kindsOf } from './classify';
import { isCake } from './cake';
import { isMeatRecipe } from './lowMeat';
import { OCCASIONS, hasMoment, inMoments, momentLabel } from './moments';
import { recipeMicros, recipeNutrition } from './nutrition';
import { Recipe } from './types';

// ───────────── Kategorien-Raster ─────────────

export type RecipeCat = 'all' | 'breakfast' | 'lunch' | 'dinner' | 'snack' | 'cake' | 'salad' | 'dip' | 'moments';
export const RECIPE_CATS: { id: RecipeCat; label: string; icon: string }[] = [
  { id: 'all', label: 'Alle', icon: 'grid-outline' },
  { id: 'breakfast', label: 'Frühstück', icon: 'cafe-outline' },
  { id: 'lunch', label: 'Mittagessen', icon: 'restaurant-outline' },
  { id: 'dinner', label: 'Abendessen', icon: 'moon-outline' },
  { id: 'snack', label: 'Snacks', icon: 'nutrition-outline' },
  { id: 'cake', label: 'Kuchen', icon: 'pie-chart-outline' },
  { id: 'salad', label: 'Salate', icon: 'leaf-outline' },
  { id: 'dip', label: 'Dips', icon: 'color-fill-outline' },
  { id: 'moments', label: 'Genussmomente', icon: 'sparkles-outline' },
];

export function inCat(r: Recipe, cat: RecipeCat): boolean {
  if (cat === 'all') return true;
  if (cat === 'moments') return inMoments(r);
  const k = kindsOf(r);
  if (cat === 'cake') return isCake(r) || k.includes('pastry');
  if (cat === 'snack') return k.includes('snack') || k.includes('finger');
  return k.includes(cat);
}

// ───────────── Filtermenü ─────────────

export type FilterId =
  | 'glutenFree' | 'lactoseFree' | 'vegan' | 'vegetarian' | 'histamineLow'
  | 'highProtein' | 'ironRich' | 'magnesiumRich' | 'vitCRich' | 'omega3Rich' | 'highFiber'
  | 'mealPrep' | 'under15' | 'under30' | 'lowMeat';

export const FILTER_LABEL: Record<FilterId, string> = {
  glutenFree: 'Glutenfrei',
  lactoseFree: 'Laktosefrei',
  vegan: 'Vegan',
  vegetarian: 'Vegetarisch',
  histamineLow: 'Histaminarm',
  highProtein: 'Proteinreich',
  ironRich: 'Eisenreich',
  magnesiumRich: 'Magnesiumreich',
  vitCRich: 'Vitamin-C-reich',
  omega3Rich: 'Omega-3-reich',
  highFiber: 'Ballaststoffreich',
  mealPrep: 'Meal-Prep-geeignet',
  under15: 'Unter 15 Minuten',
  under30: 'Unter 30 Minuten',
  lowMeat: 'Wenig Fleisch',
};

export const FILTER_GROUPS: { title: string; ids: FilterId[] }[] = [
  { title: 'Ernährung & Verträglichkeiten', ids: ['glutenFree', 'lactoseFree', 'vegan', 'vegetarian', 'histamineLow'] },
  { title: 'Ernährungsziele', ids: ['highProtein', 'ironRich', 'magnesiumRich', 'vitCRich', 'omega3Rich', 'highFiber'] },
  { title: 'Alltag & Zubereitung', ids: ['mealPrep', 'under15', 'under30', 'lowMeat'] },
];

/** Je Portion mindestens 30 % des EU-Referenzwerts (NRV) – wie bei „Eisenreich“ */
const MICRO_MIN = { magnesium: 112.5, vitC: 24, omega3: 0.6 } as const;

const CAT_OF: Partial<Record<FilterId, CatId>> = {
  glutenFree: 'glutenFree',
  lactoseFree: 'lactoseFree',
  vegan: 'vegan',
  vegetarian: 'vegetarian',
  histamineLow: 'histamineLow',
  highProtein: 'highProtein',
  ironRich: 'ironRich',
  highFiber: 'highFiber',
};

/** Erfüllt das Rezept den Filter nachweislich? (unbekannt → nein) */
export function matchesFilter(r: Recipe, f: FilterId, cats = classifyRecipe(r)): boolean {
  const cat = CAT_OF[f];
  if (cat) return cats.some((c) => c.id === cat && c.state === 'yes');
  if (f === 'magnesiumRich' || f === 'vitCRich' || f === 'omega3Rich') {
    if (!r.ingredients.length) return false;
    const m = recipeMicros(r);
    if (m.incomplete.length) return false;
    const key = f === 'magnesiumRich' ? 'magnesium' : f === 'vitCRich' ? 'vitC' : 'omega3';
    return m.perServing[key] >= MICRO_MIN[key];
  }
  if (f === 'under15') return r.minutes !== undefined && r.minutes > 0 && r.minutes <= 15;
  if (f === 'under30') return r.minutes !== undefined && r.minutes > 0 && r.minutes <= 30;
  if (f === 'lowMeat') return r.ingredients.length > 0 && !isMeatRecipe(r);
  if (f === 'mealPrep') return mealPrepOk(r);
  return false;
}

/** Meal-Prep-geeignet: so gekennzeichnet, einfrierbar oder als Vorrat mit Lagerhinweis gedacht (≥ 2 Portionen) */
export function mealPrepOk(r: Recipe): boolean {
  if (r.isIdea || !r.ingredients.length) return false;
  if (r.tags.some((t) => /meal ?prep/i.test(t))) return true;
  return (r.servings ?? 1) >= 2 && (!!r.occasion?.freezable || !!r.storage);
}

export type SortId = 'newest' | 'alpha' | 'time' | 'protein';
export const SORT_LABEL: Record<SortId, string> = {
  newest: 'Neueste zuerst',
  alpha: 'Alphabetisch',
  time: 'Kürzeste Zubereitungszeit',
  protein: 'Proteinreichste zuerst',
};

export interface RecipeFilterState {
  q?: string;
  cat?: RecipeCat;
  fav?: boolean;
  filters?: FilterId[];
  /** Anlässe/Rezeptarten der Genussmomente (beliebig viele, alle müssen passen) */
  moments?: string[];
  /** eigene Merkmale */
  tags?: string[];
  /** passt zu meinem Profil (Prüfung von außen übergeben) */
  fit?: (r: Recipe) => boolean;
  sort?: SortId;
}

export function filterRecipes(recipes: Recipe[], s: RecipeFilterState): Recipe[] {
  const ql = (s.q ?? '').trim().toLowerCase();
  const out = recipes.filter((r) => {
    if (ql && !r.title.toLowerCase().includes(ql) && !r.ingredients.some((i) => i.name.toLowerCase().includes(ql))) return false;
    if (s.cat && !inCat(r, s.cat)) return false;
    if (s.fav && !r.favorite) return false;
    if (s.fit && !s.fit(r)) return false;
    if (s.moments?.length && !s.moments.every((m) => hasMoment(r, m))) return false;
    if (s.tags?.length) {
      const cats = classifyRecipe(r);
      // Merkmale, die eine Ernährungskennzeichnung meinen, folgen den Badges
      if (!s.tags.every((t) => { const d = dietOfTag(t); return d ? cats.some((c) => c.id === d && c.state === 'yes') : r.tags.includes(t); })) return false;
    }
    if (s.filters?.length) {
      const cats = classifyRecipe(r);
      if (!s.filters.every((f) => matchesFilter(r, f, cats))) return false;
    }
    return true;
  });
  return sortRecipes(out, s.sort ?? 'newest');
}

export function sortRecipes(list: Recipe[], sort: SortId): Recipe[] {
  const by = list.slice();
  if (sort === 'alpha') return by.sort((a, z) => a.title.localeCompare(z.title, 'de'));
  if (sort === 'time') return by.sort((a, z) => (a.minutes || Infinity) - (z.minutes || Infinity) || a.title.localeCompare(z.title, 'de'));
  if (sort === 'protein') {
    const p = new Map(by.map((r) => [r.id, r.ingredients.length && !r.isIdea ? recipeNutrition(r).perServing.protein : -1]));
    return by.sort((a, z) => p.get(z.id)! - p.get(a.id)! || a.title.localeCompare(z.title, 'de'));
  }
  return by.sort((a, z) => (z.createdAt ?? z.updatedAt) - (a.createdAt ?? a.updatedAt) || a.title.localeCompare(z.title, 'de'));
}

// ───────────── Saisonale Inspiration ─────────────

/** Anlässe zur Jahreszeit (Monat 0–11) – Ostern rund um März/April */
export function seasonOccasions(date = new Date()): { title: string; ids: string[] } {
  const m = date.getMonth();
  if (m === 10 || m === 11) return { title: 'Für Weihnachten & Silvester', ids: ['christmas', 'newyear'] };
  if (m === 0) return { title: 'Für Silvester & gemütliche Abende', ids: ['newyear', 'dinnerparty', 'girls'] };
  if (m === 1) return { title: 'Für Valentinstag', ids: ['valentine', 'dinnerparty'] };
  if (m === 2 || m === 3) return { title: 'Für Ostern & Brunch', ids: ['easter', 'brunch'] };
  if (m >= 4 && m <= 7) return { title: 'Für Grillabende, Picknick & Sommerfeste', ids: ['bbq', 'picnic', 'summer'] };
  return { title: 'Für gemütliche Runden', ids: ['dinnerparty', 'girls', 'birthday'] };
}

/** Gespeicherte Rezepte zur Jahreszeit – leer, wenn keine passen (dann wird nichts angezeigt) */
export function seasonalRecipes(recipes: Recipe[], date = new Date()): { title: string; recipes: Recipe[] } {
  const s = seasonOccasions(date);
  return { title: s.title, recipes: recipes.filter((r) => s.ids.some((id) => hasMoment(r, id))) };
}

/** Anlässe im Raster (der Rest unter „Weitere“) */
export const MAIN_OCCASIONS = ['christmas', 'easter', 'girls', 'babyshower', 'birthday', 'brunch', 'summer', 'bbq', 'picnic', 'newyear'];
export const MORE_OCCASIONS = OCCASIONS.map((o) => o.id).filter((id) => !MAIN_OCCASIONS.includes(id));
/** Rezeptarten im Raster (weitere vorhandene folgen danach) */
export const MAIN_TYPES = ['finger', 'dips', 'platter', 'salad', 'dessert', 'baking', 'drinks', 'buffet'];

/** Kurztext der Anlässe für eine Kachel („Weihnachten · Fingerfood“) */
export const momentLine = (r: Recipe, max = 2) => (r.moments ? [...r.moments.occasions, ...r.moments.types].slice(0, max).map(momentLabel).join(' · ') : '');
