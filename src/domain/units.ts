import { Food } from './foods';
import { Unit, UnitSize } from './types';

export type Dim = 'mass' | 'volume' | 'count' | 'other';

/** Einheit ohne feste Menge („Salz – nach Gefühl“) */
export const TO_TASTE: Unit = 'nach Gefühl';
const LEGACY_TO_TASTE = 'nach Geschmack';
/** Zutat braucht bewusst keine Menge (auch die frühere Bezeichnung „nach Geschmack“) */
export const noFixedAmount = (unit: Unit | string | undefined) => unit === TO_TASTE || unit === LEGACY_TO_TASTE;
/** Einheit vereinheitlichen: frühere Bezeichnung „nach Geschmack“ ⇒ „nach Gefühl“ */
export const normUnit = <U extends Unit | string>(unit: U): U => (unit === LEGACY_TO_TASTE ? (TO_TASTE as U) : unit);
/** „nach Gefühl“: nie eine Zahl speichern (keine künstliche 0 oder 1) */
export const normIngredient = <T extends { amount?: number; unit: Unit }>(i: T): T => (noFixedAmount(i.unit) ? { ...i, unit: TO_TASTE, amount: undefined } : i);
/** Menge fehlt wirklich (nicht „nach Gefühl“) */
export const amountMissing = (i: { amount?: number; unit: Unit | string }) => i.amount === undefined && !noFixedAmount(i.unit);

/**
 * Zentrale Einheitenauswahl – für Rezepteditor, alle Importe (Link, Bring!, Screenshot, Text) und Korrekturen.
 * Keine eigenen, eingeschränkten Listen in einzelnen Ansichten.
 */
export const UNIT_GROUPS: { label: string; units: Unit[] }[] = [
  { label: 'Gewicht & Volumen', units: ['g', 'kg', 'ml', 'l', 'Stück'] },
  { label: 'Löffel & kleine Mengen', units: ['EL', 'TL', 'Prise', 'Messerspitze', 'Tropfen', 'Schuss'] },
  { label: 'Packungen & Gebinde', units: ['Päckchen', 'Packung', 'Becher', 'Dose', 'Glas'] },
  { label: 'Küchenmaße', units: ['Handvoll', 'Bund', 'Zweig', 'Blatt', 'Scheibe', 'Zehe'] },
  { label: 'Ohne feste Menge', units: ['nach Gefühl'] },
];

export const EL_ML = 15;
export const TL_ML = 5;

/** Rechnet eine Menge in ihre Basiseinheit um: g, ml oder Stück. */
export function toBase(amount: number, unit: Unit): { dim: Dim; value: number; unit: string } {
  switch (unit) {
    case 'g':
      return { dim: 'mass', value: amount, unit: 'g' };
    case 'kg':
      return { dim: 'mass', value: amount * 1000, unit: 'g' };
    case 'ml':
      return { dim: 'volume', value: amount, unit: 'ml' };
    case 'l':
      return { dim: 'volume', value: amount * 1000, unit: 'ml' };
    case 'EL':
      return { dim: 'volume', value: amount * EL_ML, unit: 'ml' };
    case 'TL':
      return { dim: 'volume', value: amount * TL_ML, unit: 'ml' };
    case 'Stück':
    case 'Zehe':
      return { dim: 'count', value: amount, unit: 'Stück' };
    default:
      return { dim: 'other', value: amount, unit };
  }
}

/** Einheiten, die keine feste Größe haben (Gebinde und Küchenmaße) */
export const LOOSE_UNITS: Unit[] = ['Päckchen', 'Packung', 'Becher', 'Dose', 'Glas', 'Handvoll', 'Schuss', 'Bund', 'Zweig', 'Blatt', 'Scheibe'];
/** Kleinstmengen mit üblicher Näherung (Nährwerte vernachlässigbar, immer als geschätzt markiert) */
export const TINY_UNIT_G: Partial<Record<Unit, number>> = { Prise: 0.4, Messerspitze: 0.5, Tropfen: 0.05 };
/** Ein Schuss entspricht etwa 10 ml – ausdrücklich nur eine Schätzung */
export const SCHUSS_ML = 10;

