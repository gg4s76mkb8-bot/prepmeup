/**
 * Nährwert- und Eigenschaftstabelle von Prepmeup.
 *
 * Werte: gerundete Durchschnittswerte je 100 g essbarem Anteil (roh, sofern nicht anders
 * angegeben), angelehnt an den Bundeslebensmittelschlüssel (BLS, Max Rubner-Institut) und
 * die USDA FoodData Central. Gluten-, Histamin- und Allergenstatus sind Planungs-Voreinstellungen
 * – keine Garantie für ein konkretes Produkt. Unbekanntes wird nie als sicher behandelt.
 */
import { claimKeyPart, claimedVariant, extraClaims, foodHas, nameClaims, stripClaims } from './claims';
export const NUTRITION_SOURCE =
  'Gerundete Richtwerte je 100 g essbarem Anteil (roh, sofern nicht anders angegeben), angelehnt an den Bundeslebensmittelschlüssel (BLS, Max Rubner-Institut) und USDA FoodData Central. Produktangaben können abweichen.';
export const FOOD_DATA_VERSION = 'Prepmeup-Lebensmitteltabelle 2.0 (Dezember 2026)';

export type FoodKind = 'veg' | 'fruit' | 'legume' | 'protein' | 'grain' | 'dairy' | 'fat' | 'spice' | 'other';

export const AISLES = [
  'Obst & Gemüse',
  'Kühlregal & Milchprodukte',
  'Fleisch & Fisch',
  'Tofu & Alternativen',
  'Brot, Getreide & Nudeln',
  'Konserven & Hülsenfrüchte',
  'Nüsse, Samen & Backen',
  'Öle, Saucen & Gewürze',
  'Tiefkühl',
  'Getränke & Pflanzendrinks',
  'Vorratsprodukte',
  'Haushalt',
  'Drogerie & Hygiene',
  'Tierbedarf',
  'Sonstiges',
] as const;
export type Aisle = (typeof AISLES)[number];

/** free = von Natur aus glutenfrei · contains = glutenhaltig · check = Kennzeichnung/Zutaten prüfen */
export type GlutenStatus = 'free' | 'contains' | 'check';
/** Voreinstellung für histaminarme Planung – individuell überschreibbar */
export type HistamineDefault = 'ok' | 'check' | 'avoid';

/** Allergene nach Anhang II der EU-Verordnung 1169/2011 (Auswahl) */
export type Allergen =
  | 'gluten'
  | 'crustaceans'
  | 'eggs'
  | 'fish'
  | 'peanuts'
  | 'soy'
  | 'milk'
  | 'nuts'
  | 'celery'
  | 'mustard'
  | 'sesame'
  | 'sulphites';
export const ALLERGEN_LABEL: Record<Allergen, string> = {
  gluten: 'Glutenhaltiges Getreide',
  crustaceans: 'Krebstiere',
  eggs: 'Eier',
  fish: 'Fisch',
  peanuts: 'Erdnüsse',
  soy: 'Soja',
  milk: 'Milch/Laktose',
  nuts: 'Schalenfrüchte (Nüsse)',
  celery: 'Sellerie',
  mustard: 'Senf',
  sesame: 'Sesam',
  sulphites: 'Sulfite',
};

/** Nennenswerte Quelle für … (keine Mengenangabe, keine Versorgungsgarantie) */
export type Micro = 'iron' | 'calcium' | 'magnesium' | 'zinc' | 'folate' | 'b12' | 'vitD' | 'omega3' | 'vitC' | 'iodine';

export interface Food {
  id: string;
  name: string;
  aliases: string[];
  aisle: Aisle;
  kind: FoodKind;
  protein: number; // g / 100 g
  kcal: number; // kcal / 100 g
  fat: number; // g / 100 g
  carbs: number; // g / 100 g
  fiber: number; // g / 100 g
  /** Gewicht eines Stücks (essbarer Anteil) in g – erlaubt Stück ↔ g */
  pieceG?: number;
  /** g pro ml – Flüssigkeiten werden nur mit Dichte in Gramm umgerechnet */
  density?: number;
  /** übliche Packungsgröße als Vorschlag */
  pack?: { amount: number; unit: 'g' | 'ml' | 'Stück' };
  /** Sammelbegriff (z. B. Gewürze, Öle): in der Einkaufsliste bleibt der Name getrennt */
  generic?: boolean;
  gluten: GlutenStatus;
  histamine: HistamineDefault;
  /** kurzer Hinweis zur Histamin-Einstufung */
  histamineNote?: string;
  pork?: boolean;
  allergens?: Allergen[];
  micro?: Micro[];
  /** Milchprodukt tierischen Ursprungs bzw. pflanzliche Alternative */
  dairy?: 'animal' | 'plant';
  addedSugar?: boolean;
  fish?: boolean;
  /** Saisonmonate (1–12) für regionale Ware */
  season?: number[];
  /** Farbe für die Gericht-Vorschau */
  color: string;
  /** Fleisch (für vegetarisch/vegan/pescetarisch) */
  meat?: boolean;
  /** Laktosegehalt: high = relevant, low = meist gut verträglich (z. B. Hartkäse) */
  lactose?: 'high' | 'low';
  /** Fruktose: high = bei Fruktosemalabsorption meist ungünstig */
  fructose?: 'high';
  /** tierischen Ursprungs (für vegan) */
  animal?: boolean;
  /** zusammengesetztes Produkt (z. B. Schokolade): Zusammensetzung je nach Marke – Merkmale nur nach Prüfung */
  composite?: boolean;
  /** muss gekühlt transportiert werden (Brotdose, Picknick) */
  perishable?: boolean;
  /** Hinweis zur Lebensmittelsicherheit bei Kleinkindern */
  childNote?: string;
  /** Mindestalter in Jahren (z. B. Honig ab 1 Jahr) */
  minAge?: number;
  /** grober Preis je kg/l in Euro – nur für Budgetschätzungen */
  price?: number;
  /**
   * Übliche Größe je Küchen- bzw. Gebindeeinheit in Gramm (z. B. Päckchen Backpulver 15 g).
   * Nur für Lebensmittel mit gängiger Größe – nie pauschal für alle Päckchen oder Packungen.
   */
  unitG?: Partial<Record<import('./types').Unit, number>>;
  /** roh oder gegart – auf diesen Zustand beziehen sich die Werte */
  state?: 'roh' | 'gegart' | 'verzehrfertig';
  /** persönlich angelegte Zutat (eigene Alternative) */
  own?: boolean;
  /** Nährwerte, die nicht bekannt sind (eigene Zutaten) – werden nie als 0 gezählt */
  unknownMacros?: ('protein' | 'kcal' | 'fat' | 'carbs' | 'fiber')[];
  /** Eigenschaften, die nicht eindeutig bestimmbar sind (eigene Zutaten ohne Grundlage) */
  unclear?: ('lactose' | 'vegan' | 'allergens')[];
  /** wirksame Variante: Kennzeichnungen aus dem Zutatennamen („laktosefrei“, „glutenfrei“, „vegan“), siehe claims.ts */
  claimed?: ('lactoseFree' | 'glutenFree' | 'vegan')[];
}

type Macro = [protein: number, kcal: number, fat: number, carbs: number, fiber: number];

const f = (id: string, name: string, aisle: Aisle, kind: FoodKind, m: Macro, color: string, extra: Partial<Food> = {}): Food => ({
  id,
  name,
  aliases: [],
  aisle,
  kind,
  protein: m[0],
  kcal: m[1],
  fat: m[2],
  carbs: m[3],
  fiber: m[4],
  color,
  gluten: 'free',
  histamine: 'ok',
  state: 'roh',
  ...extra,
});

const OG: Aisle = 'Obst & Gemüse';
const KR: Aisle = 'Kühlregal & Milchprodukte';
const FF: Aisle = 'Fleisch & Fisch';
const TA: Aisle = 'Tofu & Alternativen';
const BG: Aisle = 'Brot, Getreide & Nudeln';
const KH: Aisle = 'Konserven & Hülsenfrüchte';
const NS: Aisle = 'Nüsse, Samen & Backen';
const OS: Aisle = 'Öle, Saucen & Gewürze';
const TK: Aisle = 'Tiefkühl';
const GP: Aisle = 'Getränke & Pflanzendrinks';

const SUMMER = [6, 7, 8, 9];
const FERMENTED = 'fermentiert – nur bei bestätigter Verträglichkeit';
const CANDIDATE = 'individuell zu prüfender Kandidat';

