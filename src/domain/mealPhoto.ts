/**
 * Ernährungstracking per Foto: aus den erkannten Bestandteilen einer Mahlzeit (KI-Bilderkennung) werden
 * Nährwerte mit der Prepmeup-Lebensmitteltabelle berechnet.
 *
 * Grundsätze:
 * - Die KI erkennt nur Bestandteile, Mengen (wie auf dem Teller) und Zubereitung. Gerechnet wird mit der
 *   Lebensmitteltabelle (BLS/USDA-Richtwerte); die Richtwerte der KI je 100 g gelten nur für Lebensmittel, die die
 *   Tabelle nicht kennt, und sind als Schätzung gekennzeichnet.
 * - Gegartes wird auf Rohgewicht umgerechnet, wenn die Tabelle Rohwerte führt (Reis, Nudeln, Fleisch, Fisch).
 * - Nicht sichtbare Zutaten (Bratöl, Butter, Zucker) sind nie „sicher erkannt“: Sie werden als Vorschlag gezeigt
 *   und erst nach Bestätigung mitgerechnet.
 * - Unbekannte Nährwerte bleiben unbekannt (nie 0); alle Werte sind Schätzungen („ca.“).
 */
import { uid } from './dates';
import { FOOD_BY_ID, Food, matchFood } from './foods';
import { parseIngredientLine } from './instagram';
import { EXTRA_KEYS, ExtraKey, MICRO_KEYS, MicroKey, extra100, micros100 } from './micros';
import { countsAsVeg } from './nutrition';
import { checkIngredient } from './rules';
import type { DietRules, Ingredient } from './types';
import { gramsOf } from './units';

// ───────────────────────── Antwort der Bilderkennung ─────────────────────────

export type MealRole = 'hauptbestandteil' | 'beilage' | 'gemuese' | 'obst' | 'sauce' | 'fett' | 'getraenk' | 'sonstiges';
export type Confidence = 'hoch' | 'mittel' | 'niedrig';
type Per100 = Partial<Record<'kcal' | 'protein' | 'carbs' | 'fat' | 'fiber', number | null>>;

export interface AiMealItem {
  name: string;
  grams: number;
  grams_min: number | null;
  grams_max: number | null;
  preparation: string | null;
  cooked: boolean;
  role: MealRole;
  visible: boolean;
  confidence: Confidence;
  per100: Per100;
}
export interface AiMeal {
  recognized: boolean;
  reason: string | null;
  dish: string | null;
  items: AiMealItem[];
  questions: string[];
}

// ───────────────────────── Bestandteile ─────────────────────────

export interface MealItem {
  id: string;
  name: string;
  foodId?: string;
  /** Menge wie auf dem Teller (gegart, essbarer Anteil) */
  grams: number;
  range?: [number, number];
  preparation?: string;
  cooked: boolean;
  role: MealRole;
  /** im Foto sichtbar */
  visible: boolean;
  confidence: Confidence;
  /** nur für Lebensmittel ohne Tabellenwerte: Richtwerte der Bilderkennung (Schätzung) */
  aiPer100?: Partial<Record<'kcal' | 'protein' | 'carbs' | 'fat' | 'fiber', number>>;
  /** Herkunft: Foto, von Hand ergänzt/korrigiert, aus dem Hinweistext */
  source: 'photo' | 'manual' | 'note';
  /** unsichtbare, unsichere Zutat (z. B. Bratöl): Vorschlag, wird erst nach Bestätigung mitgerechnet */
  pending?: boolean;
}

/** Gegarte Lebensmittel, die die Tabelle eigens führt */
const COOKED_VARIANT: Record<string, string> = { reis: 'reis_gekocht', kartoffel: 'kartoffelpueree' };
/** Gargewicht je Rohgewicht (Reis/Nudeln nehmen Wasser auf, Fleisch und Fisch verlieren es) */
const YIELD: Record<string, number> = { nudeln: 2.3, nudeln_gf: 2.3, vollkornnudeln: 2.3, quinoa: 2.7, hirse: 2.6, linsen: 2.5, reis: 2.6, amaranth: 2.5, buchweizenmehl: 1 };
const yieldOf = (f: Food): number => {
  if (YIELD[f.id]) return YIELD[f.id];
  if (f.meat || f.fish) return 0.75;
  if (f.kind === 'grain') return 2.4;
  return 1;
};
/** Rohgewicht für die Berechnung: gegarte Menge ÷ Gargewicht, wenn die Tabelle Rohwerte führt */
export const rawGrams = (it: Pick<MealItem, 'grams' | 'cooked'>, f?: Food) => (f && it.cooked && (f.state ?? 'roh') === 'roh' ? it.grams / yieldOf(f) : it.grams);

