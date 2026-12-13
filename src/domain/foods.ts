/**
 * Nährwerttabelle von Prepmeup.
 *
 * Quelle: gerundete Durchschnittswerte je 100 g essbarem Anteil, angelehnt an den
 * Bundeslebensmittelschlüssel (BLS, Max Rubner-Institut) und die USDA FoodData Central.
 * Es handelt sich um Richtwerte. Abweichungen je nach Produkt sind normal –
 * deshalb lassen sich Protein und kcal pro Zutat manuell korrigieren (z. B. von der Verpackung).
 */
export const NUTRITION_SOURCE =
  'Gerundete Richtwerte je 100 g, angelehnt an den Bundeslebensmittelschlüssel (BLS, Max Rubner-Institut) und USDA FoodData Central. Produktangaben können abweichen.';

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
  'Sonstiges',
] as const;
export type Aisle = (typeof AISLES)[number];

export interface Food {
  id: string;
  name: string;
  aliases: string[];
  aisle: Aisle;
  kind: FoodKind;
  protein: number; // g / 100 g
  kcal: number; // kcal / 100 g
  /** Gewicht eines Stücks (essbarer Anteil) in g – erlaubt Stück ↔ g */
  pieceG?: number;
  /** g pro ml – nur hinterlegt, wo sinnvoll; sonst wird 1 g/ml geschätzt */
  density?: number;
  /** übliche Packungsgröße als Vorschlag */
  pack?: { amount: number; unit: 'g' | 'ml' | 'Stück' };
  /** Sammelbegriff (z. B. Gewürze, Öle): Nährwert gilt für alle, in der Einkaufsliste bleibt der Name getrennt */
  generic?: boolean;
}

const f = (
  id: string,
  name: string,
  aisle: Aisle,
  kind: FoodKind,
  protein: number,
  kcal: number,
  extra: Partial<Food> = {},
): Food => ({ id, name, aliases: [], aisle, kind, protein, kcal, ...extra });