export const FOODS: Food[] = [
  // Gemüse
  f('zucchini', 'Zucchini', OG, 'veg', [1.6, 19, 0.4, 2.2, 1.1], '#7BA05B', { pieceG: 250, aliases: ['zucchinis'], season: SUMMER }),
  f('brokkoli', 'Brokkoli', OG, 'veg', [3.5, 34, 0.4, 2.7, 3.0], '#3F7D3A', { pieceG: 400, aliases: ['broccoli', 'brokkoliröschen'], micro: ['vitC', 'folate', 'calcium'], season: [6, 7, 8, 9, 10] }),
  f('blumenkohl', 'Blumenkohl', OG, 'veg', [2.0, 25, 0.3, 2.3, 2.9], '#EFE6CF', { pieceG: 600, aliases: ['karfiol'], micro: ['vitC'], season: [6, 7, 8, 9, 10, 11] }),
  f('kuerbis', 'Hokkaido-Kürbis', OG, 'veg', [1.5, 40, 0.2, 8, 2.5], '#E8892B', { pieceG: 1000, aliases: ['kürbis', 'hokkaido', 'butternut', 'butternutkürbis'], season: [8, 9, 10, 11, 12, 1] }),
  f('pastinake', 'Pastinaken', OG, 'veg', [1.3, 57, 0.4, 12, 4.2], '#EADBB4', { pieceG: 150, aliases: ['pastinake'], season: [10, 11, 12, 1, 2, 3] }),
  f('fenchel', 'Fenchel', OG, 'veg', [1.2, 24, 0.3, 3, 3.3], '#CFE3B0', { pieceG: 250, aliases: ['fenchelknolle'], micro: ['vitC'] }),
  f('gruenebohnen', 'Grüne Bohnen', OG, 'veg', [2.0, 32, 0.2, 5, 2.0], '#4F8F3A', { aliases: ['buschbohnen', 'prinzessbohnen', 'grüne bohnen'], season: SUMMER }),
  f('spinat', 'Spinat', OG, 'veg', [2.7, 23, 0.4, 0.6, 2.2], '#2F6B2F', { aliases: ['babyspinat', 'blattspinat', 'spinach'], pack: { amount: 250, unit: 'g' }, histamine: 'check', histamineNote: CANDIDATE, micro: ['iron', 'folate', 'magnesium', 'calcium'] }),
  f('paprika', 'Paprika', OG, 'veg', [1.0, 30, 0.3, 5, 2.0], '#D9412B', { pieceG: 150, aliases: ['paprikaschote', 'rote paprika', 'gelbe paprika', 'bell pepper'], micro: ['vitC'], season: SUMMER }),
  f('tomate', 'Tomaten', OG, 'veg', [1.0, 18, 0.2, 2.6, 1.2], '#E2463A', { pieceG: 100, aliases: ['tomate', 'kirschtomaten', 'cherrytomaten', 'tomatoes', 'cocktailtomaten'], histamine: 'check', histamineNote: CANDIDATE, season: SUMMER }),
  f('aubergine', 'Aubergine', OG, 'veg', [1.2, 20, 0.2, 2.5, 2.8], '#5B3A6B', { pieceG: 300, aliases: ['auberginen', 'melanzani'], histamine: 'check', histamineNote: CANDIDATE }),
  f('gurke', 'Gurke', OG, 'veg', [0.6, 13, 0.1, 1.8, 0.5], '#8DBF6A', { pieceG: 400, aliases: ['salatgurke', 'cucumber'], season: SUMMER }),
  f('karotte', 'Karotten', OG, 'veg', [0.9, 36, 0.2, 7, 2.9], '#EF8A2D', { pieceG: 80, aliases: ['karotte', 'möhre', 'möhren', 'carrot', 'carrots'] }),
  f('zwiebel', 'Zwiebel', OG, 'veg', [1.2, 40, 0.1, 7.9, 1.8], '#E9D8B4', { pieceG: 80, aliases: ['zwiebeln', 'rote zwiebel', 'onion', 'frühlingszwiebel', 'frühlingszwiebeln'] }),
  f('knoblauch', 'Knoblauch', OG, 'spice', [6.4, 140, 0.5, 28, 2.0], '#F2EAD3', { pieceG: 4, aliases: ['knoblauchzehe', 'knoblauchzehen', 'garlic'] }),
  f('champignons', 'Champignons', OG, 'veg', [3.1, 22, 0.3, 0.6, 2.0], '#C9A57A', { aliases: ['pilze', 'champignon', 'mushrooms'], pack: { amount: 250, unit: 'g' }, histamine: 'check', histamineNote: 'Pilze werden schnell histaminreich – nur sehr frisch' }),
  f('salat', 'Blattsalat', OG, 'veg', [1.3, 15, 0.2, 1.5, 1.5], '#9CCB6B', { generic: true, aliases: ['rucola', 'feldsalat', 'salat', 'kopfsalat', 'römersalat'] }),
  f('suesskartoffel', 'Süßkartoffel', OG, 'veg', [1.6, 86, 0.1, 20, 3.0], '#E58A3C', { pieceG: 300, aliases: ['süßkartoffeln', 'sweet potato'] }),
  f('kartoffel', 'Kartoffeln', OG, 'other', [2.0, 75, 0.1, 15.6, 2.0], '#E7C77A', { pieceG: 100, aliases: ['kartoffel', 'drillinge'] }),
  f('sauerkraut', 'Sauerkraut', KH, 'veg', [1.5, 20, 0.3, 0.8, 2.1], '#D8D3A0', { histamine: 'avoid', histamineNote: 'fermentiert' }),
  // Obst
  f('avocado', 'Avocado', OG, 'fruit', [2.0, 160, 15, 1.8, 6.7], '#6F9A3A', { pieceG: 150, aliases: ['avocados'], histamine: 'check', histamineNote: CANDIDATE }),
  f('banane', 'Banane', OG, 'fruit', [1.1, 93, 0.2, 21, 2.0], '#F3D36B', { pieceG: 120, aliases: ['bananen', 'banana'], histamine: 'check', histamineNote: 'häufig schlecht vertragen – individuell prüfen' }),
  f('apfel', 'Apfel', OG, 'fruit', [0.3, 54, 0.2, 12, 2.4], '#C9433A', { pieceG: 150, aliases: ['äpfel', 'apple'], season: [8, 9, 10, 11, 12, 1, 2, 3] }),
  f('birne', 'Birne', OG, 'fruit', [0.4, 52, 0.3, 12, 3.0], '#C8C65A', { pieceG: 170, aliases: ['birnen', 'pear'], season: [8, 9, 10, 11, 12] }),
  f('heidelbeeren', 'Heidelbeeren', TK, 'fruit', [0.7, 42, 0.6, 7.4, 4.9], '#4B4F8C', { aliases: ['blaubeeren', 'heidelbeeren tk', 'blueberries'], pack: { amount: 300, unit: 'g' }, micro: ['vitC'] }),
  f('erdbeeren', 'Erdbeeren', OG, 'fruit', [0.8, 32, 0.4, 5.5, 2.0], '#E5404F', { aliases: ['erdbeere', 'strawberries'], histamine: 'check', histamineNote: CANDIDATE, micro: ['vitC'], season: [5, 6, 7] }),
  f('beeren', 'Beerenmix (TK)', TK, 'fruit', [1.0, 45, 0.4, 8, 4.5], '#9A2F5B', { aliases: ['beeren', 'himbeeren', 'beerenmix', 'berries', 'waldbeeren'], pack: { amount: 300, unit: 'g' }, histamine: 'check', histamineNote: 'enthält oft Erdbeeren – Zusammensetzung prüfen', micro: ['vitC'] }),
  f('zitrone', 'Zitrone', OG, 'other', [0.4, 35, 0.3, 3.2, 1.0], '#F4D84A', { density: 1.03, generic: true, pieceG: 60, aliases: ['zitronensaft', 'limette', 'lemon', 'limettensaft'], histamine: 'check', histamineNote: CANDIDATE + ' (Zitrusfrucht)', micro: ['vitC'] }),
  f('orange', 'Orangen', OG, 'fruit', [1.0, 47, 0.2, 9, 2.2], '#F39A2E', { pieceG: 160, aliases: ['orange', 'mandarine', 'mandarinen', 'grapefruit', 'clementine'], histamine: 'check', histamineNote: CANDIDATE + ' (Zitrusfrucht)', micro: ['vitC'] }),
  f('petersilie', 'Kräuter (frisch)', OG, 'spice', [3, 40, 0.5, 3, 3], '#4E8B3A', { generic: true, aliases: ['petersilie', 'schnittlauch', 'koriander', 'basilikum', 'dill', 'minze', 'rosmarin', 'thymian'] }),
  f('datteln', 'Datteln', OG, 'fruit', [2.0, 280, 0.4, 65, 7.5], '#8A4B2A', { pieceG: 8, aliases: ['dattel', 'medjool datteln'], histamine: 'check', histamineNote: 'Trockenfrucht – individuell prüfen', state: 'verzehrfertig' }),
  // Kühlregal
  f('skyr', 'Skyr natur', KR, 'dairy', [11, 63, 0.2, 4, 0], '#F4F1EA', { density: 1.05, pack: { amount: 500, unit: 'g' }, histamine: 'check', histamineNote: 'mit Kulturen fermentiert', allergens: ['milk'], micro: ['calcium', 'b12'], dairy: 'animal', state: 'verzehrfertig' }),
  f('magerquark', 'Magerquark', KR, 'dairy', [12, 67, 0.3, 4, 0], '#F7F4EE', { density: 1.05, aliases: ['quark'], pack: { amount: 500, unit: 'g' }, allergens: ['milk'], micro: ['calcium', 'b12'], dairy: 'animal', state: 'verzehrfertig' }),
  f('huettenkaese', 'Hüttenkäse', KR, 'dairy', [12, 100, 4.3, 3, 0], '#F6F3EC', { density: 1.0, aliases: ['körniger frischkäse', 'cottage cheese'], pack: { amount: 200, unit: 'g' }, allergens: ['milk'], micro: ['calcium', 'b12'], dairy: 'animal', state: 'verzehrfertig' }),
  f('joghurt', 'Naturjoghurt 3,5 %', KR, 'dairy', [3.8, 66, 3.5, 4.7, 0], '#F5F2EA', { density: 1.05, generic: true, aliases: ['joghurt', 'naturjoghurt', 'griechischer joghurt'], pack: { amount: 500, unit: 'g' }, histamine: 'check', histamineNote: FERMENTED, allergens: ['milk'], micro: ['calcium'], dairy: 'animal', state: 'verzehrfertig' }),
  f('sojajoghurt', 'Sojajoghurt natur', KR, 'dairy', [4.0, 50, 2.2, 2.0, 0.8], '#F1EBDD', { density: 1.05, aliases: ['soja joghurt', 'pflanzenjoghurt', 'veganer joghurt', 'sojaghurt'], pack: { amount: 500, unit: 'g' }, histamine: 'check', histamineNote: 'pflanzlich, aber ' + FERMENTED, allergens: ['soy'], micro: ['calcium'], dairy: 'plant', state: 'verzehrfertig' }),
  f('milch', 'Milch 1,5 %', KR, 'dairy', [3.4, 47, 1.5, 4.9, 0], '#FAF8F2', { density: 1.03, aliases: ['milch', 'fettarme milch'], pack: { amount: 1000, unit: 'ml' }, allergens: ['milk'], micro: ['calcium', 'b12'], dairy: 'animal', state: 'verzehrfertig' }),
  f('feta', 'Feta', KR, 'dairy', [17, 265, 21, 0.5, 0], '#F5F2E6', { aliases: ['schafskäse', 'hirtenkäse'], pack: { amount: 200, unit: 'g' }, histamine: 'avoid', histamineNote: 'gereifter Käse', allergens: ['milk'], micro: ['calcium'], dairy: 'animal', state: 'verzehrfertig' }),
  f('mozzarella', 'Mozzarella', KR, 'dairy', [18, 250, 19, 1, 0], '#FBFAF4', { pack: { amount: 125, unit: 'g' }, allergens: ['milk'], micro: ['calcium'], dairy: 'animal', state: 'verzehrfertig' }),
  f('parmesan', 'Parmesan', KR, 'dairy', [33, 400, 29, 0, 0], '#F0DFA8', { aliases: ['hartkäse', 'grana padano', 'bergkäse', 'gouda', 'emmentaler', 'cheddar'], histamine: 'avoid', histamineNote: 'lang gereifter Käse', allergens: ['milk'], micro: ['calcium'], dairy: 'animal', state: 'verzehrfertig' }),
  // Eigelb und Eiweiß getrennt: sehr unterschiedliche Nährwerte (Eigelb fettreich, Eiweiß fast fettfrei)
  f('eigelb', 'Eigelb', KR, 'protein', [16, 330, 28, 0.3, 0], '#F2B632', { pieceG: 18, aliases: ['eigelb', 'eidotter', 'dotter', 'egg yolk'], allergens: ['eggs'], micro: ['b12', 'vitD'], histamineNote: 'bei Verträglichkeit' }),
  f('eiweiss', 'Eiweiß', KR, 'protein', [11, 48, 0.2, 0.7, 0], '#FBF7EE', { pieceG: 33, aliases: ['eiweiß', 'eiweiss', 'eiklar', 'egg white'], allergens: ['eggs'], histamineNote: 'Eiklar kann Histamin freisetzen – bei Verträglichkeit' }),
  f('ei', 'Eier', KR, 'protein', [12.5, 145, 10, 0.7, 0], '#F6C343', { pieceG: 55, aliases: ['ei', 'eier', 'egg', 'eggs'], pack: { amount: 10, unit: 'Stück' }, allergens: ['eggs'], micro: ['b12', 'vitD'], histamineNote: 'bei Verträglichkeit' }),
  f('hummus', 'Hummus', KR, 'other', [7.5, 260, 20, 14, 6], '#D9BE8C', { density: 1.0, pack: { amount: 200, unit: 'g' }, histamine: 'check', histamineNote: 'Hülsenfrüchte, Zitrone und Sesam – individuell prüfen', allergens: ['sesame'], state: 'verzehrfertig' }),
  // Fleisch & Fisch
  f('haehnchen', 'Hähnchenbrust', FF, 'protein', [23, 105, 1.5, 0, 0], '#E9B58F', { aliases: ['hähnchen', 'hühnchen', 'hähnchenbrustfilet', 'chicken', 'hähnchenschenkel'], pack: { amount: 400, unit: 'g' }, micro: ['zinc', 'b12'], histamineNote: 'frisch verarbeiten' }),
  f('pute', 'Putenbrust', FF, 'protein', [24, 105, 1, 0, 0], '#EBC09C', { aliases: ['pute', 'putenbrustfilet', 'putenfleisch', 'putenschnitzel'], pack: { amount: 400, unit: 'g' }, micro: ['zinc', 'b12'], histamineNote: 'frisch verarbeiten' }),
  f('rind', 'Rindfleisch (Hüfte/Steak)', FF, 'protein', [22, 115, 3, 0, 0], '#9E3B32', { aliases: ['rindfleisch', 'rinderhüfte', 'rindersteak', 'rindergulasch', 'beef', 'rinderfilet'], pack: { amount: 400, unit: 'g' }, micro: ['iron', 'zinc', 'b12'], histamineNote: 'frisch, nicht lange gereift (kein Dry Aged)' }),
  f('rinderhack', 'Rinderhack (mager)', FF, 'protein', [21, 135, 5, 0, 0], '#A8473C', { aliases: ['rinderhackfleisch', 'hackfleisch vom rind', 'beef mince'], pack: { amount: 500, unit: 'g' }, micro: ['iron', 'zinc', 'b12'], histamineNote: 'Hack am Kauftag verarbeiten' }),
  f('lachs', 'Lachsfilet (frisch/TK)', FF, 'protein', [20, 200, 13, 0, 0], '#F08E6B', { aliases: ['lachs', 'salmon', 'lachsfilet'], pieceG: 125, pack: { amount: 250, unit: 'g' }, histamine: 'check', histamineNote: 'Fisch nur bei bekannter Verträglichkeit, sehr frisch oder direkt tiefgekühlt', allergens: ['fish'], micro: ['omega3', 'vitD', 'b12'], fish: true }),
  f('thunfisch', 'Thunfisch (Dose, abgetropft)', KH, 'protein', [26, 115, 1, 0, 0], '#C99A86', { aliases: ['thunfisch', 'tuna', 'thunfischdose'], pack: { amount: 150, unit: 'g' }, histamine: 'avoid', histamineNote: 'Fischkonserve', allergens: ['fish'], micro: ['b12', 'vitD'], fish: true, state: 'verzehrfertig' }),
  f('raeucherlachs', 'Räucherlachs', FF, 'protein', [20, 180, 10, 0, 0], '#F07A5A', { aliases: ['geräucherter lachs', 'räucherfisch', 'makrele geräuchert'], histamine: 'avoid', histamineNote: 'geräucherter Fisch', allergens: ['fish'], fish: true, state: 'verzehrfertig' }),
  f('garnelen', 'Garnelen', TK, 'protein', [19, 85, 1, 0, 0], '#F2A48A', { aliases: ['shrimps', 'crevetten', 'gambas'], pack: { amount: 250, unit: 'g' }, histamine: 'check', histamineNote: 'Meeresfrüchte – nur bei Verträglichkeit, direkt tiefgekühlt', allergens: ['crustaceans'], micro: ['zinc', 'b12'], fish: true }),
  f('schwein', 'Schweinefleisch', FF, 'protein', [21, 150, 7, 0, 0], '#E7A6A0', { aliases: ['schweinefleisch', 'schweinefilet', 'schweinebauch', 'schweineschnitzel', 'kotelett', 'pulled pork'], pork: true }),
  f('speck', 'Speck / Schinken', FF, 'protein', [15, 300, 27, 0, 0], '#D9776F', { aliases: ['speck', 'schinken', 'bacon', 'pancetta', 'kochschinken', 'katenschinken', 'prosciutto'], pork: true, histamine: 'avoid', histamineNote: 'gereifte/gepökelte Fleischware', state: 'verzehrfertig' }),
  f('salami', 'Salami', FF, 'protein', [22, 380, 33, 1, 0], '#B8423F', { aliases: ['salami', 'chorizo', 'mettwurst', 'pepperoni'], pork: true, histamine: 'avoid', histamineNote: 'gereifte Fleischware', state: 'verzehrfertig' }),
  // Tofu & Alternativen
  f('veggie_schinken', 'Veggie-Schinken/-Speckwürfel', TA, 'protein', [18, 160, 8, 5, 3], '#E3A49B', { aliases: ['veggie schinken', 'veggie schinkenwürfel', 'vegane schinkenwürfel', 'veganer schinken', 'vegetarischer schinken', 'veggie speck', 'vegane speckwürfel', 'veggie aufschnitt', 'veganer aufschnitt'], pack: { amount: 100, unit: 'g' }, gluten: 'check', histamine: 'check', histamineNote: 'Soja/Hefeextrakt möglich – Zutatenliste prüfen', state: 'verzehrfertig' }),
  f('tofu', 'Tofu natur', TA, 'protein', [14, 125, 7.5, 1.5, 0.5], '#EDE3C8', { aliases: ['naturtofu', 'tofu'], pack: { amount: 200, unit: 'g' }, histamine: 'check', histamineNote: 'Soja – individuell prüfen', allergens: ['soy'], micro: ['calcium', 'iron'] }),
  f('tempeh', 'Tempeh', TA, 'protein', [19, 190, 11, 9, 5], '#C9A56B', { pack: { amount: 200, unit: 'g' }, histamine: 'avoid', histamineNote: 'fermentiert', allergens: ['soy'], micro: ['iron', 'magnesium'] }),
  // Getreide
  f('haferflocken', 'Haferflocken (nicht als glutenfrei gekennzeichnet)', BG, 'grain', [13.5, 370, 7, 59, 10], '#D9C18F', { density: 0.4, aliases: ['hafer', 'oats', 'zarte haferflocken', 'kernige haferflocken'], pack: { amount: 500, unit: 'g' }, gluten: 'check', allergens: ['gluten'], micro: ['iron', 'magnesium', 'zinc'] }),
  f('haferflocken_gf', 'Haferflocken, glutenfrei', BG, 'grain', [13.5, 370, 7, 59, 10], '#DCC592', { density: 0.4, aliases: ['glutenfreie haferflocken', 'haferflocken glutenfrei'], pack: { amount: 500, unit: 'g' }, micro: ['iron', 'magnesium', 'zinc'] }),
  f('hirse', 'Hirse (roh)', BG, 'grain', [11, 355, 4, 69, 4], '#E8CC6A', { density: 0.85, aliases: ['goldhirse', 'millet'], pack: { amount: 500, unit: 'g' }, micro: ['iron', 'magnesium'] }),
  f('reis', 'Reis (roh)', BG, 'grain', [7, 350, 0.6, 78, 1.4], '#F4EFE1', { density: 0.85, aliases: ['reis', 'basmatireis', 'jasminreis', 'rice', 'vollkornreis', 'milchreis', 'rundkornreis', 'risottoreis', 'arborio'], pack: { amount: 500, unit: 'g' } }),
  f('quinoa', 'Quinoa (roh)', BG, 'grain', [14, 360, 6, 64, 7], '#E3D2A7', { density: 0.8, aliases: ['quinoa'], pack: { amount: 500, unit: 'g' }, micro: ['iron', 'magnesium'] }),
  f('vollkornnudeln', 'Weizen-Vollkornnudeln (roh)', BG, 'grain', [13, 350, 2.5, 65, 8], '#D7B56D', { aliases: ['nudeln', 'pasta', 'spaghetti', 'penne', 'vollkornnudeln'], pack: { amount: 500, unit: 'g' }, gluten: 'contains', allergens: ['gluten'] }),
  f('buchweizenmehl', 'Buchweizenmehl', NS, 'grain', [12.5, 340, 3, 70, 6], '#B99C78', { density: 0.55, aliases: ['buchweizen'], pack: { amount: 500, unit: 'g' }, micro: ['magnesium'] }),
  f('reismehl', 'Reismehl', NS, 'grain', [6, 350, 1, 78, 2], '#F3EEE2', { density: 0.6, aliases: ['reismehl'], pack: { amount: 500, unit: 'g' } }),
  f('dinkelmehl', 'Dinkelmehl', NS, 'grain', [12, 340, 2, 70, 4], '#E3CFA1', { aliases: ['dinkel', 'dinkelvollkornmehl'], pack: { amount: 1000, unit: 'g' }, gluten: 'contains', allergens: ['gluten'] }),
  f('weizenmehl', 'Weizenmehl', NS, 'grain', [10, 340, 1, 72, 4], '#F1E7CF', { aliases: ['mehl', 'weizen', 'weizenmehl type 405'], pack: { amount: 1000, unit: 'g' }, gluten: 'contains', allergens: ['gluten'] }),
  f('vollkornbrot', 'Vollkornbrot', BG, 'grain', [7.5, 220, 1.2, 40, 7], '#8E6A44', { pieceG: 50, aliases: ['brot', 'brotscheibe', 'toast'], gluten: 'contains', allergens: ['gluten'], state: 'verzehrfertig' }),
  // Konserven & Hülsenfrüchte
  f('kichererbsen', 'Kichererbsen (Dose, abgetropft)', KH, 'legume', [7, 120, 2.5, 15, 5], '#D8B677', { aliases: ['kichererbsen', 'chickpeas'], pack: { amount: 240, unit: 'g' }, histamine: 'check', histamineNote: 'Hülsenfrüchte – individuell prüfen', micro: ['iron', 'folate'], state: 'gegart' }),
  f('linsen', 'Rote Linsen (trocken)', KH, 'legume', [24, 330, 1.5, 48, 11], '#D9733F', { aliases: ['rote linsen', 'linsen', 'lentils'], pack: { amount: 500, unit: 'g' }, histamine: 'check', histamineNote: 'Hülsenfrüchte – individuell prüfen', micro: ['iron', 'folate', 'zinc'] }),
  f('kidneybohnen', 'Kidneybohnen (Dose, abgetropft)', KH, 'legume', [8, 110, 0.5, 15, 6], '#7E2A2A', { generic: true, aliases: ['kidneybohnen', 'bohnen', 'schwarze bohnen', 'weiße bohnen'], pack: { amount: 240, unit: 'g' }, histamine: 'check', histamineNote: 'Hülsenfrüchte – individuell prüfen', micro: ['iron', 'folate'], state: 'gegart' }),
  f('mais', 'Mais (Dose, abgetropft)', KH, 'veg', [3, 85, 1.2, 15, 3], '#F2C94C', { aliases: ['mais', 'corn'], pack: { amount: 140, unit: 'g' }, state: 'gegart' }),
  f('tomatendose', 'Gehackte Tomaten (Dose)', KH, 'veg', [1.2, 25, 0.2, 4, 1], '#C9362E', { density: 1.05, aliases: ['gehackte tomaten', 'passierte tomaten', 'tomaten aus der dose', 'stückige tomaten', 'tomatenmark'], pack: { amount: 400, unit: 'g' }, histamine: 'check', histamineNote: CANDIDATE + ' (Tomate, verarbeitet)', state: 'gegart' }),
  f('kokosmilch', 'Kokosmilch', KH, 'fat', [2, 180, 18, 3, 0], '#F5F1E8', { aliases: ['kokosnussmilch', 'coconut milk'], pack: { amount: 400, unit: 'ml' }, density: 1.0 }),
  // Nüsse, Samen & Backen
  f('mandeln', 'Mandeln', NS, 'fat', [21, 580, 50, 6, 12], '#C68B59', { density: 0.45, aliases: ['mandel', 'almonds', 'mandelmus', 'gemahlene mandeln'], pack: { amount: 200, unit: 'g' }, allergens: ['nuts'], micro: ['calcium', 'magnesium'] }),
  f('pinienkerne', 'Pinienkerne', NS, 'fat', [14, 690, 68, 4, 4], '#E6D3A3', { density: 0.55, aliases: ['pinienkern', 'pine nuts'], pack: { amount: 50, unit: 'g' }, micro: ['magnesium', 'zinc'] }),
  f('kuerbiskerne', 'Kürbiskerne', NS, 'fat', [30, 560, 46, 10, 9], '#4F6B3A', { density: 0.55, aliases: ['kürbiskern', 'pumpkin seeds'], pack: { amount: 200, unit: 'g' }, micro: ['iron', 'magnesium', 'zinc'] }),
  f('nuesse', 'Nüsse gemischt', NS, 'fat', [18, 620, 60, 10, 7], '#A9744A', { density: 0.5, generic: true, aliases: ['walnüsse', 'nüsse', 'cashews', 'cashewkerne', 'haselnüsse'], allergens: ['nuts'], histamine: 'check', histamineNote: 'Walnüsse/Cashews individuell prüfen', micro: ['magnesium', 'omega3'] }),
  f('erdnussmus', 'Erdnussmus', NS, 'fat', [25, 600, 50, 12, 7], '#B07A43', { density: 1.05, aliases: ['erdnussbutter', 'peanut butter', 'erdnüsse'], pack: { amount: 350, unit: 'g' }, allergens: ['peanuts'], histamine: 'check', histamineNote: 'Erdnüsse individuell prüfen', micro: ['magnesium'] }),
  f('chiasamen', 'Chiasamen', NS, 'fat', [17, 490, 31, 8, 34], '#5A5A55', { density: 0.8, aliases: ['chia', 'chia samen'], micro: ['omega3', 'calcium', 'magnesium'] }),
  f('leinsamen', 'Leinsamen (geschrotet)', NS, 'fat', [18, 500, 42, 2, 27], '#9C7A4E', { density: 0.47, aliases: ['leinsamen', 'geschrotete leinsamen'], micro: ['omega3', 'magnesium'] }),
  f('hefeflocken', 'Hefeflocken', NS, 'other', [50, 370, 5, 30, 20], '#F0D56B', { density: 0.25, aliases: ['nutritional yeast'], gluten: 'check', histamine: 'check', histamineNote: 'Hefeprodukt – individuell prüfen' }),
  f('proteinpulver', 'Proteinpulver (Erbse)', NS, 'protein', [78, 380, 6, 3, 2], '#E7DCC8', { density: 0.4, aliases: ['proteinpulver', 'eiweißpulver', 'protein powder', 'erbsenprotein'], gluten: 'check', histamine: 'check', histamineNote: 'nur nach individueller Verträglichkeit und Zutatenprüfung', state: 'verzehrfertig' }),
  f('reisprotein', 'Reisprotein', NS, 'protein', [80, 390, 4, 6, 3], '#EDE6D6', { density: 0.4, aliases: ['reisproteinpulver', 'rice protein'], gluten: 'check', histamine: 'check', histamineNote: 'nur nach individueller Verträglichkeit und Zutatenprüfung', state: 'verzehrfertig' }),
  f('kakao', 'Kakaopulver (ungesüßt)', NS, 'other', [20, 350, 21, 11, 33], '#5C3A2A', { density: 0.4, aliases: ['kakao', 'backkakao', 'kakaopulver'], histamine: 'check', histamineNote: CANDIDATE, micro: ['magnesium', 'iron'] }),
  // Zusammengesetzte Produkte: Zusammensetzung je nach Marke (Milchpulver, Butterreinfett, Spuren) – nicht eindeutig vegan/laktosefrei/glutenfrei
  f('schokolade', 'Zartbitterschokolade / Schokostückchen', NS, 'other', [6.5, 560, 36, 46, 9], '#4A2C21', { aliases: ['schokolade', 'zartbitterschokolade', 'bitterschokolade', 'zartbitter', 'schokoladenstückchen', 'schokostückchen', 'schokodrops', 'schokotropfen', 'schokoraspel', 'chocolate chips', 'chocolate', 'kuvertüre', 'zartbitterkuvertüre', 'dunkle schokolade'], composite: true, addedSugar: true, gluten: 'check', histamine: 'check', histamineNote: CANDIDATE, micro: ['iron', 'magnesium'], pack: { amount: 100, unit: 'g' } }),
  f('vollmilchschokolade', 'Vollmilchschokolade', NS, 'other', [7.5, 535, 30, 57, 3], '#7B4A2E', { aliases: ['vollmilchschokolade', 'milchschokolade', 'vollmilchkuvertüre', 'weiße schokolade', 'vollmilch schokodrops'], dairy: 'animal', lactose: 'high', composite: true, addedSugar: true, gluten: 'check', histamine: 'check', histamineNote: CANDIDATE, pack: { amount: 100, unit: 'g' } }),
  f('backpulver', 'Backpulver', NS, 'spice', [0, 100, 0, 25, 0], '#F4F4F0', { aliases: ['weinsteinbackpulver', 'natron'], gluten: 'check' }),
  f('puddingpulver', 'Puddingpulver', NS, 'other', [0.3, 350, 0.1, 85, 0], '#F3E2A9', { aliases: ['vanillepuddingpulver', 'vanille puddingpulver', 'puddingpulver vanille', 'schokopuddingpulver', 'sahnepuddingpulver', 'vanillepudding pulver'], gluten: 'check' }),
  f('mandarinen_dose', 'Mandarinen (Dose)', KH, 'fruit', [0.6, 62, 0.1, 14, 0.9], '#F5A13A', { aliases: ['mandarinen dose', 'mandarinen aus der dose', 'mandarin orangen'], micro: ['vitC'], histamine: 'check', histamineNote: CANDIDATE + ' (Zitrusfrucht)' }),
  f('vanillezucker', 'Vanillezucker', NS, 'other', [0, 400, 0, 100, 0], '#F7F1E1', { aliases: ['vanillinzucker', 'bourbon vanillezucker', 'bourbon-vanillezucker'], addedSugar: true }),
  f('vanilleextrakt', 'Vanilleextrakt', NS, 'spice', [0, 290, 0, 13, 0], '#6B4A2B', { density: 0.88, aliases: ['vanilleextrakt', 'vanille extrakt', 'vanillepaste', 'vanilleschote', 'vanille'], histamine: 'check', histamineNote: 'Extrakt enthält meist Alkohol – individuell prüfen' }),
  f('backaroma', 'Backaroma', NS, 'spice', [0, 0, 0, 0, 0], '#E9D8B4', { density: 1, generic: true, aliases: ['aroma', 'backaroma', 'bittermandelaroma', 'rumaroma', 'zitronenaroma', 'butter vanille aroma'], histamine: 'check', histamineNote: 'Zusatzstoffe – Zutatenliste prüfen' }),
  // Öle, Saucen, Gewürze
  f('olivenoel', 'Olivenöl', OS, 'fat', [0, 880, 100, 0, 0], '#B9A23A', { generic: true, density: 0.92, aliases: ['olivenöl', 'öl', 'rapsöl', 'kokosöl', 'olive oil', 'leinöl'], micro: ['omega3'] }),
  f('tamari', 'Tamari / Sojasauce', OS, 'other', [10, 70, 0, 6, 0], '#4A2C1E', { density: 1.1, aliases: ['tamari', 'sojasauce', 'sojasoße', 'soy sauce', 'fischsauce', 'miso'], gluten: 'check', histamine: 'avoid', histamineNote: 'fermentiert', allergens: ['soy'] }),
  f('essig', 'Essig', OS, 'other', [0, 20, 0, 0.5, 0], '#D8C27A', { density: 1.0, aliases: ['balsamico', 'apfelessig', 'weißweinessig', 'reisessig', 'essig'], histamine: 'avoid', histamineNote: 'Essigprodukt', allergens: ['sulphites'] }),
  f('wein', 'Wein (zum Kochen)', GP, 'other', [0.1, 70, 0, 2.6, 0], '#8C2E3B', { density: 1.0, aliases: ['weißwein', 'rotwein', 'wein', 'bier', 'sekt', 'rum'], histamine: 'avoid', histamineNote: 'Alkohol', allergens: ['sulphites'] }),
  f('ahornsirup', 'Ahornsirup', OS, 'other', [0, 260, 0, 67, 0], '#B7701F', { generic: true, density: 1.3, aliases: ['ahornsirup', 'agavendicksaft', 'maple syrup'], addedSugar: true }),
  f('currypaste', 'Currypaste', OS, 'other', [2, 120, 7, 12, 3], '#C64A2B', { density: 1.0, generic: true, aliases: ['rote currypaste', 'grüne currypaste'], gluten: 'check', histamine: 'check', histamineNote: 'kann Fischsauce/fermentierte Zutaten enthalten' }),
  f('gemuesebruehe', 'Gemüsebrühe', OS, 'spice', [0, 5, 0, 0.5, 0], '#D8B46A', { aliases: ['brühe', 'gemüsebrühe', 'hühnerbrühe', 'fond'], gluten: 'check', histamine: 'check', histamineNote: 'oft mit Hefeextrakt', allergens: ['celery'] }),
  f('senf', 'Senf', OS, 'spice', [6, 90, 4.5, 6, 2], '#D9A93A', { density: 1.1, aliases: ['senf', 'dijonsenf', 'dijon senf', 'mittelscharfer senf', 'mustard'], pack: { amount: 200, unit: 'ml' }, allergens: ['mustard'], histamine: 'check', histamineNote: 'enthält Essig – individuell prüfen' }),
  f('gewuerz', 'Gewürze', OS, 'spice', [0, 0, 0, 0, 0], '#B8835A', {
    generic: true,
    aliases: ['salz', 'kräutersalz', 'pfeffer', 'kurkuma', 'zimt', 'currypulver', 'paprikapulver', 'paprika edelsüß', 'paprika rosenscharf', 'kreuzkümmel', 'chili', 'chiliflocken', 'kala namak', 'oregano', 'vanille', 'muskat', 'meersalz', 'salt', 'pepper', 'ingwer', 'kardamom', 'gewürzmischung'],
  }),
  // Getränke
  f('mandeldrink', 'Mandeldrink ungesüßt (mit Calcium)', GP, 'dairy', [0.5, 14, 1.1, 0.1, 0.3], '#F2EADF', { density: 1.02, aliases: ['mandelmilch', 'mandeldrink', 'mandel drink', 'almond milk'], pack: { amount: 1000, unit: 'ml' }, allergens: ['nuts'], micro: ['calcium'], dairy: 'plant', state: 'verzehrfertig' }),
  f('sojadrink', 'Sojadrink ungesüßt', GP, 'dairy', [3.3, 40, 1.8, 0.5, 0.5], '#F3EEE0', { density: 1.03, aliases: ['sojamilch', 'soja drink', 'soy milk'], pack: { amount: 1000, unit: 'ml' }, allergens: ['soy'], histamine: 'check', histamineNote: 'Soja – individuell prüfen', micro: ['calcium'], dairy: 'plant', state: 'verzehrfertig' }),
  f('hafermilch', 'Haferdrink', GP, 'dairy', [0.7, 45, 1.5, 6.7, 0.8], '#EFE5D0', { density: 1.03, aliases: ['hafermilch', 'oat milk', 'haferdrink'], pack: { amount: 1000, unit: 'ml' }, gluten: 'check', allergens: ['gluten'], dairy: 'plant', state: 'verzehrfertig' }),
  f('wasser', 'Wasser', GP, 'spice', [0, 0, 0, 0, 0], '#DCEAF2', { aliases: ['wasser', 'water'], density: 1 }),
  // Tiefkühl
  f('edamame', 'Edamame (TK, geschält)', TK, 'legume', [11, 120, 5, 4, 5], '#6DA544', { aliases: ['edamame', 'sojabohnen'], pack: { amount: 400, unit: 'g' }, allergens: ['soy'], histamine: 'check', histamineNote: 'Soja – individuell prüfen', micro: ['folate', 'iron'] }),

  // Ergänzung 3.0 – Familie, Brotdose, Ereignisse
  f('sonnenblumenoel', 'Sonnenblumenöl', OS, 'fat', [0, 884, 100, 0, 0], '#F2D46B', { density: 0.92, aliases: ['sonnenblumenöl', 'sunflower oil'], pack: { amount: 1000, unit: 'ml' }, state: 'verzehrfertig' }),
  f('rapsoel', 'Rapsöl', OS, 'fat', [0, 884, 100, 0, 0], '#E8C84A', { density: 0.92, aliases: ['rapsöl', 'pflanzenöl', 'speiseöl', 'sonnenblumenöl', 'rapeseed oil'], pack: { amount: 1000, unit: 'ml' }, micro: ['omega3'], state: 'verzehrfertig' }),
  f('butter', 'Butter', KR, 'fat', [0.7, 741, 83, 0.6, 0], '#F6E3A0', { density: 0.9, aliases: ['butter'], pack: { amount: 250, unit: 'g' }, allergens: ['milk'], dairy: 'animal', lactose: 'low', state: 'verzehrfertig' }),
  f('gouda', 'Gouda (jung)', KR, 'dairy', [25, 356, 27, 0, 0], '#F3CF6A', { aliases: ['gouda', 'gauda', 'käse', 'scheibenkäse', 'butterkäse', 'geriebener käse', 'reibekäse'], pack: { amount: 250, unit: 'g' }, allergens: ['milk'], dairy: 'animal', lactose: 'low', histamine: 'avoid', histamineNote: 'gereifter Käse', micro: ['calcium'], state: 'verzehrfertig' }),
  f('frischkaese', 'Frischkäse', KR, 'dairy', [6, 230, 21, 3.5, 0], '#FBF6EC', { density: 1, aliases: ['frischkäse', 'cream cheese'], pack: { amount: 200, unit: 'g' }, allergens: ['milk'], dairy: 'animal', state: 'verzehrfertig' }),
  f('milch_lf', 'Milch laktosefrei 1,5 %', KR, 'dairy', [3.4, 47, 1.5, 4.9, 0], '#FAF8F2', { density: 1.03, aliases: ['laktosefreie milch', 'milch laktosefrei'], pack: { amount: 1000, unit: 'ml' }, allergens: ['milk'], micro: ['calcium', 'b12', 'iodine'], dairy: 'animal', lactose: 'low', state: 'verzehrfertig' }),
  f('sahne', 'Sahne 30 %', KR, 'dairy', [2.4, 292, 30, 3.2, 0], '#FFF9EE', { density: 1.0, aliases: ['sahne', 'schlagsahne', 'kochsahne'], pack: { amount: 200, unit: 'ml' }, allergens: ['milk'], dairy: 'animal', state: 'verzehrfertig' }),
  f('mandeljoghurt', 'Mandeljoghurt ungesüßt', KR, 'dairy', [2.5, 70, 4.5, 4, 1], '#F4EDE2', { density: 1.05, aliases: ['mandeljoghurt', 'mandel joghurt', 'joghurtalternative mandel'], pack: { amount: 400, unit: 'g' }, allergens: ['nuts'], dairy: 'plant', state: 'verzehrfertig' }),
  f('kokosjoghurt', 'Kokosjoghurt ungesüßt', KR, 'dairy', [1, 150, 13, 5, 1], '#F7F3EA', { aliases: ['kokosjoghurt', 'kokos joghurt'], pack: { amount: 400, unit: 'g' }, dairy: 'plant', state: 'verzehrfertig' }),
  f('putenaufschnitt', 'Putenbrust-Aufschnitt', FF, 'protein', [21, 105, 2, 1, 0], '#EBC2A9', { aliases: ['putenaufschnitt', 'putenbrust aufschnitt', 'geflügelaufschnitt'], pack: { amount: 100, unit: 'g' }, gluten: 'check', histamine: 'check', histamineNote: 'verarbeitetes Fleisch – frisch kaufen', state: 'verzehrfertig' }),
  f('kabeljau', 'Kabeljau / Seelachs', FF, 'protein', [18, 80, 0.7, 0, 0], '#EFE9DF', { aliases: ['kabeljau', 'seelachs', 'dorsch', 'fischfilet', 'weißfisch'], pack: { amount: 400, unit: 'g' }, allergens: ['fish'], fish: true, micro: ['iodine', 'b12'], histamine: 'check', histamineNote: 'nur sehr frisch oder direkt tiefgekühlt' }),
  f('erbsen', 'Erbsen (TK)', TK, 'veg', [6, 80, 0.4, 11, 5], '#7DB343', { aliases: ['erbsen', 'peas', 'erbsen tk'], pack: { amount: 450, unit: 'g' }, micro: ['folate'] }),
  f('kohlrabi', 'Kohlrabi', OG, 'veg', [1.9, 27, 0.1, 3.7, 1.4], '#C7DFA0', { pieceG: 250, aliases: ['kohlrabi'], micro: ['vitC'], season: [5, 6, 7, 8, 9, 10] }),
  f('radieschen', 'Radieschen', OG, 'veg', [1, 16, 0.1, 2, 1.6], '#E24A6A', { aliases: ['radieschen', 'radish'], pack: { amount: 1, unit: 'Stück' }, season: [4, 5, 6, 7, 8, 9] }),
  f('weintrauben', 'Weintrauben', OG, 'fruit', [0.7, 70, 0.3, 16, 1.5], '#8DB255', { aliases: ['weintrauben', 'trauben', 'grapes'], pack: { amount: 500, unit: 'g' }, fructose: 'high', childNote: 'für Kinder unter 5 Jahren längs vierteln (Verschluckungsgefahr)', season: [8, 9, 10] }),
  f('mandarine', 'Mandarine / Clementine', OG, 'fruit', [0.7, 46, 0.3, 10, 1.7], '#F29A2E', { pieceG: 70, aliases: ['mandarine', 'clementine', 'mandarinen', 'clementinen'], histamine: 'check', histamineNote: 'Zitrusfrucht – individuell prüfen', micro: ['vitC'], season: [11, 12, 1, 2] }),
  f('kiwi', 'Kiwi', OG, 'fruit', [1, 61, 0.5, 11, 3], '#8BA73A', { pieceG: 75, aliases: ['kiwi', 'kiwis'], histamine: 'check', histamineNote: CANDIDATE, micro: ['vitC'] }),
  f('mango', 'Mango', OG, 'fruit', [0.6, 60, 0.4, 13, 1.6], '#F5B335', { pieceG: 300, aliases: ['mango'], fructose: 'high' }),
  f('melone', 'Melone', OG, 'fruit', [0.6, 34, 0.2, 8, 0.9], '#F2A65A', { pieceG: 1000, aliases: ['melone', 'honigmelone', 'wassermelone', 'cantaloupe'], fructose: 'high', season: SUMMER }),
  f('aprikose', 'Aprikose', OG, 'fruit', [0.9, 43, 0.1, 8.5, 1.5], '#F0A040', { pieceG: 40, aliases: ['aprikose', 'aprikosen', 'marille'], season: [6, 7, 8] }),
  f('kirschtomate', 'Kirschtomaten', OG, 'veg', [1, 18, 0.2, 2.6, 1.2], '#E5383B', { aliases: ['kirschtomaten', 'cherrytomaten', 'cocktailtomaten'], histamine: 'check', histamineNote: CANDIDATE, childNote: 'für Kinder unter 5 Jahren vierteln', season: SUMMER }),
  f('brot_gf', 'Brot glutenfrei', BG, 'grain', [3, 240, 5, 44, 6], '#D9B07A', { pieceG: 40, aliases: ['glutenfreies brot', 'brot glutenfrei', 'gf brot'], pack: { amount: 500, unit: 'g' }, gluten: 'free', state: 'verzehrfertig' }),
  f('reiswaffeln', 'Reiswaffeln (natur)', BG, 'grain', [8, 385, 3, 79, 3], '#EFE3C8', { pieceG: 8, aliases: ['reiswaffeln', 'reiswaffel', 'maiswaffeln'], pack: { amount: 100, unit: 'g' }, gluten: 'check', state: 'verzehrfertig' }),
  f('nudeln_gf', 'Nudeln glutenfrei (Mais/Reis)', BG, 'grain', [7, 355, 1.5, 78, 2], '#F2D27A', { aliases: ['glutenfreie nudeln', 'nudeln glutenfrei', 'reisnudeln', 'maisnudeln'], pack: { amount: 500, unit: 'g' } }),
  f('nudeln', 'Nudeln (Hartweizen)', BG, 'grain', [12, 355, 1.5, 70, 3], '#F0CF7A', { aliases: ['nudeln', 'pasta', 'spaghetti', 'penne', 'fusilli'], pack: { amount: 500, unit: 'g' }, gluten: 'contains', allergens: ['gluten'] }),
  f('brot', 'Brot (Weizen/Roggen)', BG, 'grain', [8, 240, 1.5, 45, 6], '#C9945A', { pieceG: 50, aliases: ['brot', 'brötchen', 'toast', 'toastbrot', 'semmel'], pack: { amount: 500, unit: 'g' }, gluten: 'contains', allergens: ['gluten'], state: 'verzehrfertig' }),
  f('amaranth', 'Amaranth (gepufft)', BG, 'grain', [14, 375, 7, 60, 7], '#E8D3A1', { aliases: ['amaranth', 'gepuffter amaranth', 'popcorn amaranth'], pack: { amount: 125, unit: 'g' }, micro: ['iron', 'magnesium'] }),
  f('honig', 'Honig', OS, 'other', [0.4, 304, 0, 82, 0], '#E6A21B', { density: 1.4, aliases: ['honig', 'honey'], addedSugar: true, fructose: 'high', minAge: 1, childNote: 'nicht für Säuglinge unter 1 Jahr' }),
  f('zucker', 'Zucker', NS, 'other', [0, 400, 0, 100, 0], '#FAFAFA', { density: 0.85, aliases: ['zucker', 'rohrzucker', 'puderzucker'], addedSugar: true, pack: { amount: 1000, unit: 'g' } }),
  f('cashew', 'Cashewkerne', NS, 'fat', [18, 580, 44, 30, 3], '#E6CFA0', { aliases: ['cashews', 'cashewkerne', 'cashew'], allergens: ['nuts'], histamine: 'check', histamineNote: CANDIDATE, childNote: 'ganze Nüsse erst ab 4 Jahren – sonst gemahlen', micro: ['magnesium', 'zinc'] }),
  f('erdnuesse', 'Erdnüsse', NS, 'fat', [25, 570, 48, 12, 8], '#C98F52', { aliases: ['erdnüsse', 'peanuts'], allergens: ['peanuts'], histamine: 'avoid', histamineNote: 'gilt als Histaminliberator', childNote: 'ganze Nüsse erst ab 4 Jahren', micro: ['magnesium'] }),
  f('sonnenblumenkerne', 'Sonnenblumenkerne', NS, 'fat', [21, 580, 50, 12, 9], '#A9A38B', { aliases: ['sonnenblumenkerne'], micro: ['magnesium', 'zinc'] }),
  f('sesam', 'Sesam / Tahin', NS, 'fat', [18, 600, 54, 10, 9], '#E4D2A6', { aliases: ['sesam', 'tahin', 'tahini', 'sesammus'], allergens: ['sesame'], micro: ['calcium', 'iron'] }),
  f('jodsalz', 'Jodsalz', OS, 'spice', [0, 0, 0, 0, 0], '#F4F4F4', { aliases: ['jodsalz', 'salz mit jod', 'jodiertes speisesalz'], micro: ['iodine'] }),
  f('kartoffelpueree', 'Kartoffeln (gegart)', OG, 'grain', [2, 80, 0.1, 17, 1.8], '#E8D28C', { aliases: ['gekochte kartoffeln', 'salzkartoffeln', 'kartoffelpüree'], state: 'gegart' }),
  f('reis_gekocht', 'Reis (gegart)', BG, 'grain', [2.7, 130, 0.3, 28, 0.4], '#F4EEDF', { aliases: ['gekochter reis', 'reis gekocht'], state: 'gegart', childNote: 'gegarter Reis: schnell abkühlen, nicht lange warmhalten' }),
  f('gemuese_tk', 'Gemüsemischung (TK)', TK, 'veg', [2.5, 40, 0.3, 6, 3], '#78A85A', { aliases: ['gemüsemischung', 'tk gemüse', 'pfannengemüse'], pack: { amount: 750, unit: 'g' } }),
  // Alternativen für Unverträglichkeiten (Rezeptalternativen)
  f('mehl_gf', 'Glutenfreie Mehlmischung', NS, 'grain', [4, 350, 1.5, 80, 4], '#F1EADB', { density: 0.6, aliases: ['glutenfreie mehlmischung', 'glutenfreies mehl', 'mehl glutenfrei', 'universalmehl glutenfrei'], pack: { amount: 1000, unit: 'g' } }),
  f('hirseflocken', 'Hirseflocken', BG, 'grain', [10, 360, 4, 70, 4], '#E8D07A', { density: 0.4, aliases: ['hirseflocken'], pack: { amount: 500, unit: 'g' }, micro: ['iron', 'magnesium'], state: 'verzehrfertig' }),
  f('sahne_lf', 'Sahne laktosefrei', KR, 'dairy', [2.4, 292, 30, 3.2, 0], '#FFF9EE', { density: 1.0, aliases: ['laktosefreie sahne', 'sahne laktosefrei'], pack: { amount: 200, unit: 'ml' }, allergens: ['milk'], dairy: 'animal', lactose: 'low', state: 'verzehrfertig' }),
  f('kochcreme', 'Pflanzliche Kochcreme (Soja)', GP, 'dairy', [2.6, 176, 17.5, 3.4, 0.5], '#F4EFE3', { density: 1.0, aliases: ['pflanzliche kochcreme', 'soja cuisine', 'sojasahne', 'kochcreme pflanzlich', 'veganer sahneersatz'], pack: { amount: 200, unit: 'ml' }, allergens: ['soy'], histamine: 'check', histamineNote: 'Soja – individuell prüfen', dairy: 'plant', state: 'verzehrfertig' }),
  f('joghurt_lf', 'Joghurt laktosefrei', KR, 'dairy', [3.8, 66, 3.5, 4.7, 0], '#F5F2EA', { density: 1.05, aliases: ['laktosefreier joghurt', 'joghurt laktosefrei'], pack: { amount: 500, unit: 'g' }, histamine: 'check', histamineNote: FERMENTED, allergens: ['milk'], micro: ['calcium'], dairy: 'animal', lactose: 'low', state: 'verzehrfertig' }),
  f('quark_lf', 'Magerquark laktosefrei', KR, 'dairy', [12, 70, 0.3, 4, 0], '#F7F4EC', { density: 1.05, aliases: ['laktosefreier quark', 'quark laktosefrei'], pack: { amount: 500, unit: 'g' }, allergens: ['milk'], micro: ['calcium'], dairy: 'animal', lactose: 'low', state: 'verzehrfertig' }),
];

