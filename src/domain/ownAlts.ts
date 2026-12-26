/**
 * Eigene Zutatenalternativen.
 *
 * - Eigene Zutaten werden als persönliche Lebensmittel registriert (FOOD_BY_ID) – damit gelten für sie
 *   automatisch Nährwerte, Verträglichkeitsprüfung, Rezeptlabels, Einkaufsliste und Wochenplan.
 * - Bekannte Angaben werden aus einer Grundlage übernommen (z. B. „Feta laktosefrei“ ← Feta), aber nur
 *   dort, wo der Name nichts anderes sagt. Unklare Angaben bleiben unklar – nichts wird erfunden:
 *   laktosefreier Feta ist weiterhin gereifter Käse (Histamin wie Feta) und enthält Milcheiweiß.
 * - Eine eigene Alternative verknüpft eine Ausgangszutat mit einer Zutat (eigene oder aus der Datenbank)
 *   und erscheint künftig in jedem Rezept mit dieser Ausgangszutat im Auswahlrad.
 */
import { AISLES, FOOD_BY_ID, FOODS, Food, normalizeName } from './foods';
import type { Ingredient, Unit } from './types';

export type MacroKey = 'protein' | 'kcal' | 'fat' | 'carbs' | 'fiber';
export const MACRO_KEYS: MacroKey[] = ['protein', 'kcal', 'carbs', 'fat', 'fiber'];
export const MACRO_LABEL: Record<MacroKey, string> = {
  protein: 'Protein',
  kcal: 'Energie',
  carbs: 'Kohlenhydrate',
  fat: 'Fett',
  fiber: 'Ballaststoffe',
};

/** ja / nein / undefined = unklar */
export type Tri = boolean | undefined;

export interface OwnFood {
  id: string;
  name: string;
  /** Lebensmittel, aus dem bekannte Angaben übernommen werden (Histamin, Allergene, Dichte, Abteilung …) */
  baseId?: string;
  /** Nährwerte je 100 g; fehlend = unbekannt */
  per100: Partial<Record<MacroKey, number>>;
  props: { glutenFree?: boolean; lactoseFree?: boolean; vegan?: boolean };
  updatedAt: number;
}

export interface OwnAlt {
  /** `${from}>${foodId}` */
  id: string;
  /** Ausgangszutat: foodId oder `name:<normalisiert>` bei unbekannten Zutaten */
  from: string;
  /** gewählte Zutat (eigene `own_…` oder aus der Datenbank) */
  foodId: string;
  /** Mengenfaktor gegenüber der Originalmenge (1 = gleiche Menge) */
  ratio?: number;
  /** abweichende Einheit */
  unit?: Unit;
  /** kurzer Hinweis für den Zubereitungstext */
  note?: string;
  createdAt: number;
  updatedAt: number;
}

export const altSourceKey = (ing: Pick<Ingredient, 'foodId' | 'name'>) => (ing.foodId && FOOD_BY_ID[ing.foodId] ? ing.foodId : `name:${normalizeName(ing.name)}`);
export const ownAltId = (from: string, foodId: string) => `${from}>${foodId}`;
export const ownFoodId = (name: string) => `own_${normalizeName(name).replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/\s+/g, '_').slice(0, 40) || 'zutat'}`;

const has = (n: string, re: RegExp) => re.test(n.toLowerCase());
const LACTOSE_FREE = /laktosefrei|lactosefrei|ohne laktose/;
const GLUTEN_FREE = /glutenfrei|ohne gluten/;
const VEGAN = /\bvegan|pflanzlich/;

/**
 * Eigenschaften aus Name und Grundlage – nur, was sich eindeutig ergibt.
 * Grundlage liefert ihren bekannten Stand; ein Hinweis im Namen („laktosefrei“) hat Vorrang.
 */
export function deriveProps(name: string, base?: Food): OwnFood['props'] {
  const props: OwnFood['props'] = {};
  if (has(name, LACTOSE_FREE)) props.lactoseFree = true;
  else if (base && !base.composite) props.lactoseFree = base.lactose === 'high' ? false : base.dairy === 'animal' && base.lactose !== 'low' ? undefined : true;
  if (has(name, GLUTEN_FREE)) props.glutenFree = true;
  else if (base && base.gluten !== 'check') props.glutenFree = base.gluten === 'free';
  if (has(name, VEGAN)) props.vegan = true;
  else if (base && !base.composite) props.vegan = base.animal ? false : undefined;
  return props;
}

/** Grundlage zu einem Namen: Ausgangszutat, wenn ihr Name enthalten ist („Feta laktosefrei“ ← Feta) */
export function guessBase(name: string, from?: Food): Food | undefined {
  const n = normalizeName(name);
  if (from && !from.own && [from.name, ...from.aliases].some((x) => n.includes(normalizeName(x).split(' ')[0]))) return from;
  return undefined;
}

/** Nährwerte der Grundlage als Vorschlag (bleiben bearbeitbar) */
export const basePer100 = (base?: Food): OwnFood['per100'] =>
  base
    ? {
        protein: base.protein,
        kcal: base.kcal,
        carbs: base.carbs,
        fat: base.fat,
        fiber: base.fiber,
      }
    : {};

