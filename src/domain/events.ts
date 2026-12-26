/**
 * Prepmeup Events – Ereignisplanung im Wochenkalender.
 *
 * - Einmalige und wiederkehrende Ereignisse.
 * - Ernährungsanforderungen werden je Ereignis gespeichert und verändern das persönliche Profil nicht.
 *   Unterschieden wird zwischen zwingenden Ausschlüssen, persönlichen Vorlieben und optionalen Wünschen.
 * - In die persönliche Nährwertbilanz fließt nur die eigene Portion; die Zutaten für das gesamte
 *   Ereignis landen trotzdem auf der Einkaufsliste.
 */
import { gramsOf } from './units';
import { addDays, parseYmd, ymd } from './dates';
import { Allergen, FOOD_BY_ID, foodKeyOf } from './foods';
import { ExtraIntake } from './balance';
import { recipeNutrition, scale } from './nutrition';
import { defaultRules } from './rules';
import { IngredientSource } from './shopping';
import { checkForRules } from './suitability';
import { DietRules, PantryItem, Recipe, Slot } from './types';
import { EVENT_OCCASION, MOMENT_TYPES, hasMoment, momentLabel } from './moments';
import { batchServings, isBatch } from './quantity';

/** Zutaten, die in der Schwangerschaft gemieden werden sollten (Listerien, Toxoplasmen, Salmonellen). */
const PREGNANCY_RISK = /rohmilch|räucherlachs|graved|lachs geräuchert|sushi|sashimi|tatar|mett\b|carpaccio|salami|rohschinken|parmaschinken|serrano|prosciutto|camembert|brie\b|gorgonzola|roquefort|feta aus rohmilch|frische eier roh|rohes? ei|mascarpone-creme mit ei|tiramisu|alkohol|sekt|prosecco|wein\b|rum\b|likör/;
export function pregnancyRisks(r: Pick<Recipe, 'ingredients' | 'title'>): string[] {
  const ings = [...new Set(r.ingredients.map((i) => i.name).filter((n) => PREGNANCY_RISK.test(n.toLowerCase())))];
  // Titel nur, wenn keine Zutat den Hinweis schon erklärt (z. B. Tiramisu ohne Zutatenliste)
  return ings.length ? ings : PREGNANCY_RISK.test(r.title.toLowerCase()) ? [r.title] : [];
}

export type EventCategory =
  | 'christmas'
  | 'newyear'
  | 'easter'
  | 'valentine'
  | 'babyshower'
  | 'wedding'
  | 'summer'
  | 'dinnerparty'
  | 'girls'
  | 'brunch'
  | 'birthday'
  | 'familyParty'
  | 'bbq'
  | 'picnic'
  | 'party'
  | 'cake'
  | 'buffet'
  | 'kitaBreakfast'
  | 'schoolBreakfast'
  | 'lunchbox'
  | 'sport'
  | 'competition'
  | 'office'
  | 'trip'
  | 'custom';

