/**
 * Prepmeup Sport – sportbezogene Ernährungsplanung.
 *
 * Doppelzählung vermeiden: Ist der Sport bereits im Aktivitätslevel (PAL) enthalten
 * (`profile.sportIncluded`, Standard), wird kein zusätzlicher Energieverbrauch addiert.
 * Hinweise zu Pre-/Post-Workout, Proteinverteilung, Kohlenhydraten, Flüssigkeit und Regeneration
 * sind allgemeine Orientierung – keine Trainings- oder Therapieempfehlung.
 */
import { Diner } from './adaptation';
import { addDays, parseYmd, ymd } from './dates';
import { Recurrence } from './events';
import { recipeNutrition } from './nutrition';
import { isBatch } from './quantity';
import { checkForRules } from './suitability';
import { Profile, Recipe, Slot } from './types';
import { fmtNum } from './units';

export type Intensity = 'low' | 'moderate' | 'high';
export type SportGoal = 'strength' | 'endurance' | 'health' | 'fun' | 'competition';

export const SPORTS: { id: string; label: string; icon: string; met: Record<Intensity, number>; kind: 'strength' | 'endurance' | 'mixed' }[] = [
  { id: 'kraft', label: 'Krafttraining', icon: 'barbell-outline', met: { low: 3.5, moderate: 5, high: 6 }, kind: 'strength' },
  { id: 'joggen', label: 'Joggen', icon: 'walk-outline', met: { low: 7, moderate: 9, high: 11 }, kind: 'endurance' },
  { id: 'zumba', label: 'Zumba', icon: 'musical-notes-outline', met: { low: 4.5, moderate: 6.5, high: 8 }, kind: 'endurance' },
  { id: 'tanzen', label: 'Tanzen', icon: 'body-outline', met: { low: 4, moderate: 5.5, high: 7.5 }, kind: 'endurance' },
  { id: 'tennis', label: 'Tennis', icon: 'tennisball-outline', met: { low: 5, moderate: 7, high: 8 }, kind: 'mixed' },
  { id: 'schwimmen', label: 'Schwimmen', icon: 'water-outline', met: { low: 6, moderate: 8, high: 10 }, kind: 'endurance' },
  { id: 'radfahren', label: 'Radfahren', icon: 'bicycle-outline', met: { low: 4, moderate: 7, high: 10 }, kind: 'endurance' },
  { id: 'wandern', label: 'Wandern', icon: 'trail-sign-outline', met: { low: 4.5, moderate: 6, high: 7.5 }, kind: 'endurance' },
  { id: 'team', label: 'Mannschaftssport', icon: 'football-outline', met: { low: 5, moderate: 7, high: 9 }, kind: 'mixed' },
  { id: 'wettkampf', label: 'Wettkampf', icon: 'trophy-outline', met: { low: 7, moderate: 9, high: 11 }, kind: 'mixed' },
  { id: 'yoga', label: 'Yoga / Pilates', icon: 'leaf-outline', met: { low: 2.5, moderate: 3, high: 4 }, kind: 'strength' },
];
export const SPORT_BY_ID = Object.fromEntries(SPORTS.map((s) => [s.id, s]));
export const INTENSITY_LABEL: Record<Intensity, string> = { low: 'locker', moderate: 'mittel', high: 'intensiv' };
export const SPORT_GOAL_LABEL: Record<SportGoal, string> = {
  strength: 'Kraft & Muskelaufbau',
  endurance: 'Ausdauer',
  health: 'Gesundheit',
  fun: 'Spaß & Bewegung',
  competition: 'Wettkampfvorbereitung',
};

export interface SportSession {
  id: string;
  personId: string;
  sport: string;
  date: string;
  time?: string;
  minutes: number;
  intensity: Intensity;
  goal: SportGoal;
  recurrence: Recurrence;
  until?: string;
  skip?: string[];
  updatedAt: number;
}

export function sessionsInWeek(sessions: SportSession[], weekStart: string): (SportSession & { day: number; on: string })[] {
  const out: (SportSession & { day: number; on: string })[] = [];
  for (const s of sessions) {
    const start = parseYmd(s.date);
    for (let d = 0; d < 7; d++) {
      const date = addDays(weekStart, d);
      const ds = ymd(date);
      if (date < start || (s.until && ds > s.until) || s.skip?.includes(ds)) continue;
      const diff = Math.round((date.getTime() - start.getTime()) / 86400000);
      const hit =
        s.recurrence === 'none'
          ? diff === 0
          : s.recurrence === 'weekly'
            ? diff % 7 === 0
            : s.recurrence === 'biweekly'
              ? diff % 14 === 0
              : s.recurrence === 'monthly'
                ? date.getDate() === start.getDate()
                : date.getDate() === start.getDate() && date.getMonth() === start.getMonth();
      if (hit) out.push({ ...s, day: d, on: ds });
    }
  }
  return out.sort((a, b) => a.day - b.day || (a.time ?? '').localeCompare(b.time ?? ''));
}

