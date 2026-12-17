/**
 * Persönlicher Ernährungsbedarf.
 *
 * Erwachsene (ab 18 Jahren): Grundumsatz nach Mifflin-St Jeor × PAL, Proteinfaktor nach Ziel und
 * Aktivität (z. B. 1,6–2,2 g/kg bei Muskelaufbau), Fett 30 % der Energie, Kohlenhydrate als Rest.
 *
 * Kinder und Jugendliche (unter 18): KEINE Erwachsenenformeln. Es werden altersbezogene
 * Orientierungswerte (D-A-CH/DGE-Richtwerte für die Energiezufuhr bei mittlerer Aktivität,
 * Protein-Referenzwerte je kg) angezeigt – ohne Defizite, Abnehmziele oder exakte Kalorienvorgaben.
 * Die Werte für Kinder sind vor einer Veröffentlichung fachlich zu validieren.
 */
import { palOf, withCurrentAge } from './person';
import { ActivityLevel, BodyGoal, Goal, Profile, Sex } from './types';
import { bodyGoalsOf } from './goals';
import { fmtNum } from './units';

export interface Range {
  min: number;
  max: number;
}

export interface Needs {
  child: boolean;
  kcal: number;
  kcalRange: Range;
  /** Erhaltungsbedarf (ohne Zielanpassung) */
  kcalMaintenance: number;
  /** Vorgeschlagene Zielanpassung in kcal (nur Erwachsene, nur nach Bestätigung aktiv) */
  kcalAdjust: number;
  kcalAdjustActive: boolean;
  protein: number;
  proteinFactor: number;
  proteinFactorRange: Range;
  carbs: number;
  fat: number;
  fiber: number;
  veg: number;
  fruit: number;
  /** nachvollziehbare Rechenwege */
  explain: { key: string; label: string; value: string; calc: string }[];
  notes: string[];
}

const r5 = (n: number) => Math.round(n / 5) * 5;
const r10 = (n: number) => Math.round(n / 10) * 10;

/** Proteinfaktor-Bereich nach Ziel und Aktivität (Erwachsene). */
export function proteinFactorFor(goal: Goal | undefined, level: ActivityLevel | undefined, age: number, body: BodyGoal[] = []): { factor: number; range: Range; why: string } {
  const active = level === 'moderate' || level === 'very' || level === 'athlete';
  const senior = age >= 65;
  let range: Range;
  let factor: number;
  let why: string;
  switch (goal) {
    case 'muscle':
      range = { min: 1.6, max: 2.2 };
      factor = level === 'athlete' || level === 'very' ? 2.0 : 1.8;
      why = 'Muskelaufbau mit Krafttraining: 1,6–2,2 g/kg (Sporternährung)';
      break;
    case 'recomp':
      range = { min: 1.8, max: 2.2 };
      factor = 2.0;
      why = 'Muskelaufbau bei Gewichtserhalt: hoher Proteinanteil, 1,8–2,2 g/kg';
      break;
    case 'lose':
      range = { min: 1.2, max: 1.8 };
      factor = active || body.includes('muscle') ? 1.6 : 1.2;
      why = body.includes('muscle')
        ? 'Hauptziel Gewichtsreduktion mit Muskelerhalt: 1,6 g/kg (Bereich 1,2–1,8 g/kg)'
        : 'Gewichtsreduktion: mehr Protein schützt die Muskulatur, 1,2–1,8 g/kg';
      break;
    case 'performance':
      range = { min: 1.2, max: 1.8 };
      factor = level === 'athlete' ? 1.6 : level === 'very' ? 1.4 : 1.2;
      why = 'Sportliche Leistung: 1,2–1,8 g/kg je nach Trainingsumfang (Sporternährung)';
      break;
    case 'gain':
      range = { min: 1.2, max: 1.6 };
      factor = active ? 1.6 : 1.2;
      why = 'Gewichtszunahme: 1,2–1,6 g/kg';
      break;
    default:
      range = { min: 0.8, max: 1.4 };
      factor = level === 'athlete' ? 1.4 : level === 'very' ? 1.2 : level === 'moderate' ? 1.0 : 0.8;
      why = 'DGE-Referenzwert 0,8 g/kg; bei regelmäßigem Sport etwas mehr';
  }
  if (senior && factor < 1.0) {
    factor = 1.0;
    why += ' · ab 65 Jahren mindestens 1,0 g/kg (DGE)';
  }
  return { factor, range, why };
}

