/**
 * Persönliche Angaben, Ziele, Präferenzen und Unverträglichkeiten.
 * Unterschieden wird streng zwischen
 *  - Allergien (strikter Ausschluss, Kreuzkontakt beachten),
 *  - medizinisch notwendigen Ausschlussdiäten (z. B. Zöliakie),
 *  - Unverträglichkeiten (individuell, mengenabhängig) und
 *  - freiwilligen Ernährungspräferenzen (Vorlieben).
 */
import { Allergen } from './foods';
import { defaultRules } from './rules';
import { ActivityLevel, DietPref, DietRules, Goal, IntoleranceKey, Profile } from './types';

export type RestrictionClass = 'allergy' | 'medical' | 'intolerance' | 'preference';

export const RESTRICTION_CLASS_LABEL: Record<RestrictionClass, string> = {
  allergy: 'Allergie',
  medical: 'Medizinisch notwendig',
  intolerance: 'Unverträglichkeit',
  preference: 'Präferenz',
};

export const GOALS: { id: Goal; label: string; text: string; icon: string }[] = [
  { id: 'maintain', label: 'Gewicht halten', text: 'Ausgewogen essen und das Gewicht stabil halten', icon: 'scale-outline' },
  { id: 'muscle', label: 'Muskeln aufbauen', text: 'Mehr Protein und leichter Energieüberschuss', icon: 'barbell-outline' },
  { id: 'recomp', label: 'Muskeln aufbauen bei Gewichtserhalt', text: 'Viel Protein, Energie im Gleichgewicht', icon: 'fitness-outline' },
  { id: 'lose', label: 'Gewicht reduzieren', text: 'Moderates Defizit nur nach deiner Bestätigung', icon: 'trending-down-outline' },
  { id: 'gain', label: 'Gewicht zunehmen', text: 'Leichter Energieüberschuss, nährstoffreich', icon: 'trending-up-outline' },
  { id: 'healthy', label: 'Gesünder und ausgewogener ernähren', text: 'Mehr Gemüse, Ballaststoffe und Abwechslung', icon: 'leaf-outline' },
  { id: 'family', label: 'Ernährung für die Familie organisieren', text: 'Gemeinsam planen, einkaufen und kochen', icon: 'people-outline' },
  { id: 'performance', label: 'Sportliche Leistung verbessern', text: 'Kohlenhydrate rund ums Training, gute Regeneration', icon: 'flash-outline' },
];
export const GOAL_LABEL = Object.fromEntries(GOALS.map((g) => [g.id, g.label])) as Record<Goal, string>;

/** PAL-Werte (Physical Activity Level) – Orientierung nach DGE/FAO. */
export const ACTIVITY_LEVELS: { id: ActivityLevel; label: string; text: string; pal: number }[] = [
  { id: 'sedentary', label: 'Überwiegend sitzend', text: 'Büro, kaum Bewegung in der Freizeit', pal: 1.4 },
  { id: 'light', label: 'Leicht aktiv', text: 'Spaziergänge, 1–2× Sport pro Woche', pal: 1.5 },
  { id: 'moderate', label: 'Moderat aktiv', text: '3–4× Training pro Woche oder stehender Beruf', pal: 1.6 },
  { id: 'very', label: 'Sehr aktiv', text: '5–6× Training oder körperlich arbeitend', pal: 1.8 },
  { id: 'athlete', label: 'Intensives sportliches Training', text: 'Täglich intensiv, Leistungssport', pal: 2.0 },
];
export const palOf = (l?: ActivityLevel) => ACTIVITY_LEVELS.find((a) => a.id === l)?.pal ?? 1.5;
export const levelFromPal = (pal: number): ActivityLevel =>
  ACTIVITY_LEVELS.reduce((best, a) => (Math.abs(a.pal - pal) < Math.abs(best.pal - pal) ? a : best)).id;

export const DIET_PREFS: { id: DietPref; label: string }[] = [
  { id: 'mixed', label: 'Ausgewogene Mischkost' },
  { id: 'vegetarian', label: 'Vegetarisch' },
  { id: 'vegan', label: 'Vegan' },
  { id: 'pescetarian', label: 'Pescetarisch' },
  { id: 'lowMeat', label: 'Wenig Fleisch' },
  { id: 'highProtein', label: 'Proteinreich' },
  { id: 'lowSugar', label: 'Zuckerarm' },
  { id: 'highFiber', label: 'Ballaststoffreich' },
  { id: 'plantDairy', label: 'Milchprodukte möglichst pflanzlich' },
  { id: 'ironRich', label: 'Eisenreich' },
  { id: 'easyDigest', label: 'Leicht verdaulich' },
];
export const PREF_LABEL = Object.fromEntries(DIET_PREFS.map((g) => [g.id, g.label])) as Record<DietPref, string>;