/** passendes Lebensmittel der Tabelle (gegart, wenn es eine eigene gegarte Variante gibt) */
export function foodFor(name: string, cooked: boolean): Food | undefined {
  const f = matchFood(name);
  if (f && cooked && COOKED_VARIANT[f.id]) return FOOD_BY_ID[COOKED_VARIANT[f.id]];
  return f;
}

const cleanPer100 = (p?: Per100) => {
  if (!p) return undefined;
  const out: NonNullable<MealItem['aiPer100']> = {};
  for (const k of ['kcal', 'protein', 'carbs', 'fat', 'fiber'] as const) {
    const v = p[k];
    if (typeof v === 'number' && isFinite(v) && v >= 0) out[k] = v;
  }
  return Object.keys(out).length ? out : undefined;
};

const round5 = (n: number) => Math.max(1, Math.round(n / 5) * 5);

/** Antwort der Bilderkennung in bearbeitbare Bestandteile umwandeln */
export function itemsFromAi(ai: AiMeal): MealItem[] {
  return ai.items
    .filter((i) => i.name?.trim() && i.grams > 0)
    .map((i) => {
      const f = foodFor(i.name, i.cooked);
      const lo = i.grams_min ?? undefined;
      const hi = i.grams_max ?? undefined;
      return {
        id: uid('mi'),
        name: i.name.trim(),
        foodId: f?.id,
        grams: i.grams < 20 ? Math.round(i.grams) : round5(i.grams),
        range: lo !== undefined && hi !== undefined && hi > lo ? [Math.round(lo), Math.round(hi)] : undefined,
        preparation: i.preparation ?? undefined,
        cooked: i.cooked,
        role: i.role,
        visible: i.visible,
        confidence: i.confidence,
        aiPer100: f ? undefined : cleanPer100(i.per100),
        source: 'photo',
        // nicht sichtbare Zutaten nie als sicher erkannt
        pending: !i.visible && i.confidence !== 'hoch' ? true : undefined,
      } satisfies MealItem;
    });
}

/** neuer, von Hand ergänzter Bestandteil */
export function manualItem(name: string, grams: number, extra: Partial<MealItem> = {}): MealItem {
  const cooked = extra.cooked ?? false;
  const f = foodFor(name, cooked);
  return { id: uid('mi'), name: name.trim(), foodId: f?.id, grams, cooked, role: f?.kind === 'veg' ? 'gemuese' : f?.kind === 'fruit' ? 'obst' : f?.kind === 'fat' ? 'fett' : 'sonstiges', visible: true, confidence: 'hoch', source: 'manual', ...extra };
}

/** Lebensmittel austauschen oder Namen korrigieren: Tabellenzuordnung neu, Menge bleibt */
export function renameItem(it: MealItem, name: string): MealItem {
  const f = foodFor(name, it.cooked);
  return { ...it, name: name.trim(), foodId: f?.id, aiPer100: f ? undefined : it.aiPer100, source: 'manual', confidence: 'hoch', pending: undefined };
}

/** Zubereitung korrigieren („gebraten“ ⇒ gegart) */
export function withPreparation(it: MealItem, preparation: string): MealItem {
  const cooked = !/^roh$/i.test(preparation.trim());
  const f = foodFor(it.name, cooked);
  return { ...it, preparation: preparation.trim() || undefined, cooked, foodId: f?.id ?? it.foodId, source: 'manual' };
}

// ───────────────────────── Nährwerte ─────────────────────────

