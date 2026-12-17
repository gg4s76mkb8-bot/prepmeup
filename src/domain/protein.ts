import { Profile, Slot } from './types';
import { adultNeeds, bmrMifflin, childNeeds } from './needs';
import { palOf } from './person';
import { fmtNum } from './units';

/**
 * Proteinbedarf – dynamisch statt pauschal:
 * Tagesprotein (g) = Körpergewicht (kg) × gewählter Faktor (g/kg).
 * Das Geschlecht allein bestimmt den Faktor nicht.
 */
export const PROTEIN_REFERENCE = {
  name: 'DGE-Referenzwerte für die Proteinzufuhr',
  publisher: 'Deutsche Gesellschaft für Ernährung e. V. (DGE)',
  url: 'https://www.dge.de/wissenschaft/referenzwerte/protein/',
  note:
    'Orientierung für Erwachsene: 0,8 g Protein je kg Körpergewicht und Tag bei geringer Aktivität (DGE-Referenzwert für gesunde Erwachsene unter 65 Jahren; ab 65 Jahren 1,0 g/kg). Bei regelmäßigem Krafttraining und Muskelaufbau werden in der Sporternährung etwa 1,4–2,0 g/kg genutzt. Den Faktor wählst du selbst – das Geschlecht allein bestimmt ihn nicht.',
};

export const PROTEIN_FACTOR_PRESETS: { factor: number; label: string }[] = [
  { factor: 0.8, label: 'Geringe Aktivität (Referenzwert Erwachsene < 65)' },
  { factor: 1.0, label: 'Ab 65 Jahren (DGE)' },
  { factor: 1.4, label: 'Regelmäßiger Sport' },
  { factor: 1.6, label: 'Krafttraining' },
  { factor: 2.0, label: 'Muskelaufbau, intensives Krafttraining' },
];

export const SPECIAL_CONDITION_LABEL: Record<Profile['condition'], string> = {
  none: 'Keine',
  pregnant: 'Schwangerschaft',
  lactating: 'Stillzeit',
  kidney: 'Nierenerkrankung',
  other: 'Andere besondere Situation',
};

export const SPECIAL_CONDITION_NOTE =
  'Für Schwangerschaft, Stillzeit, Nierenerkrankungen und andere besondere Situationen gibt Prepmeup keine automatische Standardempfehlung. Bitte das Proteinziel fachlich abklären und manuell eintragen.';

export interface ProteinTarget {
  /** Rechenwert Gewicht × Faktor, gerundet */
  suggested: number;
  exact: number;
  factor: number;
  /** Rechenweg als Text */
  calc: string;
  /** tatsächlich verwendetes Ziel (manuell oder berechnet) */
  target: number;
  manual: boolean;
  /** Besondere Situation ohne manuelles Ziel: Wert ist keine Empfehlung */
  needsReview: boolean;
  /** Hinweise, z. B. Alter */
  hints: string[];
}

const round1 = (n: number) => Math.round(n * 10) / 10;

export function proteinTarget(p: Profile): ProteinTarget {
  if (p.age < 18) {
    // Kinder/Jugendliche: altersbezogener Referenzwert statt Erwachsenenfaktor
    const n = childNeeds(p);
    const manual = p.manualProteinTarget !== undefined && p.manualProteinTarget > 0;
    return {
      suggested: n.protein,
      exact: n.protein,
      factor: n.proteinFactor,
      calc: `${fmtNum(p.weightKg, 1)} kg × ${n.proteinFactor.toFixed(1).replace('.', ',')} g/kg = ${fmtNum(n.protein)} g pro Tag (Orientierungswert für das Alter)`,
      target: manual ? p.manualProteinTarget! : n.protein,
      manual,
      needsReview: false,
      hints: ['Kinder und Jugendliche: altersbezogener Orientierungswert, keine Erwachsenenformel.'],
    };
  }
  const factor = round1(p.proteinFactor > 0 ? p.proteinFactor : 0.8);
  const exact = round1(p.weightKg * factor);
  const suggested = Math.round(exact);
  const calc = `${fmtNum(p.weightKg, 1)} kg × ${factor.toFixed(1).replace(".", ",")} g/kg = ${fmtNum(exact, 1)} g pro Tag`;
  const manual = p.manualProteinTarget !== undefined && p.manualProteinTarget > 0;
  const hints: string[] = [];
  if (p.age < 19) hints.push('Für Jugendliche unter 19 Jahren gelten eigene DGE-Referenzwerte (0,8–0,9 g/kg).');
  if (p.age >= 65 && factor < 1) hints.push('Ab 65 Jahren nennt die DGE 1,0 g/kg als Referenzwert.');
  const special = p.condition !== 'none';
  if (special) hints.push(SPECIAL_CONDITION_NOTE);
  return {
    suggested,
    exact,
    factor,
    calc,
    target: manual ? p.manualProteinTarget! : suggested,
    manual,
    needsReview: special && !manual,
    hints,
  };
}