/** Mifflin-St Jeor; ohne Geschlechtsangabe wird der Mittelwert der Konstanten genutzt. */
export function bmrMifflin(weightKg: number, heightCm: number, age: number, sex: Sex): { bmr: number; constant: number } {
  const constant = sex === 'male' ? 5 : sex === 'female' ? -161 : -78;
  return { bmr: 10 * weightKg + 6.25 * heightCm - 5 * age + constant, constant };
}

// ---------- Kinder ----------

/**
 * Richtwerte Energiezufuhr (kcal/Tag) bei mittlerer körperlicher Aktivität nach Altersgruppe
 * (D-A-CH-Referenzwerte, gerundet). [männlich, weiblich]
 */
const CHILD_KCAL: { from: number; to: number; m: number; f: number; protein: number; veg: number; fruit: number; portion: number }[] = [
  { from: 1, to: 4, m: 1200, f: 1100, protein: 1.0, veg: 120, fruit: 120, portion: 0.35 },
  { from: 4, to: 7, m: 1400, f: 1300, protein: 0.9, veg: 200, fruit: 200, portion: 0.5 },
  { from: 7, to: 10, m: 1700, f: 1500, protein: 0.9, veg: 220, fruit: 220, portion: 0.65 },
  { from: 10, to: 13, m: 2000, f: 1800, protein: 0.9, veg: 250, fruit: 250, portion: 0.8 },
  { from: 13, to: 15, m: 2400, f: 2000, protein: 0.9, veg: 280, fruit: 280, portion: 0.9 },
  { from: 15, to: 18, m: 2800, f: 2200, protein: 0.9, veg: 300, fruit: 300, portion: 1.0 },
];

export const CHILD_NOTE =
  'Kinderwerte sind altersbezogene Orientierungswerte (D-A-CH/DGE) für eine abwechslungsreiche Ernährung – keine exakten Vorgaben. Prepmeup erzeugt für Kinder keine Abnehmziele, Kaloriendefizite oder restriktiven Pläne. Wachstum und Appetit schwanken; bei Fragen bitte die Kinderarztpraxis einbeziehen. Werte vor Veröffentlichung fachlich validieren.';

export function childBand(age: number) {
  if (age < 1) return undefined;
  return CHILD_KCAL.find((b) => age >= b.from && age < b.to) ?? CHILD_KCAL[CHILD_KCAL.length - 1];
}

/** Altersgerechter Portionsfaktor relativ zu einer Erwachsenenportion. */
export function childPortionFactor(age: number): number {
  return childBand(age)?.portion ?? 0.3;
}

export function childNeeds(p: Pick<Profile, 'age' | 'sex' | 'weightKg' | 'activityLevel'>): Needs {
  const band = childBand(p.age);
  const notes = [CHILD_NOTE];
  if (!band) {
    notes.unshift('Für Säuglinge unter 1 Jahr berechnet Prepmeup keinen Bedarf – bitte Hebamme oder Kinderarztpraxis fragen.');
    return { child: true, kcal: 0, kcalRange: { min: 0, max: 0 }, kcalMaintenance: 0, kcalAdjust: 0, kcalAdjustActive: false, protein: 0, proteinFactor: 0, proteinFactorRange: { min: 0, max: 0 }, carbs: 0, fat: 0, fiber: 0, veg: 0, fruit: 0, explain: [], notes };
  }
  const base = p.sex === 'male' ? band.m : p.sex === 'female' ? band.f : Math.round((band.m + band.f) / 2);
  // Aktivität verschiebt den Richtwert leicht (niedrig −10 %, hoch +10 %) – nie darunter für ein Defizit
  const lv = p.activityLevel;
  const actF = lv === 'sedentary' ? 0.9 : lv === 'very' || lv === 'athlete' ? 1.1 : 1.0;
  const kcal = r10(base * actF);
  const protein = Math.round(p.weightKg * band.protein);
  const fatShare = p.age < 4 ? 0.35 : 0.32;
  const fat = Math.round((kcal * fatShare) / 9);
  const carbs = Math.max(0, Math.round((kcal - protein * 4 - fat * 9) / 4));
  const fiber = Math.round(Math.max(10, (kcal / 1000) * 10));
  return {
    child: true,
    kcal,
    kcalRange: { min: r10(kcal * 0.9), max: r10(kcal * 1.1) },
    kcalMaintenance: kcal,
    kcalAdjust: 0,
    kcalAdjustActive: false,
    protein,
    proteinFactor: band.protein,
    proteinFactorRange: { min: band.protein, max: band.protein },
    carbs,
    fat,
    fiber,
    veg: band.veg,
    fruit: band.fruit,
    explain: [
      { key: 'kcal', label: 'Energie (Orientierung)', value: `ca. ${fmtNum(kcal)} kcal`, calc: `Richtwert ${band.from}–${band.to - 1} Jahre: ${fmtNum(base)} kcal bei mittlerer Aktivität${actF !== 1 ? ` × ${fmtNum(actF, 1)} (Aktivität)` : ''}` },
      { key: 'protein', label: 'Protein (Orientierung)', value: `ca. ${protein} g`, calc: `${fmtNum(p.weightKg, 1)} kg × ${fmtNum(band.protein, 1)} g/kg (Referenzwert für das Alter)` },
      { key: 'fat', label: 'Fett', value: `ca. ${fat} g`, calc: `${Math.round(fatShare * 100)} % der Energie` },
      { key: 'carbs', label: 'Kohlenhydrate', value: `ca. ${carbs} g`, calc: 'Rest der Energie' },
      { key: 'fiber', label: 'Ballaststoffe', value: `ca. ${fiber} g`, calc: '10 g je 1000 kcal' },
      { key: 'veg', label: 'Gemüse', value: `ca. ${band.veg} g`, calc: 'altersgerechte Portionen' },
      { key: 'fruit', label: 'Obst', value: `ca. ${band.fruit} g`, calc: 'altersgerechte Portionen' },
    ],
    notes,
  };
}