export const FOODS: Food[] = [
  // Obst & Gemüse
  f('zucchini', 'Zucchini', 'Obst & Gemüse', 'veg', 1.6, 19, { pieceG: 250, aliases: ['zucchinis'] }),
  f('brokkoli', 'Brokkoli', 'Obst & Gemüse', 'veg', 3.5, 34, { pieceG: 400, aliases: ['broccoli', 'brokkoliröschen'] }),
  f('spinat', 'Spinat', 'Obst & Gemüse', 'veg', 2.7, 23, { aliases: ['babyspinat', 'blattspinat', 'spinach'], pack: { amount: 250, unit: 'g' } }),
  f('paprika', 'Paprika', 'Obst & Gemüse', 'veg', 1.0, 30, { pieceG: 150, aliases: ['paprikaschote', 'rote paprika', 'gelbe paprika', 'bell pepper'] }),
  f('tomate', 'Tomaten', 'Obst & Gemüse', 'veg', 1.0, 18, { pieceG: 100, aliases: ['tomate', 'kirschtomaten', 'cherrytomaten', 'tomatoes', 'cocktailtomaten'] }),
  f('gurke', 'Gurke', 'Obst & Gemüse', 'veg', 0.6, 13, { pieceG: 400, aliases: ['salatgurke', 'cucumber'] }),
  f('karotte', 'Karotten', 'Obst & Gemüse', 'veg', 0.9, 36, { pieceG: 80, aliases: ['karotte', 'möhre', 'möhren', 'carrot', 'carrots'] }),
  f('zwiebel', 'Zwiebel', 'Obst & Gemüse', 'veg', 1.2, 40, { pieceG: 80, aliases: ['zwiebeln', 'rote zwiebel', 'onion'] }),
  f('knoblauch', 'Knoblauch', 'Obst & Gemüse', 'spice', 6.4, 140, { pieceG: 4, aliases: ['knoblauchzehe', 'knoblauchzehen', 'garlic'] }),
  f('champignons', 'Champignons', 'Obst & Gemüse', 'veg', 3.1, 22, { aliases: ['pilze', 'champignon', 'mushrooms'], pack: { amount: 250, unit: 'g' } }),
  f('salat', 'Blattsalat', 'Obst & Gemüse', 'veg', 1.3, 15, { generic: true, aliases: ['rucola', 'feldsalat', 'salat', 'kopfsalat'] }),
  f('suesskartoffel', 'Süßkartoffel', 'Obst & Gemüse', 'veg', 1.6, 86, { pieceG: 300, aliases: ['süßkartoffeln', 'sweet potato'] }),
  f('kartoffel', 'Kartoffeln', 'Obst & Gemüse', 'other', 2.0, 75, { pieceG: 100, aliases: ['kartoffel'] }),
  f('avocado', 'Avocado', 'Obst & Gemüse', 'fruit', 2.0, 160, { pieceG: 150, aliases: ['avocados'] }),
  f('banane', 'Banane', 'Obst & Gemüse', 'fruit', 1.1, 93, { pieceG: 120, aliases: ['bananen', 'banana'] }),
  f('apfel', 'Apfel', 'Obst & Gemüse', 'fruit', 0.3, 54, { pieceG: 150, aliases: ['äpfel', 'apple'] }),
  f('zitrone', 'Zitrone', 'Obst & Gemüse', 'other', 0.4, 35, { generic: true, pieceG: 60, aliases: ['zitronensaft', 'limette', 'lemon'] }),
  f('petersilie', 'Kräuter (frisch)', 'Obst & Gemüse', 'spice', 3, 40, { generic: true, aliases: ['petersilie', 'schnittlauch', 'koriander', 'basilikum', 'dill', 'minze'] }),
  f('datteln', 'Datteln', 'Obst & Gemüse', 'fruit', 2.0, 280, { pieceG: 8, aliases: ['dattel', 'medjool datteln'] }),
  // Kühlregal
  f('skyr', 'Skyr natur', 'Kühlregal & Milchprodukte', 'dairy', 11, 63, { pack: { amount: 500, unit: 'g' } }),
  f('magerquark', 'Magerquark', 'Kühlregal & Milchprodukte', 'dairy', 12, 67, { aliases: ['quark'], pack: { amount: 500, unit: 'g' } }),
  f('huettenkaese', 'Hüttenkäse', 'Kühlregal & Milchprodukte', 'dairy', 12, 100, { aliases: ['körniger frischkäse', 'cottage cheese'], pack: { amount: 200, unit: 'g' } }),
  f('joghurt', 'Naturjoghurt 3,5 %', 'Kühlregal & Milchprodukte', 'dairy', 3.8, 66, { generic: true, aliases: ['joghurt', 'naturjoghurt', 'griechischer joghurt'], pack: { amount: 500, unit: 'g' } }),
  f('sojajoghurt', 'Sojajoghurt natur', 'Kühlregal & Milchprodukte', 'dairy', 4.0, 50, { aliases: ['soja joghurt', 'pflanzenjoghurt', 'veganer joghurt'], pack: { amount: 500, unit: 'g' } }),
  f('milch', 'Milch 1,5 %', 'Kühlregal & Milchprodukte', 'dairy', 3.4, 47, { density: 1.03, aliases: ['milch', 'fettarme milch'], pack: { amount: 1000, unit: 'ml' } }),
  f('feta', 'Feta', 'Kühlregal & Milchprodukte', 'dairy', 17, 265, { aliases: ['schafskäse', 'hirtenkäse'], pack: { amount: 200, unit: 'g' } }),
  f('mozzarella', 'Mozzarella', 'Kühlregal & Milchprodukte', 'dairy', 18, 250, { pack: { amount: 125, unit: 'g' } }),
  f('parmesan', 'Parmesan', 'Kühlregal & Milchprodukte', 'dairy', 33, 400, { aliases: ['hartkäse', 'grana padano'] }),
  f('ei', 'Eier', 'Kühlregal & Milchprodukte', 'protein', 12.5, 145, { pieceG: 55, aliases: ['ei', 'eier', 'egg', 'eggs'], pack: { amount: 10, unit: 'Stück' } }),
  f('hummus', 'Hummus', 'Kühlregal & Milchprodukte', 'legume', 7.5, 260, { pack: { amount: 200, unit: 'g' } }),
  // Fleisch & Fisch
  f('haehnchen', 'Hähnchenbrust', 'Fleisch & Fisch', 'protein', 23, 105, { aliases: ['hähnchen', 'hühnchen', 'hähnchenbrustfilet', 'chicken'], pack: { amount: 400, unit: 'g' } }),
  f('pute', 'Putenbrust', 'Fleisch & Fisch', 'protein', 24, 105, { aliases: ['pute', 'putenbrustfilet', 'putenfleisch'], pack: { amount: 400, unit: 'g' } }),
  f('rinderhack', 'Rinderhack (mager)', 'Fleisch & Fisch', 'protein', 21, 135, { aliases: ['rinderhackfleisch', 'hackfleisch', 'hack'], pack: { amount: 500, unit: 'g' } }),
  f('lachs', 'Lachsfilet', 'Fleisch & Fisch', 'protein', 20, 200, { aliases: ['lachs', 'salmon'], pieceG: 125, pack: { amount: 250, unit: 'g' } }),
  f('thunfisch', 'Thunfisch (Dose, abgetropft)', 'Konserven & Hülsenfrüchte', 'protein', 26, 115, { aliases: ['thunfisch', 'tuna'], pack: { amount: 150, unit: 'g' } }),
  f('garnelen', 'Garnelen', 'Tiefkühl', 'protein', 19, 85, { aliases: ['shrimps', 'crevetten'], pack: { amount: 250, unit: 'g' } }),
  // Tofu & Alternativen
  f('tofu', 'Tofu natur', 'Tofu & Alternativen', 'protein', 14, 125, { aliases: ['naturtofu', 'räuchertofu', 'tofu'], pack: { amount: 200, unit: 'g' } }),
  f('tempeh', 'Tempeh', 'Tofu & Alternativen', 'protein', 19, 190, { pack: { amount: 200, unit: 'g' } }),
  // Getreide
  f('haferflocken', 'Haferflocken', 'Brot, Getreide & Nudeln', 'grain', 13.5, 370, { aliases: ['hafer', 'oats', 'zarte haferflocken'], pack: { amount: 500, unit: 'g' } }),
  f('reis', 'Reis (roh)', 'Brot, Getreide & Nudeln', 'grain', 7, 350, { aliases: ['reis', 'basmatireis', 'jasminreis', 'rice'], pack: { amount: 500, unit: 'g' } }),
  f('quinoa', 'Quinoa (roh)', 'Brot, Getreide & Nudeln', 'grain', 14, 360, { aliases: ['quinoa'], pack: { amount: 500, unit: 'g' } }),
  f('vollkornnudeln', 'Vollkornnudeln (roh)', 'Brot, Getreide & Nudeln', 'grain', 13, 350, { aliases: ['nudeln', 'pasta', 'spaghetti', 'penne'], pack: { amount: 500, unit: 'g' } }),
  f('buchweizenmehl', 'Buchweizenmehl', 'Nüsse, Samen & Backen', 'grain', 12.5, 340, { aliases: ['buchweizen'], pack: { amount: 500, unit: 'g' } }),
  f('vollkornbrot', 'Vollkornbrot', 'Brot, Getreide & Nudeln', 'grain', 7.5, 220, { pieceG: 50, aliases: ['brot', 'brotscheibe'] }),
  // Konserven & Hülsenfrüchte
  f('kichererbsen', 'Kichererbsen (Dose, abgetropft)', 'Konserven & Hülsenfrüchte', 'legume', 7, 120, { aliases: ['kichererbsen', 'chickpeas'], pack: { amount: 240, unit: 'g' } }),
  f('linsen', 'Rote Linsen (trocken)', 'Konserven & Hülsenfrüchte', 'legume', 24, 330, { aliases: ['rote linsen', 'linsen', 'lentils'], pack: { amount: 500, unit: 'g' } }),
  f('kidneybohnen', 'Kidneybohnen (Dose, abgetropft)', 'Konserven & Hülsenfrüchte', 'legume', 8, 110, { generic: true, aliases: ['kidneybohnen', 'bohnen', 'schwarze bohnen'], pack: { amount: 240, unit: 'g' } }),
  f('mais', 'Mais (Dose, abgetropft)', 'Konserven & Hülsenfrüchte', 'veg', 3, 85, { aliases: ['mais', 'corn'], pack: { amount: 140, unit: 'g' } }),
  f('tomatendose', 'Gehackte Tomaten (Dose)', 'Konserven & Hülsenfrüchte', 'veg', 1.2, 25, { aliases: ['gehackte tomaten', 'passierte tomaten', 'tomaten aus der dose', 'stückige tomaten'], pack: { amount: 400, unit: 'g' } }),
  f('kokosmilch', 'Kokosmilch', 'Konserven & Hülsenfrüchte', 'fat', 2, 180, { aliases: ['kokosnussmilch', 'coconut milk'], pack: { amount: 400, unit: 'ml' } }),
  // Nüsse, Samen
  f('mandeln', 'Mandeln', 'Nüsse, Samen & Backen', 'fat', 21, 580, { aliases: ['mandel', 'almonds'], pack: { amount: 200, unit: 'g' } }),
  f('nuesse', 'Nüsse gemischt', 'Nüsse, Samen & Backen', 'fat', 18, 620, { generic: true, aliases: ['walnüsse', 'nüsse', 'cashews', 'cashewkerne'] }),
  f('erdnussmus', 'Erdnussmus', 'Nüsse, Samen & Backen', 'fat', 25, 600, { aliases: ['erdnussbutter', 'peanut butter'], pack: { amount: 350, unit: 'g' } }),
  f('chiasamen', 'Chiasamen', 'Nüsse, Samen & Backen', 'fat', 17, 490, { aliases: ['chia', 'chia samen'] }),
  f('leinsamen', 'Leinsamen (geschrotet)', 'Nüsse, Samen & Backen', 'fat', 18, 500, { aliases: ['leinsamen', 'geschrotete leinsamen'] }),
  f('hefeflocken', 'Hefeflocken', 'Nüsse, Samen & Backen', 'other', 50, 370, { aliases: ['nutritional yeast'] }),
  f('proteinpulver', 'Proteinpulver (Erbse, vegan)', 'Nüsse, Samen & Backen', 'protein', 78, 380, { aliases: ['proteinpulver', 'eiweißpulver', 'protein powder'] }),
  // Öle, Saucen, Gewürze
  f('olivenoel', 'Olivenöl', 'Öle, Saucen & Gewürze', 'fat', 0, 880, { generic: true, density: 0.92, aliases: ['olivenöl', 'öl', 'rapsöl', 'kokosöl', 'olive oil'] }),
  f('tamari', 'Tamari (glutenfreie Sojasauce)', 'Öle, Saucen & Gewürze', 'other', 10, 70, { density: 1.1, aliases: ['tamari', 'sojasauce', 'sojasoße', 'soy sauce'] }),
  f('ahornsirup', 'Ahornsirup', 'Öle, Saucen & Gewürze', 'other', 0, 260, { generic: true, density: 1.3, aliases: ['ahornsirup', 'agavendicksaft', 'honig', 'maple syrup'] }),
  f('currypaste', 'Currypaste', 'Öle, Saucen & Gewürze', 'other', 2, 120, { generic: true, aliases: ['rote currypaste', 'grüne currypaste'] }),
  f('gemuesebruehe', 'Gemüsebrühe', 'Öle, Saucen & Gewürze', 'spice', 0, 5, { aliases: ['brühe', 'gemüsebrühe'] }),
  f('gewuerz', 'Gewürze', 'Öle, Saucen & Gewürze', 'spice', 0, 0, { generic: true, 
    aliases: ['salz', 'pfeffer', 'kurkuma', 'zimt', 'currypulver', 'paprikapulver', 'kreuzkümmel', 'chili', 'chiliflocken', 'kala namak', 'backpulver', 'oregano', 'vanille', 'muskat', 'meersalz', 'salt', 'pepper'],
  }),
  // Getränke
  f('sojadrink', 'Sojadrink', 'Getränke & Pflanzendrinks', 'dairy', 3.3, 40, { density: 1.03, aliases: ['sojamilch', 'soja drink', 'pflanzenmilch', 'soy milk'], pack: { amount: 1000, unit: 'ml' } }),
  f('hafermilch', 'Haferdrink', 'Getränke & Pflanzendrinks', 'dairy', 0.7, 45, { density: 1.03, aliases: ['hafermilch', 'oat milk'], pack: { amount: 1000, unit: 'ml' } }),
  f('wasser', 'Wasser', 'Getränke & Pflanzendrinks', 'spice', 0, 0, { aliases: ['wasser', 'water'] }),
  // Tiefkühl
  f('beeren', 'Beerenmix (TK)', 'Tiefkühl', 'fruit', 1.0, 45, { aliases: ['beeren', 'heidelbeeren', 'himbeeren', 'erdbeeren', 'blaubeeren', 'berries'], pack: { amount: 300, unit: 'g' } }),
  f('edamame', 'Edamame (TK, geschält)', 'Tiefkühl', 'legume', 11, 120, { aliases: ['edamame', 'sojabohnen'], pack: { amount: 400, unit: 'g' } }),
];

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
  const n = normalizeName(name);
  if (!n) return undefined;
  let best: { food: Food; score: number } | undefined;
  for (const food of FOODS) {
    const candidates = [normalizeName(food.name), ...food.aliases.map(normalizeName)];
    for (const c of candidates) {
      if (!c) continue;
      let score = 0;
      if (n === c) score = 100;
      else if (new RegExp(`(^| )${c}( |$)`).test(n)) score = 50 + c.length;
      else if (n.startsWith(c) || n.endsWith(c)) score = 30 + c.length;
      if (score > (best?.score ?? 0)) best = { food, score };
    }
  }
  return best?.food;
}

/** Schlüssel, unter dem gleiche Zutaten zusammengefasst werden. */
export const foodKeyOf = (ing: { foodId?: string; name: string }) =>
  ing.foodId && !FOOD_BY_ID[ing.foodId]?.generic ? ing.foodId : 'name:' + normalizeName(ing.name);