/** Zusätzlicher Energieverbrauch (Netto über Ruheumsatz) – 0, wenn Sport im PAL enthalten ist. */
export function extraKcal(s: Pick<SportSession, 'sport' | 'minutes' | 'intensity'>, profile: Pick<Profile, 'weightKg' | 'sportIncluded' | 'age'>): number {
  if (profile.sportIncluded !== false || profile.age < 18) return 0;
  const met = SPORT_BY_ID[s.sport]?.met[s.intensity] ?? 5;
  return Math.round(((met - 1) * profile.weightKg * s.minutes) / 60 / 10) * 10;
}

export interface SportAdvice {
  day: number;
  training: boolean;
  sessions: (SportSession & { day: number; on: string })[];
  extraKcal: number;
  extraCarbsG: number;
  hydrationMl: number;
  pre?: { slot: Slot; text: string; recipeId?: string };
  post?: { slot: Slot; text: string; recipeId?: string };
  proteinPerMeal: number;
  notes: string[];
}

const slotForTime = (time?: string): Slot => {
  const h = time ? Number(time.slice(0, 2)) : 18;
  if (h < 10) return 'breakfast';
  if (h < 15) return 'lunch';
  if (h < 17) return 'snack';
  return 'dinner';
};
const before: Record<Slot, Slot> = { breakfast: 'snack', lunch: 'breakfast', snack: 'lunch', dinner: 'snack' };
const after: Record<Slot, Slot> = { breakfast: 'breakfast', lunch: 'lunch', snack: 'dinner', dinner: 'dinner' };

/** Hinweise und passende Mahlzeiten aus der Rezeptsammlung für einen Tag. */
export function sportAdvice(day: number, weekSessions: (SportSession & { day: number; on: string })[], profile: Profile, diner: Diner, recipes: Recipe[]): SportAdvice {
  const sessions = weekSessions.filter((s) => s.day === day && s.personId === diner.id);
  const training = sessions.length > 0;
  const kcal = sessions.reduce((sum, s) => sum + extraKcal(s, profile), 0);
  const minutes = sessions.reduce((sum, s) => sum + s.minutes, 0);
  const endurance = sessions.some((s) => SPORT_BY_ID[s.sport]?.kind !== 'strength' && s.intensity !== 'low');
  const extraCarbsG = profile.sportIncluded === false ? Math.round(kcal * 0.6 / 4) : endurance && minutes >= 60 ? Math.round(profile.weightKg * 0.5) : 0;
  const hydrationMl = Math.round((profile.weightKg * 35 + (minutes / 60) * 600) / 50) * 50;
  const proteinPerMeal = Math.round(profile.weightKg * 0.3);
  const notes: string[] = [];
  const ok = recipes.filter((r) => !isBatch(r) && diner.rules && checkForRules(r, diner.rules).status === 'suitable');
  let pre: SportAdvice['pre'];
  let post: SportAdvice['post'];
  if (training) {
    const s = sessions[0];
    const sl = slotForTime(s.time);
    const preCand = ok
      .filter((r) => r.mealTypes.includes(before[sl]) || r.mealTypes.includes('snack'))
      .map((r) => ({ r, n: recipeNutrition(r).perServing }))
      .filter((x) => x.n.carbs >= 20 && x.n.fat <= 15 && x.n.fiber <= 8)
      .sort((a, b) => b.n.carbs - a.n.carbs)[0];
    pre = {
      slot: before[sl],
      recipeId: preCand?.r.id,
      text: `Vor dem Training (1–3 Std.): leicht verdauliche Kohlenhydrate, etwas Protein, wenig Fett und Ballaststoffe${preCand ? ` – z. B. ${preCand.r.title}` : ''}.`,
    };
    const postCand = ok
      .filter((r) => r.mealTypes.includes(after[sl]))
      .map((r) => ({ r, n: recipeNutrition(r).perServing }))
      .filter((x) => x.n.protein >= 20)
      .sort((a, b) => b.n.protein + b.n.carbs * 0.2 - (a.n.protein + a.n.carbs * 0.2))[0];
    post = {
      slot: after[sl],
      recipeId: postCand?.r.id,
      text: `Nach dem Training (innerhalb ca. 2 Std.): 20–40 g Protein plus Kohlenhydrate für die Regeneration${postCand ? ` – z. B. ${postCand.r.title}` : ''}.`,
    };
    if (profile.sportIncluded === false && kcal > 0) notes.push(`Zusätzlicher Verbrauch ca. ${fmtNum(kcal)} kcal (nicht im Aktivitätslevel enthalten).`);
    else notes.push('Dein Training ist im Aktivitätslevel bereits berücksichtigt – kein zusätzlicher Energieaufschlag (keine Doppelzählung).');
    if (extraCarbsG) notes.push(`Ausdauer ≥ 60 Min.: ca. ${extraCarbsG} g Kohlenhydrate zusätzlich über den Tag verteilt.`);
  } else {
    notes.push('Ruhetag: Proteinverteilung beibehalten, Kohlenhydrate nach Hunger – Regeneration zählt mit.');
  }
  notes.push(`Proteinverteilung: ca. ${proteinPerMeal} g je Mahlzeit über 3–4 Mahlzeiten.`);
  notes.push(`Trinken: ca. ${fmtNum(hydrationMl / 1000, 1)} l über den Tag${training ? ', plus Schlucke während des Trainings' : ''}.`);
  return { day, training, sessions, extraKcal: kcal, extraCarbsG, hydrationMl, pre, post, proteinPerMeal, notes };
}