// Abgeleitete Merkmale für Familien- und Ereignisplanung
const MEAT_IDS = ['haehnchen', 'pute', 'rind', 'rinderhack', 'schwein', 'speck', 'salami', 'putenaufschnitt'];
const FISH_IDS = ['lachs', 'thunfisch', 'raeucherlachs', 'garnelen', 'kabeljau'];
const LACTOSE_HIGH = ['milch', 'joghurt', 'magerquark', 'skyr', 'huettenkaese', 'frischkaese', 'sahne', 'mozzarella', 'feta'];
const FRUCTOSE_HIGH = ['apfel', 'birne', 'mango', 'melone', 'weintrauben', 'honig', 'datteln', 'ahornsirup', 'agavendicksaft'];
for (const x of FOODS) {
  if (MEAT_IDS.includes(x.id)) x.meat = true;
  if (FISH_IDS.includes(x.id)) x.fish = true;
  if (x.meat || x.fish || x.dairy === 'animal' || x.id === 'ei' || x.id === 'honig') x.animal = true;
  if (LACTOSE_HIGH.includes(x.id) && !x.lactose) x.lactose = 'high';
  if (['parmesan'].includes(x.id)) x.lactose = 'low';
  if (FRUCTOSE_HIGH.includes(x.id)) x.fructose = 'high';
  if (x.meat || x.fish || (x.dairy === 'animal' && x.lactose !== 'low')) x.perishable = true;
  if (x.id === 'nuesse' || x.id === 'mandeln') x.childNote = x.childNote ?? 'ganze Nüsse erst ab 4 Jahren – sonst gemahlen oder als Mus';
  if (['milch', 'joghurt', 'ei', 'kabeljau', 'lachs', 'gouda', 'parmesan', 'huettenkaese', 'skyr', 'magerquark'].includes(x.id) && !x.micro?.includes('iodine'))
    x.micro = [...(x.micro ?? []), 'iodine'];
}
/**
 * Gängige Größen je Einheit (Gramm). Gebinde (Päckchen, Dose, Becher) nur, wenn die Größe im Handel
 * weitgehend einheitlich ist; Küchenmaße (Handvoll, Scheibe, Zweig) sind Richtwerte und gelten als geschätzt.
 */
