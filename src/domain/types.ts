export type Slot = 'breakfast' | 'lunch' | 'dinner' | 'snack';
export const SLOTS: Slot[] = ['breakfast', 'lunch', 'dinner', 'snack'];
export const SLOT_LABEL: Record<Slot, string> = {
  breakfast: 'Frühstück',
  lunch: 'Mittagessen',
  dinner: 'Abendessen',
  snack: 'Snack',
};

export type Unit = 'g' | 'kg' | 'ml' | 'l' | 'Stück' | 'EL' | 'TL' | 'Prise' | 'Bund' | 'Zehe';
export const UNITS: Unit[] = ['g', 'kg', 'ml', 'l', 'Stück', 'EL', 'TL', 'Prise', 'Zehe', 'Bund'];

export interface Ingredient {
  id: string;
  name: string;
  /** undefined = Menge fehlt (z. B. aus Instagram ohne Angabe) */
  amount?: number;
  unit: Unit;
  /** Verknüpftes Lebensmittel aus der Nährwerttabelle */
  foodId?: string;
  /** Manuelle Korrektur, z. B. von einer Produktverpackung: Protein in g je 100 g */
  proteinPer100?: number;
  /** Manuelle Korrektur: kcal je 100 g */
  kcalPer100?: number;
  note?: string;
  /** Nutzer hat bestätigt: Produkt ist als „glutenfrei“ gekennzeichnet (z. B. Hafer, Brühe) */
  glutenFreeConfirmed?: boolean;
}

export interface Recipe {
  id: string;
  title: string;
  photoUri?: string;
  servings: number;
  ingredients: Ingredient[];
  steps: string[];
  minutes?: number;
  category: string;
  mealTypes: Slot[];
  tags: string[];
  favorite: boolean;
  /** Manuelle Nährwerte pro Portion – überschreiben die Berechnung */
  manualPerServing?: { protein?: number; kcal?: number };
  sourceUrl?: string;
  /** Lagerhinweis (Kühlschrank, Einfrieren, Haltbarkeit) */
  storage?: string;
  /** Rezeptidee aus reinem Link – Zutaten/Schritte noch nicht ergänzt */
  isIdea?: boolean;
  /** Welche Felder aus der Quelle übernommen wurden */
  importInfo?: { from: 'instagram'; taken: string[]; missing: string[] };
  createdAt: number;
  updatedAt: number;
}

export interface PlanEntry {
  id: string;
  day: number; // 0 = Montag … 6 = Sonntag
  slot: Slot;
  recipeId: string;
  /** Gegessene Portionen (z. B. 1, 1.5) */
  servings: number;
  pinned: boolean;
  batchId?: string;
}

export interface PrepBatch {
  id: string;
  recipeId: string;
  /** -1 = Sonntag der Vorwoche, 0 = Montag … 6 = Sonntag */
  cookDay: number;
  totalServings: number;
}

export interface Supplement {
  day: number;
  foodId: string;
  grams: number;
  protein: number;
}

export interface WeekPlan {
  weekStart: string; // YYYY-MM-DD (Montag)
  entries: PlanEntry[];
  batches: PrepBatch[];
  createdAt: number;
  auto: boolean;
}

export interface WeekState {
  accepted?: WeekPlan;
  draft?: WeekPlan;
}

export type Sex = 'female' | 'male';
/** Besondere Situationen: keine automatische Standardempfehlung */
export type Condition = 'none' | 'pregnant' | 'lactating' | 'kidney' | 'other';

/** Persönliche Verträglichkeit einer Zutat */
export type Tolerance = 'ok' | 'unclear' | 'no';
export type HistamineMode = 'off' | 'mark' | 'strict';

export interface DietRules {
  /** Glutenfrei als verbindlicher Filter: Unbekanntes/Ungeprüftes wird nicht freigegeben */
  strictGluten: boolean;
  /** Zöliakie: Hinweise zur Kreuzkontamination */
  celiac: boolean;
  /** off = ignorieren · mark = Unverträgliches ausschließen, Unklares kennzeichnen · strict = Unklares nicht automatisch einplanen */
  histamine: HistamineMode;
  noPork: boolean;
  /** Fisch nur bei bekannter Verträglichkeit (über Verträglichkeitsliste) */
  preferPlantDairy: boolean;
  lowSugar: boolean;
  /** Verträglichkeit je Zutat (foodId oder „name:…“) */
  tolerances: Record<string, Tolerance>;
  /** individuell gesperrte Zutaten */
  blocked: { key: string; name: string }[];
}

export interface Profile {
  name?: string;
  sex: Sex;
  age: number;
  weightKg: number;
  heightCm?: number;
  condition: Condition;
  /** gewählter Proteinfaktor in g je kg Körpergewicht */
  proteinFactor: number;
  /** Aktive manuelle Einstellung (g/Tag) – bleibt bei Profiländerungen erhalten */
  manualProteinTarget?: number;
  /** Toleranz für die Proteinprüfung in g pro Tag (±) */
  proteinTolerance: number;
  /** Aktivitätsfaktor (PAL) für die optionale Energieschätzung */
  activity: number;
  /** manuell angepasster Energiebedarf (kcal/Tag) */
  manualKcal?: number;
  vegGoalG: number;
  fruitGoalG: number;
  fiberGoalG: number;
  /** Personen, für die eingekauft und gekocht wird */
  people: number;
  /** Gewichtung des Tagesziels je Mahlzeit (wird normiert) */
  mealShares: Record<Slot, number>;
  /** Tag-Filter für den automatischen Plan (z. B. Vegan) */
  dietFilters: string[];
  rules: DietRules;
  onboarded: boolean;
}

export interface PantryItem {
  foodKey: string; // foodId oder normalisierter Name
  name: string;
  amount: number;
  unit: Unit;
  opened: boolean;
}

export interface PackSize {
  amount: number;
  unit: Unit;
}