export const EVENT_CATEGORIES: { id: EventCategory; label: string; icon: string; foods: string[] }[] = [
  { id: 'girls', label: 'Mädelsabend', icon: 'wine-outline', foods: ['Fingerfood', 'Salat', 'Snack', 'Dessert'] },
  { id: 'brunch', label: 'Frühstück und Brunch', icon: 'cafe-outline', foods: ['Frühstück', 'Fingerfood', 'Kuchen & Gebäck'] },
  { id: 'birthday', label: 'Geburtstag', icon: 'gift-outline', foods: ['Kuchen & Gebäck', 'Fingerfood', 'Snack'] },
  { id: 'familyParty', label: 'Familienfeier', icon: 'people-outline', foods: ['Hauptgericht', 'Salat', 'Kuchen & Gebäck'] },
  { id: 'bbq', label: 'Grillabend', icon: 'flame-outline', foods: ['Hauptgericht', 'Salat', 'Fingerfood'] },
  { id: 'picnic', label: 'Picknick', icon: 'sunny-outline', foods: ['Fingerfood', 'Salat', 'Snack', 'Brotdose'] },
  { id: 'party', label: 'Party', icon: 'musical-notes-outline', foods: ['Fingerfood', 'Snack', 'Salat'] },
  { id: 'christmas', label: 'Weihnachten', icon: 'snow-outline', foods: ['Fingerfood', 'Dessert', 'Kuchen & Gebäck'] },
  { id: 'newyear', label: 'Silvester', icon: 'sparkles-outline', foods: ['Fingerfood', 'Dips & Aufstriche', 'Snackplatte & Buffet'] },
  { id: 'easter', label: 'Ostern', icon: 'egg-outline', foods: ['Frühstück', 'Kuchen & Gebäck', 'Fingerfood'] },
  { id: 'valentine', label: 'Valentinstag', icon: 'heart-outline', foods: ['Dessert', 'Fingerfood'] },
  { id: 'babyshower', label: 'Babyparty', icon: 'balloon-outline', foods: ['Fingerfood', 'Kuchen & Gebäck', 'Salat', 'Getränke'] },
  { id: 'wedding', label: 'Hochzeit', icon: 'diamond-outline', foods: ['Fingerfood', 'Snackplatte & Buffet', 'Kuchen & Gebäck'] },
  { id: 'summer', label: 'Sommerfest', icon: 'sunny-outline', foods: ['Salat', 'Fingerfood', 'Dips & Aufstriche'] },
  { id: 'dinnerparty', label: 'Dinnerparty', icon: 'restaurant-outline', foods: ['Abendessen', 'Dessert', 'Fingerfood'] },
  { id: 'cake', label: 'Kuchen zum Mitbringen', icon: 'pie-chart-outline', foods: ['Kuchen & Gebäck'] },
  { id: 'buffet', label: 'Fingerfood und Buffet', icon: 'restaurant-outline', foods: ['Fingerfood', 'Salat', 'Snack'] },
  { id: 'kitaBreakfast', label: 'Kindergartenfrühstück', icon: 'happy-outline', foods: ['Frühstück', 'Brotdose', 'Snack'] },
  { id: 'schoolBreakfast', label: 'Schulfrühstück', icon: 'school-outline', foods: ['Frühstück', 'Brotdose', 'Snack'] },
  { id: 'lunchbox', label: 'Schulbrote und Lunchboxen', icon: 'cube-outline', foods: ['Brotdose', 'Snack'] },
  { id: 'sport', label: 'Sportveranstaltung', icon: 'football-outline', foods: ['Snack', 'Brotdose', 'Fingerfood'] },
  { id: 'competition', label: 'Wettkampf', icon: 'trophy-outline', foods: ['Snack', 'Brotdose', 'Frühstück'] },
  { id: 'office', label: 'Bürofrühstück', icon: 'briefcase-outline', foods: ['Frühstück', 'Fingerfood', 'Kuchen & Gebäck'] },
  { id: 'trip', label: 'Ausflug', icon: 'map-outline', foods: ['Brotdose', 'Snack', 'Fingerfood'] },
  { id: 'custom', label: 'Individuelles Ereignis', icon: 'star-outline', foods: [] },
];
export const EVENT_CATEGORY_BY_ID = Object.fromEntries(EVENT_CATEGORIES.map((c) => [c.id, c])) as Record<EventCategory, (typeof EVENT_CATEGORIES)[number]>;

export type Recurrence = 'none' | 'weekly' | 'biweekly' | 'monthly' | 'yearly';
export const RECURRENCE_LABEL: Record<Recurrence, string> = {
  none: 'Einmalig',
  weekly: 'Wöchentlich',
  biweekly: 'Alle zwei Wochen',
  monthly: 'Monatlich',
  yearly: 'Jährlich',
};