export type MealKey = 'protein' | 'kcal' | 'veg' | 'fruit' | 'carbs' | 'fat' | 'fiber' | MicroKey | ExtraKey;
export const MAIN_KEYS: MealKey[] = ['protein', 'kcal', 'veg', 'fruit'];
export const MORE_KEYS: MealKey[] = ['carbs', 'fat', 'fiber', 'sugar', 'satFat', 'iron', 'magnesium', 'calcium', 'vitC', 'b12', 'vitD', 'omega3', 'zinc'];
export const MEAL_LABEL: Record<MealKey, string> = {
  protein: 'Protein',
  kcal: 'Energie',
  veg: 'Gemüse',
  fruit: 'Obst',
  carbs: 'Kohlenhydrate',
  fat: 'Fett',
  fiber: 'Ballaststoffe',
  sugar: 'Zucker',
  satFat: 'Gesättigte Fettsäuren',
  iron: 'Eisen',
  magnesium: 'Magnesium',
  calcium: 'Calcium',
  vitC: 'Vitamin C',
  b12: 'Vitamin B12',
  vitD: 'Vitamin D',
  omega3: 'Omega-3-Fettsäuren',
  zinc: 'Zink',
};
export const MEAL_UNIT: Record<MealKey, string> = {
  protein: 'g', kcal: 'kcal', veg: 'g', fruit: 'g', carbs: 'g', fat: 'g', fiber: 'g', sugar: 'g', satFat: 'g',
  iron: 'mg', magnesium: 'mg', calcium: 'mg', vitC: 'mg', b12: 'µg', vitD: 'µg', omega3: 'g', zinc: 'mg',
};
const ALL_KEYS: MealKey[] = [...MAIN_KEYS, ...MORE_KEYS];

export type MealValues = Partial<Record<MealKey, number>>;
export interface MealNutrition {
  /** Summe der bekannten Werte (Schätzung) */
  values: MealValues;
  /** Werte, zu denen mindestens ein mengenrelevanter Bestandteil nichts liefert – keine Angabe statt 0 */
  unknown: MealKey[];
  /** Bestandteile, deren Werte auf Richtwerten der Bilderkennung beruhen */
  aiBased: string[];
  /** Bestandteile ganz ohne Nährwerte */
  missing: string[];
}

/** Nährwerte eines Bestandteils (ohne Anteil); unbekannte Schlüssel fehlen */
export function itemValues(it: MealItem): { values: MealValues; unknown: MealKey[] } {
  const f = it.foodId ? FOOD_BY_ID[it.foodId] : undefined;
  const values: MealValues = {};
  const unknown = new Set<MealKey>();
  const plateG = it.grams;
  if (f) {
    const k = rawGrams(it, f) / 100;
    const unk = f.unknownMacros ?? [];
    for (const key of ['protein', 'kcal', 'carbs', 'fat', 'fiber'] as const) {
      if (unk.includes(key)) unknown.add(key);
      else values[key] = f[key] * k;
    }
    values.veg = countsAsVeg(f.id) ? plateG : 0;
    values.fruit = f.kind === 'fruit' ? plateG : 0;
    const m = micros100(f.id);
    for (const key of MICRO_KEYS) {
      if (m) values[key] = (m[key] * rawGrams(it, f)) / 100;
      else unknown.add(key);
    }
    const x = extra100(f.id);
    for (const key of EXTRA_KEYS) {
      if (x && x[key] !== undefined) values[key] = (x[key]! * rawGrams(it, f)) / 100;
      else unknown.add(key);
    }
  } else {
    const k = plateG / 100;
    for (const key of ['protein', 'kcal', 'carbs', 'fat', 'fiber'] as const) {
      const v = it.aiPer100?.[key];
      if (v !== undefined) values[key] = v * k;
      else unknown.add(key);
    }
    // ohne Tabellenwert: Gemüse/Obst nur nach der erkannten Rolle
    values.veg = it.role === 'gemuese' ? plateG : 0;
    values.fruit = it.role === 'obst' ? plateG : 0;
    for (const key of [...MICRO_KEYS, ...EXTRA_KEYS]) unknown.add(key);
  }
  return { values, unknown: [...unknown] };
}

