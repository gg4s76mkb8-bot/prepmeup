export type Slot = 'breakfast' | 'lunch' | 'dinner' | 'snack';
export const SLOTS: Slot[] = ['breakfast', 'lunch', 'dinner', 'snack'];
export const SLOT_LABEL: Record<Slot, string> = {
  breakfast: 'Frühstück',
  lunch: 'Mittagessen',
  dinner: 'Abendessen',
  snack: 'Snack',
};

export type Unit =
  | 'g'
  | 'kg'
  | 'ml'
  | 'l'
  | 'Stück'
  | 'EL'
  | 'TL'
  | 'Prise'
  | 'Messerspitze'
  | 'Tropfen'
  | 'Schuss'
  | 'Päckchen'
  | 'Packung'
  | 'Becher'
  | 'Dose'
  | 'Glas'
  | 'Handvoll'
  | 'Bund'
  | 'Zweig'
  | 'Blatt'
  | 'Scheibe'
  | 'Zehe'
  /** ohne feste Menge – bewusst „nach Gefühl“ (keine Zahl, kein Hinweis „Menge fehlt“) */
  | 'nach Gefühl'
  /** frühere Bezeichnung von „nach Gefühl“ – wird beim Laden umgestellt, aber weiter verstanden (Sync mit älteren Geräten) */
  | 'nach Geschmack';
/** Reihenfolge im Auswahlmenü: Gewicht/Volumen, Löffel, kleine Mengen, Gebinde, Küchenmaße */
export const UNITS: Unit[] = [
  'g',
  'kg',
  'ml',
  'l',
  'Stück',
  'EL',
  'TL',
  'Prise',
  'Messerspitze',
  'Tropfen',
  'Schuss',
  'Päckchen',
  'Packung',
  'Becher',
  'Dose',
  'Glas',
  'Handvoll',
  'Bund',
  'Zweig',
  'Blatt',
  'Scheibe',
  'Zehe',
  'nach Gefühl',
];

/** Optionale Umrechnung für nicht standardisierte Einheiten: „1 Päckchen = 15 g“. */
export interface UnitSize {
  amount: number;
  unit: 'g' | 'ml';
}

export interface Ingredient {
  id: string;
  name: string;
  /** undefined = Menge fehlt (z. B. aus Instagram ohne Angabe) */
  amount?: number;
  unit: Unit;
  /** Gewicht/Volumen je Einheit (z. B. 1 Päckchen = 15 g) – macht Nährwerte und Einkauf genauer */
  unitSize?: UnitSize;
  /** Verknüpftes Lebensmittel aus der Nährwerttabelle */
  foodId?: string;
  /** Manuelle Korrektur, z. B. von einer Produktverpackung: Protein in g je 100 g */
  proteinPer100?: number;
  /** Manuelle Korrektur: kcal je 100 g */
  kcalPer100?: number;
  note?: string;
  /**
   * Mengenspanne („2–3 EL“): untere Grenze als Anteil von amount (amount = obere Grenze, z. B. 3 EL, rangeMin = 2/3).
   * Als Anteil gespeichert, damit Portionsänderungen und Verdoppeln die Spanne automatisch mitskalieren.
   */
  rangeMin?: number;
  /** Nutzer hat bestätigt: Produkt ist als „glutenfrei“ gekennzeichnet (z. B. Hafer, Brühe) */
  glutenFreeConfirmed?: boolean;
  /** Zutatengruppe („Für den Knetteig“, „Für die Quarkfüllung“) – leer = ohne Gruppe */
  group?: string;
}

/** Nährwerte, wie sie in der Rezeptvorlage stehen */
export interface SourceNutrValues {
  kcal?: number;
  protein?: number;
  carbs?: number;
  fat?: number;
  fiber?: number;
}

/** Zeitangaben in Minuten, wie in der Vorlage angegeben – nichts wird geschätzt */
export interface RecipeTimes {
  prep?: number;
  cook?: number;
  bake?: number;
  /** einzelne Backphasen, wenn mehrere genannt sind (z. B. 60 + 10 Min. für das Baiser) */
  bakeParts?: number[];
  rest?: number;
  /** Abkühlen: Minuten oder „erforderlich, Dauer nicht angegeben“ (true) */
  cool?: number | true;
  total?: number;
  /** Angaben sind ungefähr („ca.“) */
  approx?: boolean;
}