// ---------- Erwachsene ----------

export function adultNeeds(p: Profile): Needs {
  const level = p.activityLevel;
  const pal = level ? palOf(level) : p.activity || 1.5;
  const height = p.heightCm ?? (p.sex === 'male' ? 178 : 166);
  const { bmr, constant } = bmrMifflin(p.weightKg, height, p.age, p.sex);
  const maintenance = r10(bmr * pal);
  const goal = p.goal ?? 'maintain';
  let adjust = 0;
  if (goal === 'lose') adjust = -Math.min(500, r10(maintenance * 0.15));
  else if (goal === 'gain') adjust = Math.min(400, r10(maintenance * 0.1));
  else if (goal === 'muscle') adjust = Math.min(300, r10(maintenance * 0.1));
  const adjustActive = adjust !== 0 && !!p.acceptEnergyAdjust;
  const kcal = p.manualKcal && p.manualKcal > 0 ? p.manualKcal : maintenance + (adjustActive ? adjust : 0);
  const pf = proteinFactorFor(goal, level, p.age, bodyGoalsOf(p));
  const factor = p.proteinFactor > 0 ? p.proteinFactor : pf.factor;
  const protein = p.manualProteinTarget && p.manualProteinTarget > 0 ? p.manualProteinTarget : Math.round(p.weightKg * factor);
  // Leistungsziel: etwas weniger Fett zugunsten der Kohlenhydrate (25 % statt 30 % der Energie)
  const fatShare = goal === 'performance' ? 0.25 : 0.3;
  const fat = p.manualFatG && p.manualFatG > 0 ? p.manualFatG : Math.round((kcal * fatShare) / 9);
  const carbs = p.manualCarbsG && p.manualCarbsG > 0 ? p.manualCarbsG : Math.max(0, Math.round((kcal - protein * 4 - fat * 9) / 4));
  const prefs = p.prefs ?? [];
  const fiber = p.fiberGoalG || 30;
  const veg = p.vegGoalG || 400;
  const fruit = p.fruitGoalG || 250;
  const sexText = constant === 5 ? '+ 5' : constant === -161 ? '− 161' : '− 78 (Mittelwert, ohne Geschlechtsangabe)';
  const notes: string[] = [];
  if (!p.heightCm) notes.push('Körpergröße fehlt – Energie mit einem Durchschnittswert geschätzt.');
  if (adjust !== 0 && !adjustActive)
    notes.push(
      `Für dein Ziel wäre eine Anpassung von ${adjust > 0 ? '+' : '−'}${fmtNum(Math.abs(adjust))} kcal möglich. Prepmeup übernimmt sie nur, wenn du sie ausdrücklich bestätigst.`,
    );
  if (p.condition !== 'none') notes.push('Besondere Situation (z. B. Schwangerschaft, Nierenerkrankung): Werte bitte fachlich abklären und manuell eintragen.');
  if (prefs.includes('highFiber') && fiber < 35) notes.push('Ballaststoffreich gewählt: ein Ziel von 35–40 g ist möglich.');
  return {
    child: false,
    kcal,
    kcalRange: { min: r10(kcal * 0.95), max: r10(kcal * 1.05) },
    kcalMaintenance: maintenance,
    kcalAdjust: adjust,
    kcalAdjustActive: adjustActive,
    protein,
    proteinFactor: factor,
    proteinFactorRange: pf.range,
    carbs,
    fat,
    fiber,
    veg,
    fruit,
    explain: [
      {
        key: 'kcal',
        label: 'Energie',
        value: `${fmtNum(kcal)} kcal`,
        calc: p.manualKcal
          ? 'manuell festgelegt'
          : `Grundumsatz (Mifflin-St Jeor) 10 × ${fmtNum(p.weightKg, 1)} + 6,25 × ${fmtNum(height)} − 5 × ${p.age} ${sexText} = ${fmtNum(Math.round(bmr))} kcal × PAL ${fmtNum(pal, 2)} = ${fmtNum(maintenance)} kcal${adjustActive ? ` ${adjust > 0 ? '+' : '−'} ${fmtNum(Math.abs(adjust))} kcal (bestätigte Zielanpassung)` : ''}`,
      },
      {
        key: 'protein',
        label: 'Protein',
        value: `${protein} g`,
        calc: p.manualProteinTarget ? 'manuell festgelegt' : `${fmtNum(p.weightKg, 1)} kg × ${factor.toFixed(1).replace('.', ',')} g/kg · ${pf.why}`,
      },
      { key: 'fat', label: 'Fett', value: `${fat} g`, calc: p.manualFatG ? 'manuell festgelegt' : `${Math.round(fatShare * 100)} % der Energie ÷ 9 kcal/g` },
      { key: 'carbs', label: 'Kohlenhydrate', value: `${carbs} g`, calc: p.manualCarbsG ? 'manuell festgelegt' : 'Restenergie nach Protein und Fett ÷ 4 kcal/g' },
      { key: 'fiber', label: 'Ballaststoffe', value: `${fiber} g`, calc: 'DGE: mindestens 30 g/Tag' },
      { key: 'veg', label: 'Gemüse', value: `${veg} g`, calc: 'DGE mindestens 400 g; mehr bei Muskelaufbau oder ballaststoffreicher Kost' },
      { key: 'fruit', label: 'Obst', value: `${fruit} g`, calc: 'DGE: ca. 250 g' },
    ],
    notes,
  };
}

