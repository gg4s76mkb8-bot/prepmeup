/**
 * Vollständige Nährwerttabelle eines Rezepts (Detailansicht, aufklappbar „Nährwerte“):
 * Makros, Gemüse/Obst, Mikronährstoffe und gesättigte Fettsäuren, B12, Vitamin D –
 * pro Portion/Stück, für das gesamte Rezept oder pro 100 g (nur bei bekanntem Gesamtgewicht).
 * Unbekannte Werte bleiben `undefined` (nie 0); unvollständige oder geschätzte Summen sind „ca.“.
 */
import { EXTRA_KEYS, ExtraKey, extra100, MICRO_KEYS, MicroKey, micros100 } from './micros';
import { FOOD_BY_ID } from './foods';
import { NutrKey, recipeNutrition } from './nutrition';
import { isBatch, recipeGrams } from './quantity';
import { Recipe } from './types';
import { gramsOf, midAmount, noFixedAmount } from './units';
import { isCake } from './cake';

export type NutrientBasis = 'portion' | 'total' | 'per100';
export type NutrientKey = NutrKey | MicroKey | ExtraKey;

/** Reihenfolge und Beschriftung der Liste */
export const NUTRIENT_ROWS: { key: NutrientKey; label: string; unit: string }[] = [
  { key: 'kcal', label: 'Kalorien', unit: 'kcal' },
  { key: 'protein', label: 'Protein', unit: 'g' },
  { key: 'carbs', label: 'Kohlenhydrate', unit: 'g' },
  { key: 'fat', label: 'Fett', unit: 'g' },
  { key: 'satFat', label: 'davon gesättigte Fettsäuren', unit: 'g' },
  { key: 'sugar', label: 'Zucker', unit: 'g' },
  { key: 'fiber', label: 'Ballaststoffe', unit: 'g' },
  { key: 'veg', label: 'Gemüse', unit: 'g' },
  { key: 'fruit', label: 'Obst', unit: 'g' },
  { key: 'iron', label: 'Eisen', unit: 'mg' },
  { key: 'magnesium', label: 'Magnesium', unit: 'mg' },
  { key: 'calcium', label: 'Calcium', unit: 'mg' },
  { key: 'zinc', label: 'Zink', unit: 'mg' },
  { key: 'vitC', label: 'Vitamin C', unit: 'mg' },
  { key: 'vitD', label: 'Vitamin D', unit: 'µg' },
  { key: 'b12', label: 'Vitamin B12', unit: 'µg' },
  { key: 'omega3', label: 'Omega-3-Fettsäuren', unit: 'g' },
];

export interface NutrientRow {
  key: NutrientKey;
  label: string;
  unit: string;
  /** undefined = keine Daten (nicht 0) */
  value?: number;
  /** geschätzt oder unvollständig ⇒ „ca.“ */
  approx: boolean;
}

export interface NutrientTable {
  rows: NutrientRow[];
  /** mögliche Darstellungen (pro 100 g nur mit vollständigem Gesamtgewicht) */
  bases: NutrientBasis[];
  grams?: number;
  /** Zutaten, für die Werte fehlen */
  gaps: string[];
  /** Werte laut Rezeptvorlage */
  fromSource: NutrKey[];
}

/** Standard: Kuchen pro Stück, Rezeptmengen (Salat, Dip) gesamt, sonst pro Portion */
export const defaultBasis = (r: Recipe): NutrientBasis => (isBatch(r) && !isCake(r) ? 'total' : 'portion');

/**
 * Tabelle für das Rezept, wie es angezeigt wird (Zutaten bereits auf die Portionszahl skaliert,
 * Alternativen angewendet; `servings` = angezeigte Portionen bzw. Stücke).
 */
export function nutrientTable(recipe: Recipe, basis: NutrientBasis): NutrientTable {
  const n = recipeNutrition(recipe);
  const servings = Math.max(1, recipe.servings || 1);
  const empty = recipe.ingredients.length === 0;
  // Mikronährstoffe und Zusatzwerte: je Wert summieren, was bekannt ist; fehlende Daten ⇒ unvollständig
  const sum: Partial<Record<MicroKey | ExtraKey, number>> = {};
  const missing = new Set<MicroKey | ExtraKey>();
  const gaps = new Set<string>();
  for (const ing of recipe.ingredients) {
    const food = ing.foodId ? FOOD_BY_ID[ing.foodId] : undefined;
    const g = ing.amount === undefined ? undefined : gramsOf(midAmount(ing.amount, ing.rangeMin), ing.unit, food, ing.unitSize).grams;
    if (noFixedAmount(ing.unit) || ((food?.kind === 'spice' || food?.id === 'wasser') && (g === undefined || g < 5))) continue;
    const m = micros100(ing.foodId);
    const x = extra100(ing.foodId);
    for (const k of MICRO_KEYS) {
      if (m && g !== undefined) sum[k] = (sum[k] ?? 0) + (m[k] * g) / 100;
      else missing.add(k);
    }
    for (const k of EXTRA_KEYS) {
      if (x?.[k] !== undefined && g !== undefined) sum[k] = (sum[k] ?? 0) + (x[k]! * g) / 100;
      else missing.add(k);
    }
    if (!m || g === undefined) gaps.add(ing.name);
  }
  for (const x of n.missing) gaps.add(x.name);
  const unknown = new Set(n.unknown);
  const g = recipeGrams(recipe);
  const gramsKnown = g.complete && g.grams > 0 && n.missing.length === 0;
  const bases: NutrientBasis[] = [...(isBatch(recipe) && !isCake(recipe) ? [] : (['portion'] as const)), 'total', ...(gramsKnown ? (['per100'] as const) : [])];
  const b: NutrientBasis = bases.includes(basis) ? basis : bases[0];
  const factor = b === 'total' ? 1 : b === 'per100' ? 100 / g.grams : 1 / servings;
  const rows = NUTRIENT_ROWS.map(({ key, label, unit }): NutrientRow => {
    let total: number | undefined;
    let approx: boolean;
    if (key in n.total) {
      const k = key as NutrKey;
      const manual = (k === 'protein' && n.manualProtein) || (k === 'kcal' && recipe.manualPerServing?.kcal !== undefined) || n.fromSource.includes(k);
      // ohne Zutaten nur manuelle Angaben; vollständig unbekannte Werte nicht als 0 zeigen
      total = empty && !manual ? undefined : n.total[k];
      if (unknown.has(k) && !manual && total === 0) total = undefined;
      approx = !manual && (unknown.has(k) || n.provisional || (n.estimated && total !== 0));
    } else {
      const k = key as MicroKey | ExtraKey;
      total = sum[k];
      approx = missing.has(k) || (n.estimated && !!total);
      // nur Zutaten ohne Wert beteiligt (z. B. angereicherter Sojajoghurt ohne B12-Angabe): unbekannt statt „ca. 0“
      if (missing.has(k) && !total) total = undefined;
    }
    return { key, label, unit, value: total === undefined ? undefined : total * factor, approx };
  });
  return { rows, bases, grams: g.complete ? g.grams : undefined, gaps: [...gaps], fromSource: n.fromSource };
}

export const BASIS_LABEL = (b: NutrientBasis, cake: boolean) => (b === 'portion' ? (cake ? 'Pro Stück' : 'Pro Portion') : b === 'total' ? (cake ? 'Ganzer Kuchen' : 'Gesamt') : 'Pro 100 g');