export interface Recipe {
  id: string;
  title: string;
  photoUri?: string;
  /** Zeitpunkt, zu dem das Foto bewusst entfernt wurde (nur dann wird ein Foto geräteübergreifend gelöscht) */
  photoRemovedAt?: number;
  servings: number;
  ingredients: Ingredient[];
  steps: string[];
  /**
   * Kochmodus: Zutaten je Zubereitungsschritt (Zutaten-IDs, gleiche Reihenfolge wie steps).
   * Nur gesetzt, wenn die automatische Zuordnung von Hand korrigiert wurde.
   */
  stepIngredients?: string[][];
  minutes?: number;
  /** Backzeit und Temperatur, wie in der Quelle angegeben („25 Min.“, „180 °C, Umluft 160 °C“) */
  bakeTime?: string;
  temperature?: string;
  category: string;
  mealTypes: Slot[];
  tags: string[];
  favorite: boolean;
  /** Manuelle Nährwerte pro Portion – überschreiben die Berechnung */
  manualPerServing?: { protein?: number; kcal?: number };
  sourceUrl?: string;
  /** Lagerhinweis (Kühlschrank, Einfrieren, Haltbarkeit) */
  storage?: string;
  /** Stückzahl bei Kuchen/Torten laut Vorlage (z. B. 12 oder 16) – Standard 12 */
  pieces?: number;
  /** Backform laut Vorlage („Springform“, „26 cm“) */
  bakeware?: { form: string; size?: string };
  /** Zeiten laut Vorlage (Zubereitung, Backen, Ruhen, Abkühlen) */
  times?: RecipeTimes;
  /** Backtemperaturen mit Heizart („180 °C Ober-/Unterhitze“, „160 °C Heißluft“) */
  temps?: { c: number; mode?: string }[];
  /**
   * Nährwerte laut Rezeptvorlage: gesamt und/oder pro Portion bzw. Stück. Sie gelten nur für die Zutaten zum
   * Zeitpunkt des Imports (basis); wo die Berechnung aus den Zutaten vollständig ist, hat sie Vorrang.
   */
  sourceNutrition?: { total?: SourceNutrValues; perServing?: SourceNutrValues; basis: string };
  /** kurze Beschreibung aus der Quelle (z. B. Einleitung eines eingefügten Rezepttexts) */
  description?: string;
  /** Rezeptidee aus reinem Link – Zutaten/Schritte noch nicht ergänzt */
  isIdea?: boolean;
  /** Welche Felder aus der Quelle übernommen wurden */
  importInfo?: { from: 'instagram' | 'generator' | 'web' | 'pinterest' | 'text' | 'bring'; taken: string[]; missing: string[]; site?: string };
  /** Rezeptarten (Mehrfachauswahl) – bestimmen die Mahlzeiten im Wochenplan */
  kinds?: import('./classify').RecipeKind[];
  /** Nutzerkorrektur der automatisch erkannten Ernährungskategorien */
  catOverrides?: Partial<Record<import('./classify').CatId, boolean>>;
  /** Weitere Bilder aus der Quelle (alternative Bildauswahl) */
  photoCandidates?: string[];
  /** Persönliche Variante dieses Basisrezepts (Zutatenalternativen) */
  variantOf?: string;
  /** Eignung für Anlässe: transportfähig, ohne Kühlung haltbar, für Fingerfood/Buffet … */
  occasion?: { transport?: boolean; noCooling?: boolean; finger?: boolean; freezable?: boolean; costEUR?: number };
  /** Persönliche Rezeptvarianten – mit dem Basisrezept verknüpft statt als Duplikat */
  variants?: RecipeVariant[];
  /**
   * Gewählte Zutatenalternativen: Zutaten und Schritte des Rezepts enthalten bereits den Austausch
   * (Einkauf, Wochenplan, Nährwerte nutzen sie direkt); das Original bleibt hier erhalten.
   * picks: Zutat-ID des Originals → gewähltes Lebensmittel.
   */
  swap?: { base: { ingredients: Ingredient[]; steps: string[] }; picks: Record<string, string> };
  /** Genussmomente: Anlässe und Rezeptarten (Mehrfachauswahl, eigene als „c:Name“) – leer = nur normale Übersicht */
  moments?: import('./moments').Moments;
  /** sonstige Rezeptinformationen aus dem Import (Tipps, Hinweise) – weder Zutat noch Schritt */
  notes?: string[];
  /** „Anrichten & Präsentieren“: Hinweise und Fotos zur Präsentation */
  presentation?: { text?: string; photos?: string[] };
  /** ausdrücklich gewähltes Mengenmodell (sonst aus der Rezeptart): Portionen oder Rezeptmenge */
  amountModel?: 'servings' | 'batch';
  /** Gehört zur gemeinsamen Familiensammlung */
  familyId?: string;
  ownerId?: string;
  createdAt: number;
  updatedAt: number;
}