/** ersetzt eine Mahlzeit · zusätzliche persönliche Mahlzeit · nur Vorbereitung für andere */
export type EventMode = 'replace' | 'extra' | 'forOthers';
export const EVENT_MODE_LABEL: Record<EventMode, string> = {
  replace: 'Ersetzt eine reguläre Mahlzeit',
  extra: 'Zusätzliche persönliche Mahlzeit',
  forOthers: 'Nur Vorbereitung für andere',
};

export interface EventRequirements {
  /** zwingende Ausschlüsse */
  must: {
    allergies: Allergen[];
    glutenFree: boolean;
    celiac: boolean;
    histamine: boolean;
    lactoseFree: boolean;
    noPork: boolean;
    diet: 'omni' | 'vegetarian' | 'vegan' | 'pescetarian';
    blocked: { key: string; name: string }[];
    /** schwangerschaftstauglich (z. B. Babyparty): Rohmilchkäse, roher Fisch, Rohwurst, rohe Eier vermeiden */
    pregnancy?: boolean;
  };
  /** persönliche Vorlieben (Bonus) */
  likes: string[];
  /** optionale Wünsche (Freitext, z. B. „etwas Süßes“) */
  wishes: string[];
}

export interface PlanEvent {
  id: string;
  title: string;
  category: EventCategory;
  date: string;
  time?: string;
  recurrence: Recurrence;
  until?: string;
  adults: number;
  children: number;
  foodTypes: string[];
  host?: string;
  /** Familienmitglieder, deren gespeicherte Anforderungen übernommen werden */
  participants: string[];
  req: EventRequirements;
  budgetEUR?: number;
  maxMinutes?: number;
  transport: boolean;
  cooling: boolean;
  /** Vorbereitung: Tage vor dem Ereignis (0 = am selben Tag) */
  prepDaysBefore: number;
  responsible?: string;
  mode: EventMode;
  slot?: Slot;
  /** eigene Portion (zählt in die persönliche Bilanz) */
  myPortion: number;
  /** eigene Portion tatsächlich gegessen (je Datum) */
  eaten?: Record<string, boolean>;
  /** gewählte Rezepte mit Portionen für das gesamte Ereignis */
  recipes: { recipeId: string; servings: number }[];
  /** Einkaufsauswahl für die Rezepte des Ereignisses */
  shop?: import('./types').ShopChoice;
  /** abgesagte Einzeltermine einer Serie */
  skip?: string[];
  familyId?: string;
  createdBy?: string;
  updatedAt: number;
}

export const emptyRequirements = (): EventRequirements => ({
  must: { allergies: [], glutenFree: false, celiac: false, histamine: false, lactoseFree: false, noPork: false, diet: 'omni', blocked: [] },
  likes: [],
  wishes: [],
});

/** Alle Termine einer Serie innerhalb einer Woche (Montag `weekStart`). */
export function occurrencesInWeek(ev: PlanEvent, weekStart: string): { day: number; date: string }[] {
  const out: { day: number; date: string }[] = [];
  const start = parseYmd(ev.date);
  const until = ev.until ? parseYmd(ev.until) : undefined;
  for (let d = 0; d < 7; d++) {
    const date = addDays(weekStart, d);
    const ds = ymd(date);
    if (date < start || (until && date > until) || ev.skip?.includes(ds)) continue;
    const diffDays = Math.round((date.getTime() - start.getTime()) / 86400000);
    let hit = false;
    switch (ev.recurrence) {
      case 'none':
        hit = diffDays === 0;
        break;
      case 'weekly':
        hit = diffDays % 7 === 0;
        break;
      case 'biweekly':
        hit = diffDays % 14 === 0;
        break;
      case 'monthly':
        hit = date.getDate() === start.getDate();
        break;
      case 'yearly':
        hit = date.getDate() === start.getDate() && date.getMonth() === start.getMonth();
        break;
    }
    if (hit) out.push({ day: d, date: ds });
  }
  return out;
}