export interface IntoleranceInfo {
  id: IntoleranceKey;
  label: string;
  cls: RestrictionClass;
  text: string;
  allergens?: Allergen[];
}

export const INTOLERANCES: IntoleranceInfo[] = [
  { id: 'none', label: 'Keine Unverträglichkeiten', cls: 'preference', text: '' },
  { id: 'histamine', label: 'Histaminintoleranz / histaminarm', cls: 'intolerance', text: 'Aktiviert den Histaminfilter inklusive Frische-, Lagerungs- und Meal-Prep-Regeln. Einzelne Lebensmittel kannst du als verträglich markieren.' },
  { id: 'glutenfree', label: 'Glutenfrei', cls: 'intolerance', text: 'Glutenhaltiges Getreide wird ausgeschlossen; Hafer nur glutenfrei gekennzeichnet.' },
  { id: 'celiac', label: 'Zöliakie', cls: 'medical', text: 'Streng glutenfrei inklusive Kreuzkontamination – medizinisch notwendige Ausschlussdiät.', allergens: ['gluten'] },
  { id: 'lactose', label: 'Laktoseintoleranz', cls: 'intolerance', text: 'Laktosereiche Milchprodukte werden durch laktosefreie oder pflanzliche Alternativen ersetzt. Hartkäse ist oft verträglich.' },
  { id: 'fructose', label: 'Fruktosemalabsorption', cls: 'intolerance', text: 'Fruktosereiche Früchte, Honig und Sirupe werden gemieden oder ersetzt.' },
  { id: 'milkAllergy', label: 'Milcheiweißallergie', cls: 'allergy', text: 'Alle Milchprodukte (auch laktosefreie) werden strikt ausgeschlossen.', allergens: ['milk'] },
  { id: 'nutAllergy', label: 'Nussallergie', cls: 'allergy', text: 'Schalenfrüchte strikt ausschließen, auf Kreuzkontakt achten.', allergens: ['nuts'] },
  { id: 'peanutAllergy', label: 'Erdnussallergie', cls: 'allergy', text: 'Erdnüsse strikt ausschließen, auf Kreuzkontakt achten.', allergens: ['peanuts'] },
  { id: 'soyAllergy', label: 'Sojaallergie', cls: 'allergy', text: 'Soja und Sojaprodukte strikt ausschließen.', allergens: ['soy'] },
  { id: 'eggAllergy', label: 'Eiallergie', cls: 'allergy', text: 'Eier und eihaltige Produkte strikt ausschließen.', allergens: ['eggs'] },
  { id: 'fishAllergy', label: 'Fischallergie', cls: 'allergy', text: 'Fisch strikt ausschließen.', allergens: ['fish'] },
  { id: 'sesameAllergy', label: 'Sesamallergie', cls: 'allergy', text: 'Sesam strikt ausschließen.', allergens: ['sesame'] },
  { id: 'other', label: 'Weitere Unverträglichkeiten', cls: 'intolerance', text: 'Einzelne Lebensmittel im nächsten Schritt ausschließen.' },
];
export const INTOLERANCE_BY_ID = Object.fromEntries(INTOLERANCES.map((i) => [i.id, i])) as Record<IntoleranceKey, IntoleranceInfo>;

/** Schnellauswahl für individuelle Ausschlüsse (Schritt 6). */
export const QUICK_EXCLUDES: { key: string; name: string; label: string }[] = [
  { key: 'schwein', name: 'Schweinefleisch', label: 'Kein Schweinefleisch' },
  { key: 'tomate', name: 'Tomaten', label: 'Keine Tomaten' },
  { key: 'zwiebel', name: 'Zwiebeln', label: 'Keine Zwiebeln' },
  { key: 'knoblauch', name: 'Knoblauch', label: 'Kein Knoblauch' },
  { key: 'milch', name: 'Kuhmilch', label: 'Keine Kuhmilch' },
  { key: 'sonnenblumenoel', name: 'Sonnenblumenöl', label: 'Kein Sonnenblumenöl' },
];