/** Gespeicherte Anpassung je Person (Austausch, Ergänzung, Portion je Komponente). */
export interface VariantChange {
  kind: 'swap' | 'add' | 'portion' | 'side' | 'separate' | 'method' | 'omit' | 'reduce';
  /** betroffene Zutat (id im Basisrezept) */
  ingredientId?: string;
  /** neue/zusätzliche Zutat */
  foodId?: string;
  name?: string;
  amount?: number;
  unit?: Unit;
  /** Faktor für eine Komponente (portion) bzw. eine Zutat (reduce) */
  factor?: number;
  reason: string;
  status: 'suggested' | 'accepted' | 'rejected';
}

export interface RecipeVariant {
  id: string;
  /** Person (uid, Mitglieds-id oder 'me') */
  personId: string;
  label: string;
  changes: VariantChange[];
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
  /** Wer isst mit (Personen-ids). Leer/undefined = nur ich */
  people?: string[];
  /** individuelle Portion je Person (Faktor zur Rezeptportion) */
  portions?: Record<string, number>;
  /** Wer kocht */
  cook?: string;
  /** tatsächlich verzehrt (je Person) */
  eaten?: Record<string, boolean>;
  /** verknüpfte Variante je Person */
  variantFor?: Record<string, string>;
  /** Vorschlag eines Familienmitglieds (noch nicht bestätigt) */
  suggestedBy?: string;
  /** Rezeptmenge (Salat, Dip, Platte): eigene Verzehrmenge in g – nur sie zählt für die persönlichen Ziele */
  eatGrams?: number;
  /** bestätigte Einkaufsauswahl (Zutaten bleiben vollständig im Rezept und in den Nährwerten) */
  shop?: ShopChoice;
}

/**
 * Einkaufsauswahl eines eingeplanten Rezepts – Schlüssel wie foodKeyOf.
 * add: ausdrücklich einkaufen; skip: ausdrücklich nicht (diesmal zu Hause). Nicht genannte Zutaten (z. B. nach
 * einer Rezeptänderung) folgen der Voreinstellung: reguläre Zutaten ja, Küchenbasics nein.
 * Gespeichert werden nur Schlüssel, keine Mengen – Portionsänderungen passen die Einkaufsmengen automatisch an;
 * spätere Änderungen an „Meine Küchenbasics“ verändern bestätigte Auswahlen nicht.
 */
export interface ShopChoice {
  skip?: string[];
  add?: string[];
}

export interface PrepBatch {
  id: string;
  recipeId: string;
  /** -1 = Sonntag der Vorwoche, 0 = Montag … 6 = Sonntag */
  cookDay: number;
  totalServings: number;
  shop?: ShopChoice;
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
  /** Für wen geplant wurde (Personen-ids); leer = nur ich */
  people?: string[];
  /** Abwesenheiten: Person → Liste von 'tag:slot' */
  absent?: Record<string, string[]>;
  /** Wer kauft ein */
  shopper?: string;
  /** Einkaufstag (0 = Mo) */
  shopDay?: number;
}

export interface WeekState {
  accepted?: WeekPlan;
  draft?: WeekPlan;
}

export type Sex = 'female' | 'male' | 'unspecified';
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
  /** Allergene, die strikt ausgeschlossen werden (inkl. Kreuzkontakt-Hinweis) */
  allergies?: import('./foods').Allergen[];
  lactose?: boolean;
  fructose?: boolean;
  diet?: 'omni' | 'vegetarian' | 'vegan' | 'pescetarian';
}