/** Strengste Kombination aus Ereignis-Ausschlüssen und den Regeln ausgewählter Teilnehmender. */
export function eventRules(ev: PlanEvent, participantRules: DietRules[] = []): DietRules {
  const m = ev.req.must;
  const base: DietRules = {
    ...defaultRules(),
    lowSugar: false,
    strictGluten: m.glutenFree || m.celiac,
    celiac: m.celiac,
    histamine: m.histamine ? 'strict' : 'off',
    noPork: m.noPork,
    lactose: m.lactoseFree,
    allergies: [...m.allergies],
    diet: m.diet,
    blocked: [...m.blocked],
  };
  const order = { omni: 0, pescetarian: 1, vegetarian: 2, vegan: 3 } as const;
  for (const r of participantRules) {
    base.strictGluten ||= r.strictGluten;
    base.celiac ||= r.celiac;
    if (r.histamine === 'strict' || (r.histamine === 'mark' && base.histamine === 'off')) base.histamine = r.histamine;
    base.noPork ||= r.noPork;
    base.lactose ||= !!r.lactose;
    base.fructose ||= !!r.fructose;
    base.allergies = [...new Set([...(base.allergies ?? []), ...(r.allergies ?? [])])];
    if (order[r.diet ?? 'omni'] > order[base.diet ?? 'omni']) base.diet = r.diet;
    for (const b of r.blocked) if (!base.blocked.some((x) => x.key === b.key)) base.blocked.push(b);
    for (const [k, v] of Object.entries(r.tolerances)) if (v === 'no' || (v === 'unclear' && base.tolerances[k] !== 'no')) base.tolerances[k] = v;
  }
  return base;
}

export const eventGuests = (ev: PlanEvent) => ev.adults + ev.children;
/** Portionen für das Ereignis (Kinder ca. 0,6 Erwachsenenportionen) */
export const eventPortions = (ev: PlanEvent) => Math.max(1, Math.round((ev.adults + ev.children * 0.6) * 10) / 10);

export interface RankedRecipe {
  recipe: Recipe;
  score: number;
  status: ReturnType<typeof checkForRules>['status'];
  reasons: string[];
  /** grobe Kosten für das Ereignis */
  costEUR?: number;
}

/** Grobe Kostenschätzung über hinterlegte Kilopreise (nur Orientierung). */
export function costEstimate(r: Recipe, servings: number): number | undefined {
  let sum = 0;
  let known = 0;
  for (const i of r.ingredients) {
    const f = i.foodId ? FOOD_BY_ID[i.foodId] : undefined;
    if (!f || i.amount === undefined) continue;
    const price = f.price ?? DEFAULT_PRICE[f.kind];
    const g = gramsOf(i.amount, i.unit, f, i.unitSize);
    const grams = g.grams ?? (i.unit === 'Stück' ? i.amount * 100 : 10);
    sum += (grams / 1000) * price;
    known++;
  }
  if (!known) return undefined;
  return Math.round(((sum * servings) / Math.max(1, r.servings)) * 10) / 10;
}
const DEFAULT_PRICE: Record<string, number> = { veg: 3, fruit: 4, legume: 3, protein: 12, grain: 3, dairy: 4, fat: 10, spice: 20, other: 6 };

const NEEDS_COOLING = (r: Recipe) => r.ingredients.some((i) => (i.foodId ? FOOD_BY_ID[i.foodId]?.perishable : false));

/**
 * Rezeptvorschläge für ein Ereignis – zuerst aus der eigenen bzw. freigegebenen Familiensammlung.
 * Nicht passende Rezepte (zwingende Ausschlüsse) werden aussortiert.
 */
