/**
 * Ziele mit Mehrfachauswahl.
 *
 * Zwei Kategorien:
 *  - Persönliche Ernährungs- und Fitnessziele (wirken auf Bedarf und Rezeptauswahl)
 *  - Organisatorische Alltagsziele (wirken auf Planung, Einkauf und Hinweise)
 *
 * Alltagsziele stehen nie im Widerspruch zu Körperzielen. Widersprechen sich Körperziele
 * (z. B. Gewicht reduzieren und zunehmen), muss ein Hauptziel gewählt werden – erst dann
 * wird der Bedarf berechnet. Aus der Auswahl wird ein eindeutiges Rechenziel (`goal`) abgeleitet,
 * das Bedarfsberechnung, Neuberechnungsangebot und Synchronisierung unverändert nutzen.
 */
import { BodyGoal, Goal, LifeGoal, Profile } from './types';

export const BODY_GOALS: { id: BodyGoal; label: string; text: string; icon: string }[] = [
  { id: 'muscle', label: 'Muskelaufbau', text: 'Mehr Protein (1,6–2,2 g/kg), Krafttraining unterstützen', icon: 'barbell-outline' },
  { id: 'maintain', label: 'Gewichtserhalt', text: 'Energie im Gleichgewicht, Gewicht stabil halten', icon: 'scale-outline' },
  { id: 'lose', label: 'Gewichtsreduktion', text: 'Moderates Defizit – nur nach deiner Bestätigung', icon: 'trending-down-outline' },
  { id: 'gain', label: 'Gewichtszunahme', text: 'Leichter Energieüberschuss, nährstoffreich', icon: 'trending-up-outline' },
  { id: 'healthy', label: 'Gesund & ausgewogen essen', text: 'Mehr Gemüse, Ballaststoffe und Abwechslung', icon: 'leaf-outline' },
  { id: 'performance', label: 'Sportliche Leistung verbessern', text: 'Kohlenhydrate rund ums Training, gute Regeneration', icon: 'flash-outline' },
];

export const LIFE_GOALS: { id: LifeGoal; label: string; text: string; icon: string }[] = [
  { id: 'family', label: 'Familienorganisation', text: 'Gemeinsam planen, Portionen für alle', icon: 'people-outline' },
  { id: 'mealprep', label: 'Meal Prep', text: 'Vorkochen und Portionen für mehrere Tage', icon: 'cube-outline' },
  { id: 'saveTime', label: 'Zeit sparen', text: 'Schnelle Rezepte bevorzugen', icon: 'timer-outline' },
  { id: 'lessWaste', label: 'Weniger Lebensmittel verschwenden', text: 'Vorrat und angebrochene Packungen zuerst', icon: 'leaf-outline' },
  { id: 'shopping', label: 'Einkauf effizient organisieren', text: 'Zutaten mehrfach nutzen, kürzere Einkaufsliste', icon: 'cart-outline' },
  { id: 'schoolFood', label: 'Schul- & Kita-Verpflegung planen', text: 'Brotdosen und Kinderessen mitdenken', icon: 'school-outline' },
  { id: 'sportNutrition', label: 'Ernährung & Sport koordinieren', text: 'Mahlzeiten passend zu Trainingszeiten', icon: 'bicycle-outline' },
];

export const BODY_GOAL_LABEL = Object.fromEntries(BODY_GOALS.map((g) => [g.id, g.label])) as Record<BodyGoal, string>;
export const LIFE_GOAL_LABEL = Object.fromEntries(LIFE_GOALS.map((g) => [g.id, g.label])) as Record<LifeGoal, string>;

/** Paare von Körperzielen, die sich in der Energiebilanz widersprechen */
const CONFLICTS: [BodyGoal, BodyGoal][] = [
  ['lose', 'gain'],
  ['lose', 'maintain'],
  ['gain', 'maintain'],
  ['lose', 'muscle'],
];

/** Körperziele, die gemeinsam gewählt wurden und sich widersprechen (leer = kein Widerspruch). */
export function goalConflict(body: BodyGoal[]): BodyGoal[] {
  const out = new Set<BodyGoal>();
  for (const [a, b] of CONFLICTS) if (body.includes(a) && body.includes(b)) (out.add(a), out.add(b));
  return BODY_GOALS.map((g) => g.id).filter((g) => out.has(g));
}

/** Braucht die Auswahl noch ein Hauptziel? */
export const needsPrimary = (body: BodyGoal[], primary?: BodyGoal) => {
  const c = goalConflict(body);
  return c.length > 0 && !(primary && c.includes(primary));
};

