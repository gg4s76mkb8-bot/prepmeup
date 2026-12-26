import { FOOD_BY_ID, Food } from './foods';
import { ShopChoice } from './types';

/** Leitungswasser wird nie eingekauft – Mineral-/Flaschenwasser ist ein normaler Artikel */
const BOTTLED = /mineral|sprudel|flasche|tafelwasser|medium|kohlensäure|stilles\s+wasser/i;
export const isTapWater = (ing: { foodId?: string; name: string }) => ing.foodId === 'wasser' && !BOTTLED.test(ing.name);
/** Für den Einkauf: Mineral-/Flaschenwasser ist ein eigener Artikel (nicht „Wasser“ aus der Leitung) */
export const shopIng = <I extends { foodId?: string; name: string }>(ing: I): I => (ing.foodId === 'wasser' && BOTTLED.test(ing.name) ? { ...ing, foodId: undefined } : ing);

/** Voreingestellte Küchenbasics (vom Nutzer änderbar) */
export const DEFAULT_BASICS = new Set(['gewuerz', 'jodsalz', 'senf', 'wasser', 'olivenoel', 'rapsoel', 'essig', 'gemuesebruehe', 'vanilleextrakt', 'backaroma', 'zucker', 'backpulver']);
const BASIC_NAME = /^(?:salz|pfeffer|meersalz|kräutersalz|olivenöl|rapsöl|sonnenblumenöl|pflanzenöl|öl|essig|senf|leitungswasser|wasser)$/i;

/** Vorschläge für „Meine Küchenbasics“ (eine Auswahl kann mehrere Lebensmittel umfassen) */
export const BASIC_SUGGESTIONS: { keys: string[]; name: string }[] = [
  { keys: ['gewuerz', 'jodsalz'], name: 'Salz & Gewürze' },
  { keys: ['olivenoel', 'rapsoel'], name: 'Öl' },
  { keys: ['essig'], name: 'Essig' },
  { keys: ['senf'], name: 'Senf' },
  { keys: ['gemuesebruehe'], name: 'Brühe' },
  { keys: ['weizenmehl'], name: 'Mehl' },
  { keys: ['zucker'], name: 'Zucker' },
  { keys: ['backpulver'], name: 'Backpulver' },
  { keys: ['haferflocken'], name: 'Haferflocken' },
  { keys: ['paniermehl'], name: 'Paniermehl' },
  { keys: ['reis'], name: 'Reis' },
  { keys: ['nudeln'], name: 'Nudeln' },
  { keys: ['honig'], name: 'Honig' },
].filter((s) => s.keys.some((k) => k === 'paniermehl' || !!FOOD_BY_ID[k]));

/** Ist ein Vorschlag aktuell Küchenbasic? */
export const suggestionOn = (sg: { keys: string[]; name: string }, prefs: Record<string, boolean> = {}) =>
  isKitchenBasic(sg.keys[0], FOOD_BY_ID[sg.keys[0]], sg.name, prefs);

/** Ist die Zutat ein Küchenbasic („Das hast du vielleicht zu Hause“)? Eigene Einstellung vor Voreinstellung. */
export function isKitchenBasic(key: string, food: Food | undefined, name: string, prefs: Record<string, boolean> = {}): boolean {
  const n = name.trim().toLowerCase();
  const nameKey = `name:${n}`;
  // Paniermehl wird über Weizenmehl bewertet – als Küchenbasic aber eigenständig
  if (/paniermehl|semmelbrösel/.test(n)) return !!(prefs.paniermehl ?? prefs[nameKey]);
  if (prefs[key] !== undefined) return prefs[key];
  if (prefs[nameKey] !== undefined) return prefs[nameKey];
  if (food && prefs[food.id] !== undefined) return prefs[food.id];
  if (food?.id === 'wasser') return !BOTTLED.test(name);
  if (food && DEFAULT_BASICS.has(food.id)) return true;
  return !food && BASIC_NAME.test(n);
}

/** Wird diese Zutat für diese Quelle eingekauft? */
export function wants(key: string, basic: boolean, choice?: ShopChoice): boolean {
  if (choice?.add?.includes(key)) return true;
  if (choice?.skip?.includes(key)) return false;
  return !basic;
}