/** Leitet die verbindlichen Regeln aus Präferenzen und Unverträglichkeiten ab. Bestehende Einzelangaben bleiben erhalten. */
export function rulesFromProfile(p: Pick<Profile, 'prefs' | 'intolerances' | 'rules'>): DietRules {
  const base: DietRules = { ...defaultRules(), ...(p.rules ?? {}) };
  const ints = new Set(p.intolerances ?? []);
  const prefs = new Set(p.prefs ?? []);
  const allergies = new Set<Allergen>();
  for (const i of ints) for (const a of INTOLERANCE_BY_ID[i]?.allergens ?? []) if (a !== 'gluten') allergies.add(a);
  const diet: DietRules['diet'] = prefs.has('vegan') ? 'vegan' : prefs.has('vegetarian') ? 'vegetarian' : prefs.has('pescetarian') ? 'pescetarian' : 'omni';
  const blocked = [...base.blocked];
  return {
    ...base,
    strictGluten: base.strictGluten || ints.has('glutenfree') || ints.has('celiac'),
    celiac: base.celiac || ints.has('celiac'),
    histamine: ints.has('histamine') ? (base.histamine === 'off' ? 'strict' : base.histamine) : base.histamine,
    lactose: ints.has('lactose') || !!base.lactose,
    fructose: ints.has('fructose') || !!base.fructose,
    allergies: [...new Set([...(base.allergies ?? []), ...allergies])],
    diet: diet !== 'omni' ? diet : base.diet ?? 'omni',
    preferPlantDairy: base.preferPlantDairy || prefs.has('plantDairy'),
    lowSugar: base.lowSugar || prefs.has('lowSugar'),
    blocked,
  };
}

/** Kurztext der aktiven Einschränkungen, gruppiert nach Art. */
export function restrictionSummary(p: Pick<Profile, 'prefs' | 'intolerances' | 'rules'>): { cls: RestrictionClass; label: string }[] {
  const out: { cls: RestrictionClass; label: string }[] = [];
  for (const i of p.intolerances ?? []) if (i !== 'none') out.push({ cls: INTOLERANCE_BY_ID[i].cls, label: INTOLERANCE_BY_ID[i].label });
  const r = rulesFromProfile(p);
  if (r.noPork) out.push({ cls: 'preference', label: 'Kein Schweinefleisch' });
  for (const b of r.blocked) out.push({ cls: 'preference', label: `Ohne ${b.name}` });
  for (const pr of p.prefs ?? []) if (pr !== 'mixed') out.push({ cls: 'preference', label: PREF_LABEL[pr] });
  return out;
}

/** „TT.MM.JJJJ“ → ISO-Datum; nur echte Kalenderdaten, nicht in der Zukunft. */
export function parseGermanDate(s: string, today = new Date()): string | undefined {
  const m = s.trim().match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
  if (!m) return undefined;
  const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (mo < 1 || mo > 12 || d < 1 || y < 1900) return undefined;
  // echtes Kalenderdatum (kein 31.02.) und nicht in der Zukunft
  const dt = new Date(y, mo - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d || dt.getTime() > today.getTime()) return undefined;
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function ageFrom(birthDate: string | undefined, fallback: number, today = new Date()): number {
  if (!birthDate) return fallback;
  const [y, m, d] = birthDate.split('-').map(Number);
  if (!y) return fallback;
  let age = today.getFullYear() - y;
  if (today.getMonth() + 1 < m || (today.getMonth() + 1 === m && today.getDate() < d)) age--;
  return Math.max(0, age);
}

/** Aktuelles Alter: aus dem Geburtsdatum, sonst das gespeicherte Alter. */
export const currentAge = (p: Pick<Profile, 'age' | 'birthDate'>, today = new Date()) => ageFrom(p.birthDate, p.age, today);

/** Profil mit tagesaktuellem Alter (Geburtstage werden automatisch berücksichtigt). */
export function withCurrentAge<T extends Pick<Profile, 'age' | 'birthDate'>>(p: T, today = new Date()): T {
  const age = currentAge(p, today);
  return age === p.age ? p : { ...p, age };
}

export const isChild = (p: Pick<Profile, 'age'>) => p.age < 18;