const PLURAL: Partial<Record<Unit, string>> = {
  Prise: 'Prisen',
  Messerspitze: 'Messerspitzen',
  Packung: 'Packungen',
  Dose: 'Dosen',
  Glas: 'Gläser',
  Zweig: 'Zweige',
  Blatt: 'Blätter',
  Scheibe: 'Scheiben',
  Zehe: 'Zehen',
};

/** Einheit grammatikalisch passend: „1 Dose“, „2 Dosen“, „½ Päckchen“. */
export function unitLabel(unit: Unit | string, amount?: number): string {
  if (noFixedAmount(unit)) return TO_TASTE;
  if (amount !== undefined && amount > 1 + 1e-9 && PLURAL[unit as Unit]) return PLURAL[unit as Unit]!;
  return unit;
}

/** Einheiten, bei denen Brüche lesbarer sind als Dezimalzahlen */
export const fractionUnit = (unit: Unit | string) => !['g', 'kg', 'ml', 'l'].includes(unit);

const FRACTION_CHARS: Record<string, number> = { '½': 0.5, '¼': 0.25, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': 0.125 };
const WORD_NUMBERS: Record<string, number> = { ein: 1, eine: 1, einen: 1, einem: 1, einer: 1, zwei: 2, drei: 3, vier: 4, fünf: 5, halbe: 0.5, halben: 0.5, halb: 0.5 };

/**
 * Menge aus Text: ganze Zahlen, Dezimalzahlen (Komma oder Punkt) und Brüche
 * („1/2“, „½“, „1 1/2“, „1½“, „eine“). Spannen wie „2–3“ bleiben bewusst unklar.
 */
export function parseAmount(input: string): number | undefined {
  const s = input.trim().toLowerCase();
  if (!s) return undefined;
  if (WORD_NUMBERS[s] !== undefined) return WORD_NUMBERS[s];
  if (FRACTION_CHARS[s] !== undefined) return FRACTION_CHARS[s];
  const mixedChar = s.match(/^(\d+)\s*([½¼¾⅓⅔⅛])$/);
  if (mixedChar) return Number(mixedChar[1]) + FRACTION_CHARS[mixedChar[2]];
  const mixed = s.match(/^(\d+)\s+(\d+)\s*\/\s*(\d+)$/);
  if (mixed && Number(mixed[3]) > 0) return Number(mixed[1]) + Number(mixed[2]) / Number(mixed[3]);
  const frac = s.match(/^(\d+)\s*\/\s*(\d+)$/);
  if (frac) return Number(frac[2]) > 0 ? Number(frac[1]) / Number(frac[2]) : undefined;
  if (/^\d+(?:[.,]\d+)?\s*[-–]\s*\d+(?:[.,]\d+)?$/.test(s)) return undefined;
  if (!/^\d*(?:[.,]\d+)?$|^\d+[.,]?$/.test(s)) return undefined;
  const n = Number(s.replace(',', '.'));
  return Number.isFinite(n) && n >= 0 ? n : undefined;
}

const NICE_FRACTIONS: [number, string][] = [
  [0.125, '⅛'],
  [0.25, '¼'],
  [1 / 3, '⅓'],
  [0.5, '½'],
  [2 / 3, '⅔'],
  [0.75, '¾'],
];

/** Zahl als Bruch, wenn sie einem gängigen Bruch entspricht (1,5 → „1½“, 0,25 → „¼“), sonst deutsch formatiert. */
export function fmtFraction(n: number): string {
  const whole = Math.floor(n + 1e-9);
  const rest = n - whole;
  if (rest < 0.02) return fmtNum(whole, 0);
  const hit = NICE_FRACTIONS.find(([v]) => Math.abs(v - rest) < 0.02);
  if (hit) return whole ? `${whole}${hit[1]}` : hit[1];
  return fmtNum(n, 2);
}

/** Bekannte Umrechnung einer Einheit in g oder ml – aus der Zutat (eigene Angabe) oder dem Lebensmittel. */
export function unitConversion(unit: Unit, food?: Food, unitSize?: UnitSize): { value: number; base: 'g' | 'ml'; estimated: boolean } | undefined {
  if (unitSize && unitSize.amount > 0) return { value: unitSize.amount, base: unitSize.unit, estimated: false };
  const known = food?.unitG?.[unit];
  // Küchenmaße wie Handvoll oder Scheibe schwanken immer – auch mit hinterlegtem Richtwert geschätzt
  if (known) return { value: known, base: 'g', estimated: !['Päckchen', 'Packung', 'Dose', 'Becher', 'Glas'].includes(unit) };
  if (TINY_UNIT_G[unit] !== undefined) return { value: TINY_UNIT_G[unit]!, base: 'g', estimated: true };
  if (unit === 'Schuss') return { value: SCHUSS_ML, base: 'ml', estimated: true };
  if (unit === 'Zehe' && food?.pieceG) return { value: food.pieceG, base: 'g', estimated: true };
  return undefined;
}

export interface Grams {
  grams?: number;
  estimated: boolean;
  /** Flüssigkeit/Volumen ohne hinterlegte Dichte – nicht in Gramm umrechenbar */
  noDensity?: boolean;
  /** Einheit ohne bekannte Umrechnung (z. B. Päckchen ohne Grammangabe) */
  unknownUnit?: boolean;
}

/** Gewicht einer Zutatenmenge in Gramm – für die Nährwertberechnung. */
export function gramsOf(amount: number, unit: Unit, food?: Food, unitSize?: UnitSize): Grams {
  const conv = toBase(amount, unit).dim === 'other' || unit === 'Zehe' ? unitConversion(unit, food, unitSize) : undefined;
  if (conv) {
    if (conv.base === 'g') return { grams: amount * conv.value, estimated: conv.estimated };
    const ml = amount * conv.value;
    if (food?.density) return { grams: ml * food.density, estimated: conv.estimated };
    if (!food || food.kind === 'spice') return { grams: ml, estimated: true };
    return { estimated: true, noDensity: true };
  }
  const b = toBase(amount, unit);
  if (b.dim === 'mass') return { grams: b.value, estimated: false };
  if (b.dim === 'volume') {
    // Flüssigkeiten nur mit geeigneter Dichte umrechnen. Gewürze/Kräuter ohne nennenswerte
    // Nährwerte werden mit 1 g/ml geschätzt.
    if (food?.density) return { grams: b.value * food.density, estimated: unit === 'EL' || unit === 'TL' };
    if (food?.kind === 'spice') return { grams: b.value, estimated: true };
    return { estimated: true, noDensity: true };
  }
  if (b.dim === 'count') {
    if (food?.pieceG) return { grams: b.value * food.pieceG, estimated: true };
    return { estimated: true };
  }
  // Keine pauschale Grammangabe für Päckchen, Packungen, Dosen usw. – ohne Umrechnung bleibt der Nährwert offen
  return { estimated: true, unknownUnit: true };
}

const nf = (digits: number) =>
  new Intl.NumberFormat('de-DE', { maximumFractionDigits: digits, minimumFractionDigits: 0 });

/** Zahl im deutschen Format, sinnvoll gerundet. */
export function fmtNum(n: number, digits?: number): string {
  const d = digits ?? (Math.abs(n) >= 100 ? 0 : Math.abs(n) >= 10 ? 0 : 1);
  return nf(d).format(n);
}

/** Basiseinheiten lesbar formatieren: 1200 g → 1,2 kg; 1500 ml → 1,5 l. */
export function fmtQty(value: number, unit: string): string {
  if (unit === 'g' && value >= 1000) return `${fmtNum(value / 1000, 2)} kg`;
  if (unit === 'ml' && value >= 1000) return `${fmtNum(value / 1000, 2)} l`;
  if (unit === 'g' || unit === 'ml') return `${fmtNum(Math.round(value))} ${unit}`;
  if (fractionUnit(unit)) return `${fmtFraction(value)} ${unitLabel(unit, value)}`;
  return `${fmtNum(value, 2)} ${unit}`;
}

/** Zahl einer Menge ohne Einheit („1,5“, „½“) */
function fmtAmountNum(amount: number, unit: Unit): string {
  if (fractionUnit(unit)) return fmtFraction(amount);
  return fmtNum(unit === 'g' || unit === 'ml' ? Math.round(amount) : Math.round(amount * 100) / 100, 2);
}

/** „2–3“, „2-3“, „2 bis 3“ ⇒ obere Grenze + Anteil der unteren Grenze */
export function parseRange(input: string): { amount: number; rangeMin: number } | undefined {
  const m = input.trim().match(/^(\d+(?:[.,]\d+)?|[½¼¾⅓⅔])\s*(?:[-–—]|bis)\s*(\d+(?:[.,]\d+)?|[½¼¾⅓⅔])$/i);
  if (!m) return undefined;
  const lo = parseAmount(m[1]);
  const hi = parseAmount(m[2]);
  if (lo === undefined || hi === undefined || !(hi > 0) || lo >= hi) return undefined;
  return { amount: hi, rangeMin: lo / hi };
}

/** Mengeneingabe mit Spanne: „2–3“ ⇒ { amount: 3, rangeMin: ⅔ }, „2“ ⇒ { amount: 2 } */
export function parseQty(input: string): { amount?: number; rangeMin?: number } {
  const r = parseRange(input);
  if (r) return r;
  return { amount: parseAmount(input) };
}

/** Mengentext für ein Eingabefeld: „2–3“ bzw. „½“ */
export function qtyText(amount: number | undefined, unit: Unit, rangeMin?: number): string {
  if (amount === undefined || noFixedAmount(unit)) return '';
  return rangeMin ? `${fmtAmountNum(amount * rangeMin, unit)}–${fmtAmountNum(amount, unit)}` : fmtAmountNum(amount, unit);
}

/** Mittlere Menge einer Spanne – für Nährwerte („2–3 EL“ ⇒ 2,5 EL) */
export const midAmount = (amount: number, rangeMin?: number) => (rangeMin ? (amount * (1 + rangeMin)) / 2 : amount);

/** Menge + Einheit aus dem Rezept (z. B. „1,5 EL“, „2–3 EL“). */
export function fmtAmount(amount: number | undefined, unit: Unit, rangeMin?: number): string {
  if (noFixedAmount(unit)) return TO_TASTE;
  if (amount === undefined) return 'Menge fehlt';
  if (rangeMin) return `${fmtAmountNum(amount * rangeMin, unit)}–${fmtAmount(amount, unit)}`;
  if (fractionUnit(unit)) return `${fmtFraction(amount)} ${unitLabel(unit, amount)}`;
  const rounded = unit === 'g' || unit === 'ml' ? Math.round(amount) : Math.round(amount * 100) / 100;
  return `${fmtNum(rounded, 2)} ${unit}`;
}

/** Zutat als Text: „200 g Feta“, „Salz – nach Gefühl“ (ohne erfundene Menge) */
export function fmtIngredientLine(i: { name: string; amount?: number; unit: Unit; rangeMin?: number }): string {
  if (noFixedAmount(i.unit)) return `${i.name} – ${TO_TASTE}`;
  if (i.amount === undefined) return i.name;
  return `${fmtAmount(i.amount, i.unit, i.rangeMin)} ${i.name}`;
}

/** Rezept vereinheitlichen: „nach Gefühl“ ohne Zahl (auch im gespeicherten Original bei Alternativen) */
export function normRecipeUnits<R extends { ingredients: { amount?: number; unit: Unit }[]; swap?: { base: { ingredients: { amount?: number; unit: Unit }[] } } }>(r: R): R {
  const fix = <T extends { amount?: number; unit: Unit }>(xs: T[]) => (xs.some((i) => noFixedAmount(i.unit) && (i.unit !== TO_TASTE || i.amount !== undefined)) ? xs.map(normIngredient) : xs);
  const ingredients = fix(r.ingredients);
  const base = r.swap ? fix(r.swap.base.ingredients) : undefined;
  if (ingredients === r.ingredients && base === r.swap?.base.ingredients) return r;
  return { ...r, ingredients, ...(r.swap && base ? { swap: { ...r.swap, base: { ...r.swap.base, ingredients: base } } } : {}) };
}