export function computeNeeds(profile: Profile): Needs {
  // Alter immer tagesaktuell aus dem Geburtsdatum
  const p = withCurrentAge(profile);
  return p.age < 18 ? childNeeds(p) : adultNeeds(p);
}

/** Startwerte aus Onboarding-Angaben (Faktor, Gemüse, PAL) – manuelle Werte bleiben erhalten. */
export function recommendedSettings(p: Profile): Partial<Profile> {
  if (p.age < 18) {
    const band = childBand(p.age);
    return { proteinFactor: band?.protein ?? 0.9, vegGoalG: band?.veg ?? 200, fruitGoalG: band?.fruit ?? 200, fiberGoalG: Math.round(((band ? (band.m + band.f) / 2 : 1200) / 1000) * 10), activity: palOf(p.activityLevel ?? 'moderate') };
  }
  const body = bodyGoalsOf(p);
  const pf = proteinFactorFor(p.goal, p.activityLevel, p.age, body);
  const prefs = p.prefs ?? [];
  const moreVeg = prefs.includes('highFiber') || p.goal === 'muscle' || p.goal === 'recomp' || p.goal === 'lose' || body.includes('healthy');
  return {
    proteinFactor: pf.factor,
    activity: palOf(p.activityLevel),
    vegGoalG: moreVeg ? 600 : 400,
    fruitGoalG: 250,
    fiberGoalG: prefs.includes('highFiber') ? 35 : 30,
    needsBasis: { weightKg: p.weightKg, activityLevel: p.activityLevel, goal: p.goal, age: p.age },
  };
}

/** Wurde seit der letzten Berechnung Gewicht, Aktivität, Ziel oder Altersgruppe geändert? */
export function needsRecalcReasons(p: Profile): string[] {
  const b = p.needsBasis;
  if (!b) return [];
  const out: string[] = [];
  if (Math.abs(b.weightKg - p.weightKg) >= 0.5) out.push(`Gewicht ${fmtNum(b.weightKg, 1)} → ${fmtNum(p.weightKg, 1)} kg`);
  if (b.activityLevel !== p.activityLevel) out.push('Aktivitätslevel geändert');
  if (b.goal !== p.goal) out.push('Ernährungsziel geändert');
  if ((b.age < 18) !== (p.age < 18)) out.push('Altersgruppe geändert');
  return out;
}
