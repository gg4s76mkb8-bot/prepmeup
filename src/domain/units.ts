import { Food } from './foods';
import { Unit } from './types';

export type Dim = 'mass' | 'volume' | 'count' | 'other';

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

export interface Grams {
  grams?: number;
  estimated: boolean;
  /** Flüssigkeit/Volumen ohne hinterlegte Dichte – nicht in Gramm umrechenbar */
  noDensity?: boolean;
}

/** Gewicht einer Zutatenmenge in Gramm – für die Nährwertberechnung. */
export function gramsOf(amount: number, unit: Unit, food?: Food): Grams {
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
  if (unit === 'Prise') return { grams: amount * 0.5, estimated: true };
  if (unit === 'Bund') return { grams: amount * 30, estimated: true };
  return { estimated: true };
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
  return `${fmtNum(value, 2)} ${unit}`;
}

/** Menge + Einheit aus dem Rezept (z. B. „1,5 EL“). */
export function fmtAmount(amount: number | undefined, unit: Unit): string {
  if (amount === undefined) return 'Menge fehlt';
  const rounded = unit === 'g' || unit === 'ml' ? Math.round(amount) : Math.round(amount * 100) / 100;
  return `${fmtNum(rounded, 2)} ${unit}`;
}
