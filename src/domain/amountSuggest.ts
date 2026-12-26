/**
 * Vorschläge für fehlende Mengen und Einheiten (Import aus Bring!, Links, Screenshots und Editor).
 * Ein Vorschlag ist immer unverbindlich: er wird nie automatisch gespeichert, sondern nur nach „Übernehmen“.
 */
import { FOOD_BY_ID, matchFood } from './foods';
import { UNITS, Unit } from './types';
import { TO_TASTE, parseAmount } from './units';

export interface AmountSuggestion {
  unit: Unit;
  /** nur wenn plausibel – sonst nur die Einheit */
  amount?: number;
  /** passende Einheiten zuerst, danach alle übrigen */
  units: Unit[];
  /** Herkunft: Rezepttext oder Erfahrungswert */
  source: 'text' | 'rule';
  /** „nach Gefühl“ passt (Salz, Pfeffer, Gewürze, Kräuter, Öl) – als zusätzliche Option zum Bestätigen */
  toTaste: boolean;
}

const TO_TASTE_NAME = /salz|pfeffer|gewürz|chili|paprikapulver|kurkuma|kreuzkümmel|zimt|muskat|curry|oregano|thymian|rosmarin|basilikum|petersilie|schnittlauch|dill|koriander|minze|kräuter|kresse|(^|\s|-)öl\b|oel\b|olivenöl|rapsöl|sesamöl|zitronensaft|limettensaft|essig|balsamico|sojasauce|honig|ahornsirup/;
/** „nach Gefühl“ als Mengenvorschlag sinnvoll? (Gewürze, Kräuter, Öl, Würzzutaten) */
export function toTasteFits(ing: { name: string; foodId?: string }): boolean {
  const n = ing.name.toLowerCase();
  const food = (ing.foodId ? FOOD_BY_ID[ing.foodId] : undefined) ?? matchFood(ing.name);
  return TO_TASTE_NAME.test(n) || food?.kind === 'spice' || (food?.kind === 'fat' && /öl|oel/.test(food.name.toLowerCase()));
}

type Rule = { re: RegExp; unit: Unit; amount?: (s: number) => number; prefer: Unit[] };
const half = (s: number) => Math.max(1, Math.round(s / 2));

/** Reihenfolge = Priorität (spezifisch vor allgemein). */
const RULES: Rule[] = [
  { re: /knoblauch/, unit: 'Zehe', amount: half, prefer: ['Zehe', 'Stück', 'TL', 'g'] },
  { re: /frühlingszwiebel|lauchzwiebel/, unit: 'Stück', amount: () => 2, prefer: ['Stück', 'Bund', 'g'] },
  { re: /zwiebel|schalotte/, unit: 'Stück', amount: (s) => Math.max(1, Math.round(s / 3)), prefer: ['Stück', 'g'] },
  { re: /(^|\s)eier?(\s|$)|eigelb|eiweiß/, unit: 'Stück', amount: (s) => Math.max(1, s), prefer: ['Stück', 'g'] },
  { re: /vanille(extrakt|aroma|paste)|aroma\b|bittermandel/, unit: 'TL', amount: () => 1, prefer: ['TL', 'Schuss', 'Tropfen', 'ml'] },
  { re: /vanillezucker|backpulver|trockenhefe|puddingpulver|gelatine/, unit: 'Päckchen', amount: () => 1, prefer: ['Päckchen', 'TL', 'g'] },
  { re: /natron/, unit: 'TL', amount: () => 1, prefer: ['TL', 'Messerspitze', 'g'] },
  { re: /saft|essig|soja(sauce|soße)|worcester/, unit: 'EL', amount: () => 1, prefer: ['EL', 'TL', 'Schuss', 'ml'] },
  { re: /öl$|öl\s|olivenöl|rapsöl|sonnenblumenöl|sesamöl|kokosöl|leinöl/, unit: 'EL', amount: half, prefer: ['EL', 'TL', 'ml', 'Schuss'] },
  { re: /^salz|meersalz|\bsalz\b/, unit: 'Prise', amount: () => 1, prefer: ['Prise', 'nach Gefühl', 'TL', 'Messerspitze'] },
  { re: /pfeffer/, unit: 'Prise', amount: () => 1, prefer: ['Prise', 'nach Gefühl', 'TL', 'Messerspitze'] },
  { re: /muskat/, unit: 'Prise', amount: () => 1, prefer: ['Prise', 'Messerspitze', 'TL'] },
  { re: /thymian|rosmarin/, unit: 'Zweig', amount: () => 2, prefer: ['Zweig', 'TL', 'Bund', 'g'] },
  { re: /petersilie|schnittlauch|dill|koriander(grün|blätter)?$|basilikum|minze|kerbel/, unit: 'Bund', amount: () => 0.5, prefer: ['Bund', 'Handvoll', 'EL', 'Zweig', 'g'] },
  { re: /zimt|paprika(pulver|edelsüß)|kurkuma|kreuzkümmel|kumin|curry|chili(pulver|flocken)|ingwerpulver|oregano|majoran|garam/, unit: 'TL', amount: () => 1, prefer: ['TL', 'Prise', 'Messerspitze', 'EL'] },
  { re: /honig|ahornsirup|agaven|dattelsirup|sirup/, unit: 'EL', amount: () => 1, prefer: ['EL', 'TL', 'g'] },
  { re: /zitrone|limette|orange/, unit: 'Stück', amount: () => 1, prefer: ['Stück', 'EL', 'ml'] },
  { re: /milch|drink|sahne|brühe|fond|wasser|kokosmilch/, unit: 'ml', prefer: ['ml', 'l', 'EL', 'Becher'] },
  { re: /\breis\b|nudeln|pasta|spaghetti|quinoa|couscous|bulgur|hirse/, unit: 'g', amount: (s) => s * 70, prefer: ['g', 'kg', 'Packung'] },
  { re: /haferflocken|porridge/, unit: 'g', amount: (s) => s * 50, prefer: ['g', 'EL'] },
  { re: /mehl|zucker|stärke|kakao|grieß|mandeln|nüsse|kerne|butter|margarine|käse|quark|joghurt|skyr/, unit: 'g', prefer: ['g', 'kg', 'EL', 'TL', 'Becher', 'Päckchen'] },
];