/** Summe der Mahlzeit × tatsächlich gegessener Anteil (1 = alles). Unbestätigte Vorschläge zählen nicht. */
export function mealNutrition(items: MealItem[], share = 1): MealNutrition {
  const values: MealValues = {};
  const unknown = new Set<MealKey>();
  const aiBased: string[] = [];
  const missing: string[] = [];
  for (const it of items) {
    if (it.pending || it.grams <= 0) continue;
    const v = itemValues(it);
    if (!it.foodId) (it.aiPer100 ? aiBased : missing).push(it.name);
    for (const k of v.unknown) unknown.add(k);
    for (const k of ALL_KEYS) if (v.values[k] !== undefined) values[k] = (values[k] ?? 0) + v.values[k]! * share;
  }
  const out: MealValues = {};
  for (const k of ALL_KEYS) if (values[k] !== undefined && !unknown.has(k)) out[k] = round(k, values[k]!);
  // Protein, Energie, Gemüse, Obst: auch bei Lücken die bekannte Summe zeigen (als „mind.“ gekennzeichnet)
  for (const k of MAIN_KEYS) if (out[k] === undefined && values[k] !== undefined) out[k] = round(k, values[k]!);
  return { values: out, unknown: ALL_KEYS.filter((k) => unknown.has(k)), aiBased, missing };
}

const round = (k: MealKey, v: number) => (k === 'kcal' || k === 'veg' || k === 'fruit' || k === 'magnesium' || k === 'calcium' ? Math.round(v) : k === 'b12' || k === 'vitD' || k === 'omega3' || k === 'zinc' || k === 'iron' ? Math.round(v * 100) / 100 : Math.round(v * 10) / 10);

/** „ca. 37 g“, „ca. 530 kcal“, „mind. ca. 30 g“ (Summe unvollständig), „nicht bestimmbar“ */
export function fmtMeal(k: MealKey, n: MealNutrition): string {
  const v = n.values[k];
  if (v === undefined) return 'nicht bestimmbar';
  const num = (k === 'kcal' ? Math.round(v).toLocaleString('de-DE') : String(v).replace('.', ','));
  return `${n.unknown.includes(k) ? 'mind. ' : ''}ca. ${num} ${MEAL_UNIT[k]}`;
}

// ───────────────────────── „Möchtest du etwas ergänzen?“ ─────────────────────────

const NUM_WORD = String.raw`(?:\d+(?:[.,]\d+)?|ein(?:e[mnr]?)?|zwei|drei|vier|halbe[nm]?|½)`;
const UNIT_WORD = String.raw`(?:EL|TL|Essl(?:ö|oe)ffel|Teel(?:ö|oe)ffel|g|Gramm|ml|Scheiben?|Stück|Prisen?|Handvoll|Becher|Schuss)`;
const AMOUNT_RE = new RegExp(String.raw`(?<![\p{L}\d])(${NUM_WORD})\s+(${UNIT_WORD})\.?\s+((?:[\p{Lu}][\p{L}-]*)(?:\s+[\p{Lu}][\p{L}-]*)?)`, 'gu');
const WITHOUT_RE = /(?:ohne|kein(?:e[nm]?)?)\s+([\p{L}-]{3,})/giu;
const SHARE_RE: [RegExp, number][] = [
  [/(?:nur\s+)?(?:die\s+)?hälfte|halbe\s+portion/i, 0.5],
  [/drei\s*viertel|¾/i, 0.75],
  [/(?:ein\s+)?viertel|¼/i, 0.25],
  [/(?:ein\s+)?drittel/i, 1 / 3],
];
const wordNum = (w: string) => ({ ein: 1, eine: 1, einem: 1, einen: 1, einer: 1, zwei: 2, drei: 3, vier: 4, halbe: 0.5, halben: 0.5, halbem: 0.5, '½': 0.5 })[w.toLowerCase()] ?? Number(w.replace(',', '.'));

export interface NoteEffect {
  add: MealItem[];
  /** Namen, die laut Hinweis nicht dabei waren („ohne Dressing“) */
  remove: string[];
  /** gegessener Anteil („nur die Hälfte gegessen“) */
  share?: number;
}

/**
 * Hinweis der Person auswerten – ohne Server, damit die Neuberechnung sofort passiert:
 * „Der Lachs wurde mit einem Esslöffel Olivenöl gebraten.“ ⇒ + 1 EL Olivenöl (≈ 9 g), sichtbar: nein, bestätigt.
 */