const UNIT_G: Record<string, Partial<Record<import('./types').Unit, number>>> = {
  backpulver: { Päckchen: 15 },
  vanillezucker: { Päckchen: 8 },
  puddingpulver: { Päckchen: 37 },
  mandarinen_dose: { Dose: 175 },
  tomatendose: { Dose: 400 },
  kichererbsen: { Dose: 240 },
  kidneybohnen: { Dose: 240 },
  mais: { Dose: 140 },
  kokosmilch: { Dose: 400 },
  sahne: { Becher: 200 },
  heidelbeeren: { Handvoll: 40 },
  beeren: { Handvoll: 40 },
  erdbeeren: { Handvoll: 60 },
  weintrauben: { Handvoll: 60 },
  kirschtomate: { Handvoll: 60 },
  spinat: { Handvoll: 25, Blatt: 2 },
  salat: { Handvoll: 25, Blatt: 10 },
  nuesse: { Handvoll: 25 },
  mandeln: { Handvoll: 25 },
  cashew: { Handvoll: 25 },
  erdnuesse: { Handvoll: 25 },
  kuerbiskerne: { Handvoll: 20 },
  sonnenblumenkerne: { Handvoll: 20 },
  edamame: { Handvoll: 40 },
  brot: { Scheibe: 50 },
  vollkornbrot: { Scheibe: 50 },
  brot_gf: { Scheibe: 40 },
  gouda: { Scheibe: 20 },
  putenaufschnitt: { Scheibe: 15 },
  raeucherlachs: { Scheibe: 15 },
  mozzarella: { Scheibe: 25 },
  tomate: { Scheibe: 15 },
  gurke: { Scheibe: 8 },
  zitrone: { Scheibe: 10 },
  petersilie: { Bund: 30, Zweig: 1, Blatt: 0.3, Handvoll: 10 },
  radieschen: { Bund: 150 },
  knoblauch: { Zehe: 4 },
};
for (const [id, units] of Object.entries(UNIT_G)) {
  const x = FOODS.find((y) => y.id === id);
  if (x) x.unitG = { ...x.unitG, ...units };
}
export const FOOD_BY_ID: Record<string, Food> = Object.fromEntries(FOODS.map((x) => [x.id, x]));