const WORD_NUM: Record<string, number> = { eine: 1, einen: 1, ein: 1, zwei: 2, drei: 3, vier: 4, fünf: 5, sechs: 6, halbe: 0.5, halben: 0.5 };
const TEXT_UNIT: [RegExp, Unit][] = [
  [/^g(ramm)?$/i, 'g'],
  [/^kg$/i, 'kg'],
  [/^ml$/i, 'ml'],
  [/^l(iter)?$/i, 'l'],
  [/^el$/i, 'EL'],
  [/^tl$/i, 'TL'],
  [/^(zehen?|knoblauchzehen?)$/i, 'Zehe'],
  [/^prisen?$/i, 'Prise'],
  [/^(stück|stk)$/i, 'Stück'],
  [/^bund$/i, 'Bund'],
];

/** Menge aus dem Rezepttext, z. B. „2 Knoblauchzehen fein hacken“ oder „200 ml Milch zugeben“. */
function fromText(name: string, text: string | undefined): { amount: number; unit?: Unit } | undefined {
  if (!text) return;
  const stem = name.toLowerCase().split(/[\s,(]/)[0].replace(/(en|n|e|s)$/, '');
  if (stem.length < 3) return;
  const esc = stem.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(\\d+(?:[.,]\\d+)?|½|¼|eine[n]?|ein|zwei|drei|vier|fünf|sechs|halben?)\\s*([a-zäöü]+)?\\s+(?:[a-zäöüß-]+\\s+)?([a-zäöüß-]*${esc}[a-zäöüß-]*)`, 'i');
  const m = text.toLowerCase().match(re);
  if (!m) {
    // „2 Knoblauchzehen“: Zahl direkt vor einem Wort, das den Namen enthält
    return;
  }
  const amount = WORD_NUM[m[1]] ?? parseAmount(m[1].replace(',', '.'));
  if (amount === undefined || !(amount > 0)) return;
  let unit = m[2] ? TEXT_UNIT.find(([r]) => r.test(m[2]!))?.[1] : undefined;
  if (!unit && /zehe/.test(m[3])) unit = 'Zehe';
  return { amount, unit };
}

/** Vorschlag für eine Zutat ohne Menge – berücksichtigt Zutat, Portionen und Rezepttext. */
export function suggestAmount(ing: { name: string; foodId?: string }, ctx: { servings?: number; text?: string } = {}): AmountSuggestion {
  const s = Math.max(1, Math.round(ctx.servings ?? 4));
  const n = ing.name.toLowerCase().trim();
  const food = (ing.foodId ? FOOD_BY_ID[ing.foodId] : undefined) ?? matchFood(ing.name);
  const rule = RULES.find((r) => r.re.test(n));
  let unit: Unit;
  let prefer: Unit[];
  let amount: number | undefined;
  if (rule) {
    unit = rule.unit;
    prefer = rule.prefer;
    amount = rule.amount?.(s);
  } else if (food?.kind === 'spice') {
    unit = 'TL';
    prefer = ['TL', 'Prise', 'nach Gefühl', 'Messerspitze'];
    amount = 1;
  } else if (food?.pieceG) {
    unit = 'Stück';
    prefer = ['Stück', 'g'];
  } else if (food?.density) {
    unit = 'ml';
    prefer = ['ml', 'l', 'EL', 'TL'];
  } else {
    unit = 'g';
    prefer = ['g', 'Stück', 'EL', 'TL'];
  }
  const t = fromText(ing.name, ctx.text);
  let source: AmountSuggestion['source'] = 'rule';
  if (t && (!t.unit || prefer.includes(t.unit) || t.unit === unit)) {
    amount = t.amount;
    if (t.unit) unit = t.unit;
    source = 'text';
  }
  const toTaste = toTasteFits(ing);
  // „nach Gefühl“ bei passenden Zutaten unter den ersten Einheiten anbieten (nie automatisch gewählt)
  if (toTaste && !prefer.includes(TO_TASTE)) prefer = [...prefer.slice(0, 3), TO_TASTE, ...prefer.slice(3)];
  const units = [...new Set<Unit>([unit, ...prefer, ...UNITS])];
  return { unit, amount, units, source, toTaste };
}

/** Passende Einheiten zuerst (für die Auswahl), danach alle übrigen. */
export const preferredUnits = (name: string, foodId?: string): Unit[] => suggestAmount({ name, foodId }).units.slice(0, 5);