/** Beispielverteilung aus dem Briefing: 35 / 40 / 40 / 25 g bei 140 g */
export const DEFAULT_MEAL_SHARES: Record<Slot, number> = {
  breakfast: 35,
  lunch: 40,
  dinner: 40,
  snack: 25,
};

/** Richtwerte je Mahlzeit, abgeleitet aus dem Tagesziel (Gewichte werden normiert, Summe = Tagesziel). */
export function mealTargets(target: number, shares: Record<Slot, number> = DEFAULT_MEAL_SHARES): Record<Slot, number> {
  const sum = Object.values(shares).reduce((a, b) => a + b, 0) || 1;
  const raw = {
    breakfast: (target * shares.breakfast) / sum,
    lunch: (target * shares.lunch) / sum,
    dinner: (target * shares.dinner) / sum,
    snack: (target * shares.snack) / sum,
  };
  const out = {
    breakfast: Math.round(raw.breakfast),
    lunch: Math.round(raw.lunch),
    dinner: Math.round(raw.dinner),
    snack: Math.round(raw.snack),
  };
  // Rundungsdifferenz dem Mittagessen zuschlagen, damit die Summe stimmt
  out.lunch += Math.round(target) - (out.breakfast + out.lunch + out.dinner + out.snack);
  return out;
}

export type DeviationStatus = 'within' | 'below' | 'above';
export interface Deviation {
  value: number;
  target: number;
  diff: number;
  status: DeviationStatus;
  text: string;
}

/** Abweichung vom Ziel mit Toleranz (z. B. ±10 g Protein). */
export function deviation(value: number, target: number, tolerance: number, unit = 'g'): Deviation {
  const diff = value - target;
  const status: DeviationStatus = Math.abs(diff) <= tolerance + 1e-9 ? 'within' : diff < 0 ? 'below' : 'above';
  const sign = diff > 0 ? '+' : diff < 0 ? '−' : '±';
  const text =
    status === 'within'
      ? `im Ziel (${sign}${fmtNum(Math.abs(diff))} ${unit}, Toleranz ±${fmtNum(tolerance)} ${unit})`
      : status === 'below'
        ? `${fmtNum(Math.abs(diff))} ${unit} unter dem Ziel`
        : `${fmtNum(diff)} ${unit} über dem Ziel`;
  return { value, target, diff, status, text };
}

// ---------- Energie (optional) ----------

export const ENERGY_REFERENCE = {
  name: 'Mifflin-St Jeor-Gleichung (1990)',
  note:
    'Schätzung des Grundumsatzes: 10 × kg + 6,25 × cm − 5 × Alter + Konstante (−161 weiblich, +5 männlich). Gesamtbedarf = Grundumsatz × Aktivitätsfaktor. Nur ein Startwert – anhand von Gewichtstrend, Hunger und Trainingsleistung anpassen. Prepmeup plant kein automatisches Kaloriendefizit.',
};

export const ACTIVITY_PRESETS: { factor: number; label: string }[] = [
  { factor: 1.2, label: 'Kaum Bewegung' },
  { factor: 1.4, label: 'Leicht aktiv' },
  { factor: 1.6, label: 'Mäßig aktiv (3–4× Training)' },
  { factor: 1.8, label: 'Sehr aktiv (5–6× Training)' },
  { factor: 2.0, label: 'Extrem aktiv' },
];

export interface EnergyEstimate {
  bmr: number;
  tdee: number;
  activity: number;
  calc: string;
  /** tatsächlich verwendeter Wert (manuell oder Schätzung) */
  target: number;
  manual: boolean;
}

/** Optionale Energieschätzung nach Mifflin-St Jeor. Ohne Größe/Alter → undefined. */
export function energyEstimate(p: Profile): EnergyEstimate | undefined {
  // Kinder: keine Kalorienvorgabe für die Planung (nur Orientierung im Profil)
  if (!p.age || !p.weightKg || p.age < 18) return undefined;
  if (!p.heightCm) return undefined;
  const n = adultNeeds(p);
  const activity = p.activityLevel ? palOf(p.activityLevel) : p.activity > 0 ? p.activity : 1.4;
  const { bmr } = bmrMifflin(p.weightKg, p.heightCm ?? (p.sex === 'male' ? 178 : 166), p.age, p.sex);
  const tdee = bmr * activity;
  const calc = n.explain.find((e) => e.key === 'kcal')!.calc;
  const manual = p.manualKcal !== undefined && p.manualKcal > 0;
  return { bmr, tdee, activity, calc, target: n.kcal, manual };
}

/** Allgemeine Startwerte (DGE „5 am Tag“: 400 g Gemüse, 250 g Obst; ca. 30 g Ballaststoffe). */
export const DEFAULT_VEG_G = 400;
export const DEFAULT_FRUIT_G = 250;
export const DEFAULT_FIBER_G = 30;
export const DEFAULT_TOLERANCE_G = 10;