export function rankEventRecipes(
  recipes: Recipe[],
  ev: PlanEvent,
  rules: DietRules,
  ctx: { pantry?: PantryItem[]; planKeys?: Set<string> } = {},
): RankedRecipe[] {
  const cat = EVENT_CATEGORY_BY_ID[ev.category];
  const wanted = ev.foodTypes.length ? ev.foodTypes : cat.foods;
  const pantry = new Set((ctx.pantry ?? []).filter((p) => p.amount > 0).map((p) => p.foodKey));
  const servings = eventPortions(ev);
  const out: RankedRecipe[] = [];
  for (const r of recipes) {
    if (r.isIdea || !r.ingredients.length) continue;
    const check = checkForRules(r, rules);
    if (check.status === 'unsuitable') continue;
    const reasons: string[] = [];
    let score = check.status === 'suitable' ? 4 : check.status === 'adapt' ? 2 : 0.5;
    if (check.status === 'adapt') reasons.push('mit Anpassung geeignet');
    if (check.status === 'unknown') reasons.push('Verträglichkeit nicht ausreichend bekannt');
    const occ = EVENT_OCCASION[ev.category];
    if (occ && hasMoment(r, occ)) {
      score += 4;
      reasons.push(`Genussmoment: ${momentLabel(occ)}`);
    }
    const typeHit = MOMENT_TYPES.some((t) => hasMoment(r, t.id) && wanted.some((w) => w.toLowerCase().startsWith(t.label.toLowerCase().slice(0, 5))));
    const fits = typeHit || wanted.some((w) => r.category === w || r.tags.includes(w));
    if (fits) {
      score += 3;
      reasons.push('passt zum Anlass');
    }
    if (ev.req.must.pregnancy) {
      const risk = pregnancyRisks(r);
      if (risk.length) {
        score -= 5;
        reasons.push(`Schwangerschaft: ${risk.slice(0, 2).join(', ')} prüfen`);
      }
    }
    const keys = r.ingredients.map((i) => foodKeyOf(i));
    const pan = keys.filter((k) => pantry.has(k)).length;
    if (pan) {
      score += Math.min(2, pan * 0.5);
      reasons.push(`${pan} Zutat(en) im Vorrat`);
    }
    const overlap = keys.filter((k) => ctx.planKeys?.has(k)).length;
    if (overlap) {
      score += Math.min(1.5, overlap * 0.3);
      reasons.push('nutzt Zutaten aus dem Wochenplan');
    }
    if (ev.maxMinutes && r.minutes) {
      if (r.minutes <= ev.maxMinutes) score += 1;
      else {
        score -= 3;
        reasons.push(`dauert ${r.minutes} Min. (max. ${ev.maxMinutes})`);
      }
    }
    const cost = costEstimate(r, servings);
    if (ev.budgetEUR && cost !== undefined) {
      if (cost <= ev.budgetEUR) score += 0.8;
      else {
        score -= 2;
        reasons.push(`ca. ${cost.toFixed(0)} € – über Budget`);
      }
    }
    if (ev.transport) {
      const ok = r.occasion?.transport ?? ['Kuchen & Gebäck', 'Fingerfood', 'Snack', 'Brotdose', 'Salat'].includes(r.category);
      score += ok ? 1 : -2;
      if (!ok) reasons.push('schlecht transportierbar');
    }
    if (!ev.cooling && NEEDS_COOLING(r) && !r.occasion?.noCooling) {
      score -= 3;
      reasons.push('braucht Kühlung – Kühlmöglichkeit fehlt');
    }
    if (rules.histamine !== 'off' && ev.prepDaysBefore > 0 && NEEDS_COOLING(r)) {
      score -= 1;
      reasons.push('histaminarm: möglichst frisch zubereiten');
    }
    if (ev.req.likes.some((l) => keys.includes(l) || r.tags.includes(l))) {
      score += 1;
      reasons.push('trifft Vorlieben');
    }
    if (r.favorite) {
      score += 0.6;
      reasons.push('Favorit');
    }
    out.push({ recipe: r, score, status: check.status, reasons, costEUR: cost });
  }
  return out.sort((a, b) => b.score - a.score);
}

