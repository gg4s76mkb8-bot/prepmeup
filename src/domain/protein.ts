import { Profile, Slot } from './types';
import { fmtNum } from './units';

export const PROTEIN_REFERENCE = {
  name: 'DGE-Referenzwerte für die Proteinzufuhr',
  publisher: 'Deutsche Gesellschaft für Ernährung e. V. (DGE)',
  url: 'https://www.dge.de/wissenschaft/referenzwerte/protein/',
  note:
    'Die DGE nennt für Erwachsene von 19 bis unter 65 Jahren 0,8 g Protein je kg Körpergewicht und Tag – für Frauen und Männer gleich. Ab 65 Jahren gelten 1,0 g/kg. Für Schwangere (ab dem 4. Monat) und Stillende gelten höhere Werte. Bei deutlichem Über- oder Untergewicht bezieht sich die Empfehlung auf das Normalgewicht.',
};

export interface ProteinFactor {
  factor: number;
  reason: string;
}

/** Empfohlene Zufuhr in g pro kg Körpergewicht und Tag nach DGE. */
export function proteinFactor(p: Pick<Profile, 'age' | 'sex' | 'condition'>): ProteinFactor {
  let factor: number;
  let reason: string;
  if (p.age < 15) {
    factor = 0.9;
    reason = 'Jugendliche 13 bis unter 15 Jahre';
  } else if (p.age < 19) {
    factor = p.sex === 'male' ? 0.9 : 0.8;
    reason = `${p.sex === 'male' ? 'Männliche' : 'Weibliche'} Jugendliche 15 bis unter 19 Jahre`;
  } else if (p.age < 65) {
    factor = 0.8;
    reason = 'Erwachsene 19 bis unter 65 Jahre (Frauen und Männer gleich)';
  } else {
    factor = 1.0;
    reason = 'Erwachsene ab 65 Jahren (Frauen und Männer gleich)';
  }
  if (p.sex === 'female') {
    const extra =
      p.condition === 'pregnant2'
        ? { f: 0.9, r: 'Schwangerschaft, 2. Trimester' }
        : p.condition === 'pregnant3'
          ? { f: 1.0, r: 'Schwangerschaft, 3. Trimester' }
          : p.condition === 'lactating'
            ? { f: 1.2, r: 'Stillzeit' }
            : undefined;
    if (extra && extra.f > factor) {
      factor = extra.f;
      reason = extra.r;
    }
  }
  return { factor, reason };
}

export interface ProteinTarget {
  suggested: number; // gerundet, g/Tag
  exact: number;
  factor: number;
  reason: string;
  /** Rechenweg als Text */
  calc: string;
  /** tatsächlich verwendetes Ziel (manuell oder Vorschlag) */
  target: number;
  manual: boolean;
}

export function proteinTarget(p: Profile): ProteinTarget {
  const { factor, reason } = proteinFactor(p);
  const exact = p.weightKg * factor;
  const suggested = Math.round(exact);
  const calc = `${fmtNum(p.weightKg, 1)} kg × ${fmtNum(factor, 1)} g/kg = ${fmtNum(exact, 1)} g → ${suggested} g pro Tag`;
  const manual = p.manualProteinTarget !== undefined && p.manualProteinTarget > 0;
  return { suggested, exact, factor, reason, calc, target: manual ? p.manualProteinTarget! : suggested, manual };
}

export const DEFAULT_MEAL_SHARES: Record<Slot, number> = {
  breakfast: 0.25,
  lunch: 0.3,
  dinner: 0.3,
  snack: 0.15,
};

/** Flexible Richtwerte je Mahlzeit, abgeleitet aus dem Tagesziel. */
export function mealTargets(target: number, shares: Record<Slot, number> = DEFAULT_MEAL_SHARES): Record<Slot, number> {
  const sum = Object.values(shares).reduce((a, b) => a + b, 0) || 1;
  return {
    breakfast: Math.round((target * shares.breakfast) / sum),
    lunch: Math.round((target * shares.lunch) / sum),
    dinner: Math.round((target * shares.dinner) / sum),
    snack: Math.round((target * shares.snack) / sum),
  };
}

/** DGE „5 am Tag“: etwa 400 g Gemüse und 250 g Obst täglich. */
export const DEFAULT_VEG_G = 400;
export const DEFAULT_FRUIT_G = 250;
