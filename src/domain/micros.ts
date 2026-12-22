/**
 * Mikronährstoffe und Zucker je 100 g (essbarer Anteil, Zustand wie im Lebensmittel angegeben).
 *
 * Richtwerte, gerundet, orientiert an Bundeslebensmittelschlüssel (BLS 3.02/4.0) und
 * USDA FoodData Central (SR Legacy). Je Produkt, Sorte und Anreicherung kann der echte Wert
 * abweichen – deshalb gelten alle daraus berechneten Mikronährstoffe als Schätzung.
 *
 * Fehlt ein Lebensmittel hier (z. B. Proteinpulver – je Produkt sehr unterschiedlich), sind seine
 * Werte unbekannt und werden NICHT als 0 gezählt.
 *
 * Reihenfolge: Eisen mg · Magnesium mg · Vitamin C mg · Omega-3 g (ALA+EPA+DHA) · Calcium mg · Zink mg · Zucker g
 */
export type MicroKey = 'iron' | 'magnesium' | 'vitC' | 'omega3' | 'calcium' | 'zinc' | 'sugar';
export const MICRO_KEYS: MicroKey[] = ['iron', 'magnesium', 'vitC', 'omega3', 'calcium', 'zinc', 'sugar'];
export const MICRO_LABEL: Record<MicroKey, string> = {
  iron: 'Eisen',
  magnesium: 'Magnesium',
  vitC: 'Vitamin C',
  omega3: 'Omega-3',
  calcium: 'Calcium',
  zinc: 'Zink',
  sugar: 'Zucker',
};
export const MICRO_UNIT: Record<MicroKey, 'mg' | 'g'> = { iron: 'mg', magnesium: 'mg', vitC: 'mg', omega3: 'g', calcium: 'mg', zinc: 'mg', sugar: 'g' };

/** Referenzwerte für Erwachsene (D-A-CH, gerundet) – nur für die optionale „% vom Tagesbedarf“-Anzeige. */
export const MICRO_REF: Partial<Record<MicroKey, number>> = { iron: 12.5, magnesium: 350, vitC: 105, omega3: 1.5, calcium: 1000, zinc: 9 };

type Row = [fe: number, mg: number, vitC: number, n3: number, ca: number, zn: number, sugar: number];