/** Zutatenbedarf eines Termins für alle Gäste. */
export function eventSources(ev: PlanEvent, date: string, day: number, recipes: Record<string, Recipe>): IngredientSource[] {
  const out: IngredientSource[] = [];
  for (const er of ev.recipes) {
    const r = recipes[er.recipeId];
    if (!r) continue;
    const k = er.servings / Math.max(1, r.servings);
    out.push({
      id: `${ev.id}:${date}:${r.id}`,
      kind: 'event',
      label: `${ev.title} (${date.slice(8, 10)}.${date.slice(5, 7)}.) · ${r.title}`,
      recipeTitle: r.title,
      recipeId: r.id,
      day,
      ingredients: r.ingredients.map((i) => ({ ...i, amount: i.amount === undefined ? undefined : i.amount * k })),
      people: ev.participants.length ? ev.participants : [ev.responsible ?? 'me'],
      eventId: ev.id,
      shop: ev.shop,
    });
  }
  return out;
}

/**
 * Persönliche Anrechnung: nur die eigene Portion zählt – ein Kuchen für einen Geburtstag
 * fließt nicht vollständig in die eigene Bilanz.
 */
export function personalIntake(ev: PlanEvent, occ: { day: number; date: string }, recipes: Record<string, Recipe>, personId = 'me'): ExtraIntake | undefined {
  // Rezeptmengen (Salat, Dip, Platte fürs Buffet) zählen nie als persönlich gegessene Menge
  const own = ev.recipes.filter((er) => recipes[er.recipeId] && !isBatch(recipes[er.recipeId]));
  if (ev.myPortion <= 0 || !own.length) return undefined;
  const total = own.reduce((s, er) => s + er.servings, 0) || 1;
  let n = { protein: 0, kcal: 0, fat: 0, carbs: 0, fiber: 0, veg: 0, fruit: 0 };
  for (const er of own) {
    const r = recipes[er.recipeId];
    if (!r) continue;
    // eigene Portion anteilig auf die gewählten Rezepte verteilt
    const share = (ev.myPortion * er.servings) / total;
    const per = recipeNutrition(r).perServing;
    n = { protein: n.protein + per.protein * share, kcal: n.kcal + per.kcal * share, fat: n.fat + per.fat * share, carbs: n.carbs + per.carbs * share, fiber: n.fiber + per.fiber * share, veg: n.veg + per.veg * share, fruit: n.fruit + per.fruit * share };
  }
  return { day: occ.day, personId, nutrition: scale(n, 1), label: ev.title, eaten: !!ev.eaten?.[occ.date] };
}

export function newEvent(partial: Partial<PlanEvent> & { id: string; date: string }): PlanEvent {
  return {
    title: 'Neues Ereignis',
    category: 'custom',
    recurrence: 'none',
    adults: 4,
    children: 0,
    foodTypes: [],
    participants: [],
    req: emptyRequirements(),
    transport: false,
    cooling: true,
    prepDaysBefore: 0,
    mode: 'forOthers',
    myPortion: 1,
    recipes: [],
    updatedAt: Date.now(),
    ...partial,
  };
}

/** Rezept einem Event hinzufügen (Rezeptmenge: Originalmenge, sonst Portionen für alle Gäste) – ohne Doppelungen */
export function addRecipeToEvent(ev: PlanEvent, r: Recipe): PlanEvent {
  const servings = isBatch(r) ? batchServings(r, 1) : eventPortions(ev);
  return { ...ev, recipes: [...ev.recipes.filter((x) => x.recipeId !== r.id), { recipeId: r.id, servings }], updatedAt: Date.now() };
}

/** Geplante Events ab heute (Serien immer), nach Datum */
export function upcomingEvents(events: PlanEvent[], today: string): PlanEvent[] {
  return events.filter((e) => e.date >= today || (e.recurrence !== 'none' && (!e.until || e.until >= today))).sort((a, b) => a.date.localeCompare(b.date));
}
