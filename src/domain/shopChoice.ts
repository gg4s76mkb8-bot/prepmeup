import { foodKeyOf } from './foods';
import { isKitchenBasic, shopIng, wants } from './kitchenBasics';
export { BASIC_SUGGESTIONS, DEFAULT_BASICS, isKitchenBasic, isTapWater, suggestionOn, wants } from './kitchenBasics';
import { IngredientSource, ShoppingItem, buildShoppingList, requirementsFromSources } from './shopping';
import { Ingredient, PackSize, PantryItem, Recipe, ShopChoice } from './types';
import { fmtAmount, fmtQty, noFixedAmount } from './units';

/**
 * Intelligente Zutatenauswahl: Welche Zutaten eines eingeplanten Rezepts kommen auf die Einkaufsliste?
 *
 * Drei Zustände werden streng unterschieden:
 * - tatsächlich im Vorrat (Vorratsbereich, mit Menge) – zieht der Einkauf ab,
 * - vermutlich zu Hause (Küchenbasics wie Salz, Öl, Senf) – nur auf die Liste, wenn ausdrücklich gewählt;
 *   erzeugt nie einen Vorratsbestand,
 * - noch einzukaufen.
 */

export type ChoiceStatus = 'buy' | 'partial' | 'stock' | 'maybe';

export interface ChoiceRow {
  key: string;
  name: string;
  /** Menge dieses Rezepts (bei teilweisem Vorrat: nur die fehlende Menge) */
  amount: string;
  section: 'need' | 'home';
  status: ChoiceStatus;
  basic: boolean;
  /** im Vorrat vorhanden (Text, z. B. „300 g im Vorrat“) */
  stockText?: string;
  /** Rezepte, die die Zutat brauchen (Wochenauswahl) */
  usedIn: string[];
}

const qtyText = (q: Record<string, number>) =>
  Object.entries(q)
    .filter(([, v]) => v > 1e-6)
    .map(([u, v]) => fmtQty(v, u))
    .join(' + ');

/**
 * Zeilen der Auswahlansicht für Quellen (ein Rezept oder die ganze Woche).
 * `others`: weitere Quellen der Woche – sie teilen sich den Vorrat mit dieser Auswahl.
 */
export function choiceRows(
  sources: IngredientSource[],
  opts: { pantry?: PantryItem[]; packs?: Record<string, PackSize | null>; basics?: Record<string, boolean>; others?: IngredientSource[]; recipes?: Record<string, Recipe> } = {},
): ChoiceRow[] {
  const prefs = opts.basics ?? {};
  // für die Anzeige zählt alles (auch Basics), unabhängig von der bisherigen Auswahl
  const all = sources.map((s) => ({ ...s, shop: undefined, all: true }));
  const reqs = requirementsFromSources(all, { basics: prefs, everything: true });
  // Vorrat: was bleibt nach den übrigen Rezepten der Woche für diese Auswahl übrig?
  const items: ShoppingItem[] = opts.pantry?.length
    ? buildShoppingList(undefined, opts.recipes ?? {}, opts.pantry, opts.packs ?? {}, 1, [...(opts.others ?? []), ...all], { everything: true, basics: prefs })
    : [];
  const ids = new Set(sources.map((s) => s.id));
  const nameOf = new Map<string, string>();
  const ingsOf = new Map<string, Ingredient[]>();
  for (const s of sources)
    for (const i of s.ingredients) {
      const k = foodKeyOf(shopIng(i));
      if (!nameOf.has(k)) nameOf.set(k, i.name);
      ingsOf.set(k, [...(ingsOf.get(k) ?? []), i]);
    }
  const rows: ChoiceRow[] = [];
  for (const r of reqs) {
    const name = nameOf.get(r.key) ?? r.name;
    const basic = isKitchenBasic(r.key, r.food, name, prefs);
    // eine Zutat: Schreibweise des Rezepts („2–3 EL“, „1 Zehe“); mehrere: zusammengeführte Menge
    const one = ingsOf.get(r.key);
    let amount = one?.length === 1 ? (one[0].amount !== undefined && !noFixedAmount(one[0].unit) ? fmtAmount(one[0].amount, one[0].unit, one[0].rangeMin) : '') : qtyText(r.qty);
    let status: ChoiceStatus = basic ? 'maybe' : 'buy';
    let stockText: string | undefined;
    const it = items.find((x) => x.key === r.key);
    const have = it?.lines.reduce((a, l) => a + l.have, 0) ?? 0;
    if (it && have > 1e-6) {
      // Anteil dieser Auswahl am noch fehlenden Bedarf
      const mine: Record<string, number> = {};
      for (const ref of it.sources) if (ids.has(ref.id) && ref.qty) for (const [u, v] of Object.entries(ref.qty)) mine[u] = (mine[u] ?? 0) + v;
      const missing: Record<string, number> = {};
      for (const l of it.lines) missing[l.unit] = Math.min(l.toBuy, mine[l.unit] ?? l.toBuy);
      const left = qtyText(missing);
      stockText = `${qtyText(Object.fromEntries(it.lines.map((l) => [l.unit, l.have])))} im Vorrat`;
      if (!left && !it.amountMissing) status = 'stock';
      else if (!basic) {
        status = 'partial';
        amount = left;
      }
    }
    rows.push({ key: r.key, name, amount, section: status === 'buy' || status === 'partial' ? 'need' : 'home', status, basic, stockText, usedIn: r.usedIn });
  }
  return rows;
}

/** Vorauswahl: reguläre Zutaten an, Basics aus, Vorrätiges aus – bestehende Auswahl hat Vorrang. */
export function initialSelection(rows: ChoiceRow[], choices: (ShopChoice | undefined)[] = []): Set<string> {
  const sel = new Set<string>();
  for (const r of rows) {
    if (r.status === 'stock') continue;
    // bearbeiten: gewählt, wenn mindestens ein eingeplantes Rezept die Zutat einkauft
    if (choices.length ? choices.some((c) => wants(r.key, r.basic, c)) : !r.basic) sel.add(r.key);
  }
  return sel;
}

/** Auswahl für eine Quelle speichern (nur ihre eigenen Zutaten) */
export function choiceFor(ingredients: Ingredient[], rows: ChoiceRow[], selected: Set<string>): ShopChoice {
  const keys = new Set(ingredients.map((i) => foodKeyOf(shopIng(i))));
  const skip: string[] = [];
  const add: string[] = [];
  for (const r of rows) {
    if (!keys.has(r.key) || r.status === 'stock') continue;
    (selected.has(r.key) ? add : skip).push(r.key);
  }
  return { ...(skip.length ? { skip } : {}), ...(add.length ? { add } : {}) };
}