export function noteEffect(note: string): NoteEffect {
  const add: MealItem[] = [];
  for (const m of note.matchAll(AMOUNT_RE)) {
    const amount = wordNum(m[1]);
    if (!(amount > 0)) continue;
    const line = parseIngredientLine(`${amount} ${m[2]} ${m[3]}`);
    const f = line.foodId ? FOOD_BY_ID[line.foodId] : matchFood(line.name);
    if (!f || line.amount === undefined) continue;
    const g = gramsOf(line.amount, line.unit, f).grams;
    if (!g) continue;
    add.push({ ...manualItem(f.name, Math.round(g), { source: 'note', visible: false, role: f.kind === 'fat' ? 'fett' : f.kind === 'veg' ? 'gemuese' : 'sonstiges' }), name: line.name || f.name });
  }
  const remove = [...note.matchAll(WITHOUT_RE)].map((m) => m[1]);
  const share = /gegessen|geschafft|übrig|aufgegessen|davon/i.test(note) ? SHARE_RE.find(([re]) => re.test(note))?.[1] : undefined;
  return { add, remove, share };
}

/** Hinweis anwenden: ergänzte Zutaten ersetzen gleichartige Vorschläge (Bratöl ⇒ 1 EL Olivenöl), „ohne …“ entfernt */
export function applyNote(items: MealItem[], fx: NoteEffect): MealItem[] {
  let out = items.filter((it) => !fx.remove.some((r) => sameFood(it.name, r)));
  for (const a of fx.add) {
    const fa = a.foodId ? FOOD_BY_ID[a.foodId] : undefined;
    // gleiche Zutat oder unsicherer Fett-Vorschlag ⇒ ersetzen statt doppelt zählen
    const i = out.findIndex((it) => (it.foodId && it.foodId === a.foodId) || sameFood(it.name, a.name) || (it.pending && fa?.kind === 'fat' && it.role === 'fett'));
    if (i >= 0) out = out.map((it, k) => (k === i ? { ...a, id: it.id } : it));
    else out = [...out, a];
  }
  return out;
}
const sameFood = (a: string, b: string) => {
  const x = a.toLowerCase();
  const y = b.toLowerCase();
  if (x.includes(y) || y.includes(x)) return true;
  const fa = matchFood(a);
  return !!fa && fa.id === matchFood(b)?.id;
};

// ───────────────────────── Verträglichkeiten ─────────────────────────

/**
 * Prüfhinweise zu den erkannten Bestandteilen. Ein Foto zeigt nicht, ob etwas glutenfrei, laktosefrei oder
 * histaminarm ist – deshalb immer als dezenter Hinweis „bitte prüfen“, nie als sichere Aussage.
 */
export function mealHints(items: MealItem[], rules: DietRules): string[] {
  const out = new Set<string>();
  for (const it of items) {
    if (it.pending) continue;
    const ing: Ingredient = { id: it.id, name: it.name, amount: it.grams, unit: 'g', foodId: it.foodId };
    for (const iss of checkIngredient(ing, rules)) out.add(iss.text.replace(/^([^:]+):\s*/, '$1: ').replace(/\.$/, ''));
  }
  return [...out];
}

// ───────────────────────── Mahlzeit vorschlagen ─────────────────────────

export type MealSlot = 'breakfast' | 'lunch' | 'dinner' | 'snack';
/** Mahlzeit nach Uhrzeit: bis 10:30 Frühstück, bis 14:30 Mittagessen, bis 17:30 Snack, danach Abendessen */
export const slotForTime = (d = new Date()): MealSlot => {
  const m = d.getHours() * 60 + d.getMinutes();
  return m < 630 ? 'breakfast' : m < 870 ? 'lunch' : m < 1050 ? 'snack' : 'dinner';
};

/** Anteile für „Wie viel hast du gegessen?“ */
export const SHARES = [1, 0.75, 0.5, 0.25];
export const shareLabel = (s: number) => (s === 1 ? 'Alles' : s === 0.75 ? '¾' : s === 0.5 ? 'Hälfte' : s === 0.25 ? '¼' : `${Math.round(s * 100)} %`);