const T: Record<string, Row> = {
  zucchini: [0.4, 18, 17, 0.01, 16, 0.3, 2.5],
  brokkoli: [0.7, 21, 89, 0.02, 47, 0.4, 1.7],
  blumenkohl: [0.4, 15, 48, 0.01, 22, 0.3, 1.9],
  kuerbis: [0.8, 12, 15, 0, 21, 0.3, 4],
  pastinake: [0.6, 29, 17, 0, 36, 0.6, 4.8],
  fenchel: [0.7, 17, 12, 0, 49, 0.2, 3.9],
  gruenebohnen: [1, 25, 12, 0.04, 37, 0.2, 3.3],
  spinat: [2.7, 79, 28, 0.14, 99, 0.5, 0.4],
  paprika: [0.4, 12, 120, 0, 10, 0.2, 4.2],
  tomate: [0.3, 11, 14, 0, 10, 0.2, 2.6],
  aubergine: [0.2, 14, 2, 0, 9, 0.2, 3.5],
  gurke: [0.2, 13, 3, 0, 16, 0.2, 1.7],
  karotte: [0.3, 12, 6, 0, 33, 0.2, 4.7],
  zwiebel: [0.2, 10, 7, 0, 23, 0.2, 4.2],
  knoblauch: [1.7, 25, 31, 0.02, 181, 1.2, 1],
  champignons: [0.5, 9, 2, 0, 3, 0.5, 2],
  salat: [0.9, 13, 9, 0.06, 36, 0.2, 0.8],
  suesskartoffel: [0.6, 25, 2.4, 0, 30, 0.3, 4.2],
  kartoffel: [0.8, 23, 20, 0.01, 12, 0.3, 0.8],
  sauerkraut: [1.5, 13, 15, 0, 30, 0.2, 1.8],
  avocado: [0.6, 29, 10, 0.11, 12, 0.6, 0.7],
  banane: [0.3, 27, 9, 0.03, 5, 0.2, 12],
  apfel: [0.1, 5, 5, 0.01, 6, 0, 10],
  birne: [0.2, 7, 4, 0, 9, 0.1, 10],
  heidelbeeren: [0.3, 6, 10, 0.06, 6, 0.2, 10],
  erdbeeren: [0.4, 13, 59, 0.07, 16, 0.1, 4.9],
  beeren: [0.6, 15, 25, 0.1, 20, 0.2, 5.5],
  zitrone: [0.6, 8, 53, 0, 26, 0.1, 2.5],
  orange: [0.4, 10, 53, 0.01, 40, 0.1, 8.5],
  petersilie: [6.2, 50, 133, 0.01, 138, 1.1, 0.9],
  datteln: [1, 54, 0, 0, 64, 0.4, 63],
  skyr: [0.1, 11, 0, 0, 100, 0.5, 4],
  magerquark: [0.1, 11, 1, 0, 92, 0.5, 4],
  quark_lf: [0.1, 11, 1, 0, 92, 0.5, 4],
  huettenkaese: [0.1, 8, 0, 0.01, 83, 0.4, 2.7],
  joghurt: [0.1, 12, 1, 0.03, 120, 0.4, 4],
  joghurt_lf: [0.1, 12, 1, 0.03, 120, 0.4, 4],
  sojajoghurt: [0.6, 20, 0, 0.2, 15, 0.3, 1.5],
  milch: [0, 12, 1, 0.01, 120, 0.4, 4.8],
  milch_lf: [0, 12, 1, 0.01, 120, 0.4, 4.8],
  feta: [0.6, 19, 0, 0.27, 490, 2.9, 0.5],
  mozzarella: [0.2, 20, 0, 0.1, 400, 2.9, 1],
  parmesan: [0.8, 44, 0, 0.3, 1180, 2.8, 0.9],
  ei: [1.8, 12, 0, 0.1, 56, 1.3, 0.4],
  hummus: [2.4, 71, 0, 0.1, 38, 1.8, 0.3],
  haehnchen: [0.7, 28, 0, 0.02, 5, 0.8, 0],
  pute: [0.7, 28, 0, 0.02, 10, 1.4, 0],
  rind: [2.3, 22, 0, 0.03, 5, 4.5, 0],
  rinderhack: [2.2, 20, 0, 0.05, 10, 4.8, 0],
  lachs: [0.4, 27, 0, 2.3, 10, 0.4, 0],
  thunfisch: [1.3, 30, 0, 0.3, 10, 0.7, 0],
  raeucherlachs: [0.6, 25, 0, 1.8, 11, 0.3, 0],
  garnelen: [0.5, 37, 0, 0.3, 70, 1.3, 0],
  schwein: [0.9, 25, 0, 0.03, 6, 2.2, 0],
  speck: [0.8, 20, 0, 0.1, 8, 2, 0.5],
  salami: [1.6, 20, 0, 0.3, 15, 3, 1],
  tofu: [2.7, 80, 0, 0.6, 160, 1.6, 0.6],
  tempeh: [2.7, 80, 0, 0.2, 110, 1.1, 0],
  haferflocken: [4.2, 130, 0, 0.1, 50, 3.6, 1],
  haferflocken_gf: [4.2, 130, 0, 0.1, 50, 3.6, 1],
  hirse: [6.9, 120, 0, 0.1, 10, 2.9, 1],
  hirseflocken: [6.9, 120, 0, 0.1, 10, 2.9, 1],
  reis: [0.8, 25, 0, 0.01, 10, 1.1, 0.1],
  quinoa: [4.6, 197, 0, 0.26, 47, 3.1, 0],
  vollkornnudeln: [3.6, 140, 0, 0.03, 40, 3, 3],
  buchweizenmehl: [4.1, 250, 0, 0.08, 40, 3.1, 2.6],
  reismehl: [0.4, 35, 0, 0.02, 10, 0.8, 0.1],
  mehl_gf: [1, 20, 0, 0.02, 20, 0.6, 1],
  dinkelmehl: [2.5, 50, 0, 0.05, 20, 1.5, 0.5],
  weizenmehl: [1.2, 22, 0, 0.02, 15, 0.7, 0.3],
  vollkornbrot: [2.5, 60, 0, 0.05, 40, 1.8, 3],
  kichererbsen: [1.3, 29, 0.5, 0.04, 40, 0.9, 0.3],
  linsen: [7.4, 59, 1.7, 0.1, 48, 3.6, 2],
  kidneybohnen: [1.6, 37, 1, 0.1, 35, 0.6, 1.5],
  mais: [0.5, 20, 5, 0.02, 4, 0.5, 3.5],
  tomatendose: [1, 11, 9, 0, 33, 0.2, 3.5],
  kokosmilch: [1.6, 37, 1, 0, 16, 0.7, 2.5],
  mandeln: [3.7, 270, 0, 0, 270, 3.1, 4.4],
  kuerbiskerne: [8.8, 590, 1.9, 0.1, 46, 7.8, 1.4],
  nuesse: [2.5, 180, 0.5, 1.5, 90, 2.5, 4],
  erdnussmus: [1.9, 170, 0, 0, 50, 2.7, 6],
  chiasamen: [7.7, 335, 1.6, 17.8, 630, 4.6, 0],
  leinsamen: [5.7, 392, 0.6, 22.8, 255, 4.3, 1.5],
  hefeflocken: [5, 60, 0, 0, 30, 8, 0],
  kakao: [13.9, 499, 0, 0, 128, 6.8, 1.8],
  schokolade: [6.3, 176, 0, 0, 62, 2.6, 36],
  vollmilchschokolade: [2.3, 63, 0, 0, 189, 2.3, 52],
  backpulver: [0, 0, 0, 0, 0, 0, 0],
  vanillezucker: [0, 0, 0, 0, 0, 0, 99],
  vanilleextrakt: [0.1, 12, 0, 0, 11, 0.1, 13],
  backaroma: [0, 0, 0, 0, 0, 0, 0],
  olivenoel: [0.6, 0, 0, 0.76, 1, 0, 0],
  tamari: [2.4, 40, 0, 0, 20, 0.4, 1.7],
  essig: [0.2, 1, 0, 0, 6, 0, 0.4],
  wein: [0.5, 12, 0, 0, 8, 0.1, 1],
  ahornsirup: [0.1, 21, 0, 0, 102, 1.5, 60],
  currypaste: [2, 30, 5, 0, 50, 0.5, 5],
  gemuesebruehe: [0.1, 2, 0, 0, 5, 0, 0.5],
  gewuerz: [20, 200, 0, 0, 500, 3, 5],
  mandeldrink: [0.2, 7, 0, 0, 120, 0.1, 0],
  sojadrink: [0.4, 15, 0, 0.15, 13, 0.3, 1],
  hafermilch: [0.2, 5, 0, 0, 10, 0.1, 4],
  wasser: [0, 0, 0, 0, 0, 0, 0],
  edamame: [2.3, 64, 6, 0.36, 63, 1.4, 2],
  sonnenblumenoel: [0, 0, 0, 0.2, 0, 0, 0],
  rapsoel: [0, 0, 0, 9, 0, 0, 0],
  butter: [0, 2, 0, 0.3, 24, 0.1, 0.6],
  gouda: [0.2, 29, 0, 0.3, 700, 3.9, 0],
  frischkaese: [0.1, 9, 0, 0.1, 80, 0.4, 3],
  sahne: [0, 10, 1, 0.3, 80, 0.3, 3],
  sahne_lf: [0, 10, 1, 0.3, 80, 0.3, 3],
  kochcreme: [0.4, 15, 0, 1, 10, 0.2, 1],
  kokosjoghurt: [0.4, 20, 0, 0, 10, 0.2, 2],
  mandeljoghurt: [0.4, 25, 0, 0, 15, 0.3, 2],
  putenaufschnitt: [1, 25, 0, 0.02, 10, 1.5, 1],
  kabeljau: [0.4, 30, 1, 0.2, 16, 0.4, 0],
  erbsen: [1.5, 22, 18, 0.03, 24, 0.7, 5],
  kohlrabi: [0.4, 19, 62, 0, 24, 0, 2.6],
  radieschen: [0.3, 10, 15, 0, 25, 0.3, 1.9],
  weintrauben: [0.4, 7, 4, 0.01, 10, 0.1, 15],
  mandarine: [0.2, 12, 27, 0, 37, 0.1, 10],
  kiwi: [0.3, 17, 93, 0.04, 34, 0.1, 9],
  mango: [0.2, 10, 36, 0.05, 11, 0.1, 13.7],
  melone: [0.2, 10, 15, 0, 9, 0.1, 8],
  aprikose: [0.4, 10, 10, 0, 13, 0.2, 9],
  kirschtomate: [0.3, 11, 20, 0, 10, 0.2, 3],
  brot_gf: [1.5, 20, 0, 0.1, 30, 0.5, 3],
  reiswaffeln: [1.5, 130, 0, 0.02, 10, 2.5, 0.8],
  nudeln_gf: [0.5, 30, 0, 0.02, 5, 0.8, 0.5],
  nudeln: [1.3, 50, 0, 0.03, 20, 1.3, 2.7],
  brot: [1.5, 30, 0, 0.05, 25, 1, 3],
  amaranth: [7.6, 250, 4, 0.04, 160, 2.9, 1.7],
  honig: [0.4, 2, 0.5, 0, 6, 0.2, 82],
  zucker: [0, 0, 0, 0, 1, 0, 100],
  cashew: [6.7, 290, 0.5, 0.06, 37, 5.8, 6],
  erdnuesse: [4.6, 170, 0, 0, 92, 3.3, 4.7],
  sonnenblumenkerne: [5.2, 325, 1.4, 0.07, 78, 5, 2.6],
  sesam: [10, 350, 0, 0.4, 700, 6, 0.4],
  jodsalz: [0, 0, 0, 0, 0, 0, 0],
  kartoffelpueree: [0.4, 20, 10, 0.01, 6, 0.3, 0.8],
  reis_gekocht: [0.2, 12, 0, 0, 3, 0.5, 0.05],
  gemuese_tk: [0.7, 18, 15, 0.03, 30, 0.3, 3],
};

export type Micros = Record<MicroKey, number>;
export const MICRO_ZERO: Micros = { iron: 0, magnesium: 0, vitC: 0, omega3: 0, calcium: 0, zinc: 0, sugar: 0 };

/** Werte je 100 g oder undefined, wenn für das Lebensmittel keine verlässlichen Werte vorliegen. */
export function micros100(foodId?: string): Micros | undefined {
  const r = foodId ? T[foodId] : undefined;
  if (!r) return undefined;
  return { iron: r[0], magnesium: r[1], vitC: r[2], omega3: r[3], calcium: r[4], zinc: r[5], sugar: r[6] };
}

export const hasMicroData = (foodId: string) => !!T[foodId];