/** Rechenziel für den Bedarf (abgeleitet aus den gewählten Körperzielen) */
export type Goal = 'maintain' | 'muscle' | 'recomp' | 'lose' | 'gain' | 'healthy' | 'family' | 'performance';
/** Persönliche Ernährungs- und Fitnessziele (Mehrfachauswahl) */
export type BodyGoal = 'muscle' | 'maintain' | 'lose' | 'gain' | 'healthy' | 'performance';
/** Organisatorische Alltagsziele (Mehrfachauswahl) – stehen nie im Widerspruch zu Körperzielen */
export type LifeGoal = 'family' | 'mealprep' | 'saveTime' | 'lessWaste' | 'shopping' | 'schoolFood' | 'sportNutrition';
export type ActivityLevel = 'sedentary' | 'light' | 'moderate' | 'very' | 'athlete';
export type DietPref =
  | 'mixed'
  | 'vegetarian'
  | 'vegan'
  | 'pescetarian'
  | 'lowMeat'
  | 'highProtein'
  | 'lowSugar'
  | 'highFiber'
  | 'plantDairy'
  | 'ironRich'
  | 'easyDigest';
export type IntoleranceKey =
  | 'none'
  | 'histamine'
  | 'glutenfree'
  | 'celiac'
  | 'lactose'
  | 'fructose'
  | 'milkAllergy'
  | 'nutAllergy'
  | 'peanutAllergy'
  | 'soyAllergy'
  | 'eggAllergy'
  | 'fishAllergy'
  | 'sesameAllergy'
  | 'other';
export type ThemeMode = 'candy' | 'harbor';

export interface Profile {
  name?: string;
  birthDate?: string;
  targetWeightKg?: number;
  /** Rechenziel für Bedarf und Planung – wird aus bodyGoals/primaryGoal abgeleitet */
  goal?: Goal;
  /** persönliche Ernährungs- und Fitnessziele (mehrere möglich) */
  bodyGoals?: BodyGoal[];
  /** organisatorische Alltagsziele (mehrere möglich) */
  lifeGoals?: LifeGoal[];
  /** Hauptziel, wenn sich Körperziele widersprechen (z. B. abnehmen + zunehmen) */
  primaryGoal?: BodyGoal;
  activityLevel?: ActivityLevel;
  /** Sportarten (frei) */
  sports?: string[];
  /** Sport ist im Aktivitätslevel bereits enthalten (verhindert Doppelzählung) */
  sportIncluded?: boolean;
  prefs?: DietPref[];
  /** „Wenig Fleisch“: gewünschte Anzahl fleischhaltiger Mahlzeiten pro Woche (Standard 3) */
  meatMealsPerWeek?: number;
  intolerances?: IntoleranceKey[];
  otherIntolerance?: string;
  /** Lebensmittel, die gern gegessen werden (Schlüssel wie foodKeyOf) */
  likes?: string[];
  /** nicht gemocht (weiche Vorliebe – kein Ausschluss) */
  dislikes?: string[];
  manualCarbsG?: number;
  manualFatG?: number;
  /** Ziel-Kaloriendefizit/-überschuss nur nach ausdrücklicher Bestätigung */
  acceptEnergyAdjust?: boolean;
  /** Stand der letzten Bedarfsberechnung – Änderungen bieten eine Neuberechnung an */
  needsBasis?: { weightKg: number; activityLevel?: ActivityLevel; goal?: Goal; age: number };
  theme?: ThemeMode;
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
  /**
   * Meine Küchenbasics: Lebensmittel, die normalerweise zu Hause sind (true) – oder bewusst nicht (false,
   * überschreibt die Voreinstellung, z. B. Senf). Schlüssel wie foodKeyOf bzw. 'gewuerz' für alle Gewürze.
   */
  kitchenBasics?: Record<string, boolean>;
  /** Meine Einkaufstage (0 = Mo … 6 = So) – bestimmen, wann Zutaten auf der Liste eingeplant werden */
  shopDays?: number[];
}

/** Eigener Artikel auf der Einkaufsliste (unabhängig von Rezepten und Wochenplan). */
export interface ShopItem {
  id: string;
  name: string;
  amount?: number;
  unit?: Unit;
  /** Kategorie (automatisch vorgeschlagen, änderbar) */
  aisle?: string;
  /** gewünschter Einkaufstag (0 = Mo … 6 = So) */
  day?: number;
  /** Woche, in der der Artikel hinzugefügt wurde – nicht erledigte Artikel bleiben in Folgewochen stehen */
  week: string;
  done?: boolean;
  doneWeek?: string;
  /** direkt aus einem Rezept hinzugefügt (ohne Wochenplan): Zutaten nach der Einkaufsauswahl */
  recipe?: { recipeId: string; title: string; servings: number; shop?: ShopChoice };
  createdAt: number;
  updatedAt: number;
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