export const normalizeName = (s: string) =>
  s
    .toLowerCase()
    .replace(/\(.*?\)/g, ' ')
    .replace(/[^a-zäöüß ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** Findet ein Lebensmittel zu einem frei eingegebenen Zutatennamen. */
export function matchFood(name: string): Food | undefined {
  // „Paprika (Gewürz)“, „Paprikagewürz“: ausdrücklich als Gewürz gekennzeichnet
  if (/\(\s*gewürz\s*\)|\p{L}gewürz\b/iu.test(name)) return FOODS.find((f) => f.id === 'gewuerz');
  // „Schinkenwürfel (veggie)“: pflanzliche Variante steht oft in Klammern – nicht wegfiltern
  const veg = /\b(veggie|vegan|vegetarisch|pflanzlich)/i.test(name) && !/\b(veggie|vegan|vegetarisch|pflanzlich)/i.test(name.replace(/\(.*?\)/g, ''));
  const n = (veg ? 'veggie ' : '') + normalizeName(name);
  if (!n) return undefined;
  // Kennzeichnungen („laktosefrei“, „glutenfreie“, „veganer“) unabhängig von Stellung und Beugung vergleichen
  const claims = nameClaims(name);
  const ck = (Object.keys(claims) as (keyof typeof claims)[]).sort().join('+');
  const bare = stripClaims(normalizeName(name));
  let best: { food: Food; score: number } | undefined;
  for (const food of FOODS) {
    const candidates = [normalizeName(food.name), ...food.aliases.map(normalizeName)];
    // passende Variante bevorzugen („Milch laktosefrei“ ⇒ laktosefreie Milch), widersprüchliche zurückstellen
    const fit = ck ? (Object.keys(claims) as (keyof typeof claims)[]).reduce((a, k) => a + (foodHas(food, k) === true ? 8 : foodHas(food, k) === false ? -8 : 0), 0) : 0;
    for (const c of candidates) {
      if (!c) continue;
      let score = 0;
      if (n === c) score = 100;
      else if (ck && bare && stripClaims(c) === bare && (Object.keys(nameClaims(c)) as string[]).sort().join('+') === ck) score = 95;
      else if (new RegExp(`(^| )${c}( |$)`).test(n)) score = 50 + c.length;
      else if (n.startsWith(c) || n.endsWith(c)) score = 30 + c.length;
      // „Skyr“ ↔ „Skyr natur“: kurzer Name entspricht dem Anfang des Lebensmittelnamens
      else if (n.length >= 4 && c.startsWith(n + ' ')) score = 20 + n.length;
      if (score > 0 && score < 95) score += fit;
      if (score > (best?.score ?? 0)) best = { food, score };
    }
  }
  return best?.food;
}

/** Schlüssel, unter dem gleiche Zutaten zusammengefasst werden. */
export const foodKeyOf = (ing: { foodId?: string; name: string }) =>
  ing.foodId && !FOOD_BY_ID[ing.foodId]?.generic ? ing.foodId + claimKeyPart(extraClaims(FOOD_BY_ID[ing.foodId], ing.name)) : 'name:' + normalizeName(ing.name);

/** Lebensmittel zu einem Schlüssel aus foodKeyOf (auch „feta|lactoseFree“) */
export const foodOfKey = (key: string): Food | undefined => FOOD_BY_ID[key.split('|')[0]];

/** Lebensmittel einer Zutat inklusive der Kennzeichnungen im Namen („Feta laktosefrei“ ⇒ laktosearm, weiter Milch/Histamin wie Feta). */
export const foodOfIng = (ing: { foodId?: string; name?: string }): Food | undefined => claimedVariant(ing.foodId ? FOOD_BY_ID[ing.foodId] : undefined, ing.name);