/**
 * Eindeutiges Rechenziel aus der Mehrfachauswahl:
 *  - Muskelaufbau + Gewichtserhalt → Muskelaufbau bei Gewichtserhalt (kein Überschuss)
 *  - bei Widerspruch entscheidet das Hauptziel
 *  - sonst Priorität: Muskelaufbau > Reduktion > Zunahme > Leistung > Erhalt > gesund
 */
export function effectiveGoal(body: BodyGoal[], primary?: BodyGoal): Goal {
  const conflict = goalConflict(body);
  if (conflict.length && primary && conflict.includes(primary)) {
    if (primary === 'muscle') return body.includes('maintain') || body.includes('lose') ? 'recomp' : 'muscle';
    return primary;
  }
  if (body.includes('muscle')) return body.includes('maintain') ? 'recomp' : 'muscle';
  for (const g of ['lose', 'gain', 'performance', 'maintain', 'healthy'] as const) if (body.includes(g)) return g;
  return 'maintain';
}

/** Körperziele eines Profils – ältere Profile mit nur einem Ziel werden übersetzt. */
export function bodyGoalsOf(p: Pick<Profile, 'bodyGoals' | 'goal'>): BodyGoal[] {
  if (p.bodyGoals) return p.bodyGoals;
  switch (p.goal) {
    case undefined:
      return [];
    case 'recomp':
      return ['muscle', 'maintain'];
    case 'family':
      return ['healthy'];
    default:
      return [p.goal];
  }
}

export function lifeGoalsOf(p: Pick<Profile, 'lifeGoals' | 'goal'>): LifeGoal[] {
  if (p.lifeGoals) return p.lifeGoals;
  return p.goal === 'family' ? ['family'] : [];
}

/** Profiländerung für eine neue Zielauswahl (inkl. abgeleitetem Rechenziel). */
export function withGoals(body: BodyGoal[], life: LifeGoal[], primary?: BodyGoal): Pick<Profile, 'bodyGoals' | 'lifeGoals' | 'primaryGoal' | 'goal'> {
  const conflict = goalConflict(body);
  const keepPrimary = primary && conflict.includes(primary) ? primary : undefined;
  return { bodyGoals: body, lifeGoals: life, primaryGoal: keepPrimary, goal: effectiveGoal(body, keepPrimary) };
}

/** Lesbare Zusammenfassung, z. B. „Muskelaufbau (Hauptziel), Gewichtserhalt · Meal Prep“. */
export function goalSummary(p: Pick<Profile, 'bodyGoals' | 'lifeGoals' | 'primaryGoal' | 'goal'>): string {
  const body = bodyGoalsOf(p).map((g) => BODY_GOAL_LABEL[g] + (p.primaryGoal === g ? ' (Hauptziel)' : ''));
  const life = lifeGoalsOf(p).map((g) => LIFE_GOAL_LABEL[g]);
  return [body.join(', '), life.join(', ')].filter(Boolean).join(' · ');
}

/**
 * Gewichtungen für die automatische Rezept- und Wochenplanung.
 * Werte sind kleine Bonus-/Maluspunkte; verbindliche Regeln (Allergien usw.) bleiben unberührt.
 */
export interface PlanningWeights {
  /** schnelle Rezepte bevorzugen (Zeit sparen) */
  quick: number;
  /** Meal-Prep-taugliche Rezepte/Chargen bevorzugen */
  prep: number;
  /** Vorrat und angebrochene Packungen stärker nutzen */
  waste: number;
  /** gemeinsame Zutaten über die Woche (kürzere Einkaufsliste) */
  shopping: number;
  /** Gemüse/Ballaststoffe und Abwechslung stärker gewichten */
  balance: number;
  /** kohlenhydratreiche Mahlzeiten rund ums Training */
  carbs: number;
  /** proteinreiche Rezepte bevorzugen */
  protein: number;
}

export function planningWeights(p: Pick<Profile, 'bodyGoals' | 'lifeGoals' | 'goal'>): PlanningWeights {
  const body = bodyGoalsOf(p);
  const life = lifeGoalsOf(p);
  return {
    quick: life.includes('saveTime') ? 1 : 0,
    prep: life.includes('mealprep') ? 1 : 0,
    waste: life.includes('lessWaste') ? 1 : 0,
    shopping: life.includes('shopping') ? 1 : 0,
    balance: body.includes('healthy') ? 1 : 0,
    carbs: body.includes('performance') || life.includes('sportNutrition') ? 1 : 0,
    protein: body.includes('muscle') ? 1 : 0,
  };
}