/** Lebensmittel-Datensatz für eine eigene Zutat */
export function toFood(o: OwnFood): Food {
  const b = o.baseId && !o.baseId.startsWith('own_') ? FOOD_BY_ID[o.baseId] : undefined;
  const unknownMacros = (['protein', 'kcal', 'fat', 'carbs', 'fiber'] as MacroKey[]).filter((k) => typeof o.per100[k] !== 'number');
  const unclear: NonNullable<Food['unclear']> = [];
  const p = o.props;
  // Laktose: Kennzeichnung schlägt Grundlage; ohne Angabe unklar
  const lactose: Food['lactose'] = p.lactoseFree === true ? 'low' : p.lactoseFree === false ? 'high' : undefined;
  if (p.lactoseFree === undefined) unclear.push('lactose');
  if (p.vegan === undefined) unclear.push('vegan');
  if (!b) unclear.push('allergens');
  const allergens = p.vegan ? (b?.allergens ?? []).filter((a) => a !== 'milk' && a !== 'eggs') : b?.allergens;
  return {
    id: o.id,
    name: o.name,
    aliases: [normalizeName(o.name)],
    aisle: b?.aisle ?? (AISLES.includes('Sonstiges') ? 'Sonstiges' : AISLES[0]),
    kind: b?.kind ?? 'other',
    protein: o.per100.protein ?? 0,
    kcal: o.per100.kcal ?? 0,
    fat: o.per100.fat ?? 0,
    carbs: o.per100.carbs ?? 0,
    fiber: o.per100.fiber ?? 0,
    pieceG: b?.pieceG,
    density: b?.density,
    pack: b?.pack,
    unitG: b?.unitG,
    color: b?.color ?? '#E7D9CF',
    gluten: p.glutenFree === true ? 'free' : p.glutenFree === false ? 'contains' : 'check',
    // Histamin wird nie aus einer Kennzeichnung wie „laktosefrei“ abgeleitet: Grundlage oder unklar
    histamine: b?.histamine ?? 'check',
    histamineNote: b ? b.histamineNote : 'eigene Zutat – Verträglichkeit individuell prüfen',
    pork: p.vegan ? false : b?.pork,
    allergens,
    micro: b?.micro,
    dairy: b?.dairy ? (p.vegan ? 'plant' : b.dairy) : undefined,
    lactose: lactose ?? (b?.dairy === 'animal' ? undefined : b?.lactose),
    fructose: b?.fructose,
    meat: p.vegan ? false : b?.meat,
    fish: p.vegan ? false : b?.fish,
    animal: p.vegan === true ? false : p.vegan === false ? true : b?.animal,
    perishable: b?.perishable,
    addedSugar: b?.addedSugar,
    state: b?.state ?? 'verzehrfertig',
    own: true,
    unknownMacros: unknownMacros.length ? unknownMacros : undefined,
    unclear: unclear.length ? unclear : undefined,
  };
}

// ───────────────────────── Register ─────────────────────────

/** Ausgangszutat → eigene Alternativen (neueste zuerst) */
let ALT_BY_FROM: Record<string, OwnAlt[]> = {};
let version = 0;
const listeners = new Set<() => void>();

export const ownAltsFor = (from: string): OwnAlt[] => ALT_BY_FROM[from] ?? [];
export const ownAlt = (from: string, foodId: string): OwnAlt | undefined => ownAltsFor(from).find((a) => a.foodId === foodId);
export const ownVersion = () => version;
export const onOwnChange = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

/** Eigene Zutaten und Alternativen registrieren (nach dem Laden, nach Änderungen und nach dem Sync). */
export function registerOwn(foods: Record<string, OwnFood>, alts: Record<string, OwnAlt>) {
  for (let i = FOODS.length - 1; i >= 0; i--) if (FOODS[i].own) FOODS.splice(i, 1);
  for (const id of Object.keys(FOOD_BY_ID)) if (FOOD_BY_ID[id].own) delete FOOD_BY_ID[id];
  for (const o of Object.values(foods)) {
    if (!o?.id || !o.name || FOOD_BY_ID[o.id]) continue;
    const food = toFood(o);
    FOODS.push(food);
    FOOD_BY_ID[o.id] = food;
  }
  const by: Record<string, OwnAlt[]> = {};
  for (const a of Object.values(alts)) if (a?.from && a.foodId) (by[a.from] ??= []).push(a);
  for (const k of Object.keys(by)) by[k].sort((x, y) => y.updatedAt - x.updatedAt);
  ALT_BY_FROM = by;
  version++;
  listeners.forEach((fn) => fn());
}

/** Zutatensuche während der Eingabe: Datenbank und eigene Zutaten, beste Treffer zuerst */
export function searchFoods(q: string, limit = 6): Food[] {
  const n = normalizeName(q);
  if (n.length < 2) return [];
  const scored: { f: Food; s: number }[] = [];
  for (const f of FOODS) {
    const names = [f.name, ...f.aliases].map(normalizeName);
    let s = 0;
    for (const x of names) {
      if (x === n) s = Math.max(s, 100);
      else if (x.startsWith(n)) s = Math.max(s, 80 - x.length / 10);
      else if (x.includes(n)) s = Math.max(s, 60 - x.length / 10);
      else if (n.split(' ').every((w) => x.includes(w))) s = Math.max(s, 50);
    }
    if (s) scored.push({ f, s: s + (f.own ? 5 : 0) });
  }
  return scored
    .sort((a, b) => b.s - a.s)
    .slice(0, limit)
    .map((x) => x.f);
}
