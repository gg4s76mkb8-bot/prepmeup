/**
 * Ernährungstagebuch und persönlicher Produktkatalog.
 *
 * - Produkte: genau ein Eintrag pro Barcode (bzw. eigener ID ohne Barcode), Nährwerte pro 100 g/ml.
 *   Bestätigte manuelle Korrekturen haben Vorrang vor Datenbankwerten.
 * - Tagebucheinträge speichern Menge und die für diesen Eintrag berechneten Nährwerte (Momentaufnahme).
 *   Spätere Änderungen am Produkt oder Rezept ändern frühere Einträge nicht.
 * - Fehlende Werte sind „unbekannt“ (nicht 0); Summen werden dann als unvollständig gekennzeichnet.
 */
import { cakePieces, isCake } from './cake';
import { recipeNutrition } from './nutrition';
import type { Recipe, Slot } from './types';
import type { MealItem, MealValues } from './mealPhoto';

export type DiaryKey = 'kcal' | 'protein' | 'carbs' | 'fat' | 'fiber';
export const DIARY_KEYS: DiaryKey[] = ['kcal', 'protein', 'carbs', 'fat', 'fiber'];
/** Werte, ohne die eine Tagesbilanz als unvollständig gilt */
export const CORE_KEYS: DiaryKey[] = ['kcal', 'protein', 'carbs', 'fat'];
export const DIARY_LABEL: Record<DiaryKey, string> = { kcal: 'Energie', protein: 'Protein', carbs: 'Kohlenhydrate', fat: 'Fett', fiber: 'Ballaststoffe' };
export const DIARY_UNIT: Record<DiaryKey, string> = { kcal: 'kcal', protein: 'g', carbs: 'g', fat: 'g', fiber: 'g' };

/** Nährwerte; fehlender Schlüssel = unbekannt */
export type DiaryNutr = Partial<Record<DiaryKey, number>>;

export type ProductSource = 'openfoodfacts' | 'manual';
export type BaseUnit = 'g' | 'ml';

export interface Product {
  /** Katalogschlüssel: Barcode (Text, führende Nullen bleiben) oder `own_…` ohne Barcode */
  id: string;
  barcode?: string;
  name: string;
  brand?: string;
  source: ProductSource;
  /** Bezug der Nährwerte: pro 100 g oder 100 ml */
  unit: BaseUnit;
  per100: DiaryNutr;
  /** Packungsgröße in g/ml, falls bekannt */
  packageSize?: number;
  /** Portionsgröße in g/ml, falls bekannt */
  servingSize?: number;
  /** Getränk (für Anzeige/Mengenvorschläge) */
  drink?: boolean;
  /** von der Person bestätigte/korrigierte Felder – haben Vorrang vor Datenbankwerten */
  manual?: (DiaryKey | 'name' | 'brand' | 'packageSize' | 'servingSize')[];
  updatedAt: number;
  lastUsedAt?: number;
}

export type AmountUnit = BaseUnit | 'portion' | 'piece';

export interface DiaryEntry {
  id: string;
  /** Kalendertag JJJJ-MM-TT */
  date: string;
  slot: Slot;
  kind: 'product' | 'recipe' | 'meal';
  label: string;
  /** konsumierte Menge: g/ml bei Produkten, Portionen bzw. Kuchenstücke bei Rezepten, gegessener Anteil (1 = alles) bei Fotomahlzeiten */
  amount: number;
  unit: AmountUnit;
  productId?: string;
  recipeId?: string;
  /** Herkunft aus dem Wochenplan (verhindert doppelte Einträge) */
  plan?: { week: string; entryId: string; family?: boolean };
  /** für diesen Eintrag berechnete Nährwerte */
  nutr: DiaryNutr;
  /** Werte pro Einheit (100 g/ml bzw. 1 Portion/Stück) zum Zeitpunkt der Erfassung – Grundlage beim Bearbeiten */
  basis: DiaryNutr;
  /** Produkte in Portionen: Größe einer Portion in g/ml (basis bleibt pro 100 g/ml) */
  size?: number;
  /** Fotomahlzeit: erkannte und bestätigte Bestandteile, Fotos, Hinweis – Grundlage beim Bearbeiten */
  meal?: { items: MealItem[]; photos?: string[]; note?: string; dish?: string };
  /** weitere Werte (Gemüse, Obst, Mikronährstoffe) für diesen Eintrag – fehlender Schlüssel = unbekannt */
  extra?: MealValues;
  /** weitere Werte der ganzen Mahlzeit (Anteil 1) – Grundlage beim Ändern des Anteils */
  extraBasis?: MealValues;
  /** gelöscht (Löschvermerk): wird nicht mehr angezeigt oder gezählt und kann auf keinem Gerät wieder auftauchen */
  deletedAt?: number;
  createdAt: number;
  updatedAt: number;
}

/** Löschvermerke werden nach dieser Zeit endgültig entfernt (alle Geräte hatten Gelegenheit zum Abgleich) */
export const TOMBSTONE_MS = 60 * 864e5;
export const isLive = (e: DiaryEntry | undefined): e is DiaryEntry => !!e && !e.deletedAt;

/** Eintrag löschen: Löschvermerk statt Entfernen, damit ein anderes Gerät oder ein später ankommender Serverstand ihn nicht zurückbringt */
export const deletedEntry = (e: DiaryEntry, now = Date.now()): DiaryEntry => ({ ...e, deletedAt: now, updatedAt: now });
/** „Rückgängig“: ursprünglicher Eintrag mit allen Werten, neuer Zeitstempel (gewinnt gegen den Löschvermerk) */
export const restoredEntry = (e: DiaryEntry, now = Date.now()): DiaryEntry => {
  const { deletedAt: _d, ...rest } = e;
  return { ...rest, updatedAt: Math.max(now, e.updatedAt + 1) };
};
/** abgelaufene Löschvermerke entfernen */
export function pruneDiary(diary: Record<string, DiaryEntry>, now = Date.now()): Record<string, DiaryEntry> {
  let changed = false;
  const out: Record<string, DiaryEntry> = {};
  for (const [k, e] of Object.entries(diary)) {
    if (e.deletedAt && now - e.deletedAt > TOMBSTONE_MS) changed = true;
    else out[k] = e;
  }
  return changed ? out : diary;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

export function scaleNutr(n: DiaryNutr, factor: number): DiaryNutr {
  const out: DiaryNutr = {};
  for (const k of DIARY_KEYS) if (typeof n[k] === 'number' && isFinite(n[k]!)) out[k] = round1(n[k]! * factor);
  return out;
}

/** Nährwerte eines Produkts für eine Menge in g/ml: Joghurt 10 g Protein/100 g × 150 g = 15 g */
export const productNutr = (p: Pick<Product, 'per100'>, amount: number): DiaryNutr => scaleNutr(p.per100, amount / 100);

/** fehlende Kernwerte eines Produkts */
export const missingKeys = (n: DiaryNutr, keys: DiaryKey[] = CORE_KEYS): DiaryKey[] => keys.filter((k) => typeof n[k] !== 'number');

export const isCompleteProduct = (p: Pick<Product, 'name' | 'per100'>) => !!p.name.trim() && missingKeys(p.per100).length === 0;

/** Nährwerte eines Rezepts pro Portion bzw. pro Kuchenstück (1/12 des Kuchens); unbekannte Werte fehlen */
export function recipeBasis(r: Recipe): DiaryNutr {
  const rn = recipeNutrition(r);
  // Kuchen sind fest auf 12 Stücke normalisiert: 1 Stück = 1/12 der Gesamtnährwerte
  const per = isCake(r) ? scaleAll(rn.total as unknown as Record<string, number>, 1 / cakePieces(r)) : (rn.perServing as unknown as Record<string, number>);
  const m = r.manualPerServing;
  const out: DiaryNutr = {};
  for (const k of DIARY_KEYS) {
    const known = r.ingredients.length ? !rn.unknown.includes(k) : (k === 'protein' && m?.protein !== undefined) || (k === 'kcal' && m?.kcal !== undefined);
    if (known) out[k] = round1(per[k]);
  }
  return out;
}
const scaleAll = (n: Record<string, number>, f: number) => Object.fromEntries(Object.entries(n).map(([k, v]) => [k, v * f])) as Record<string, number>;

export const recipeUnit = (r: Recipe): AmountUnit => (isCake(r) ? 'piece' : 'portion');

/** Rezeptmengen in halben Schritten (auch halbe Kuchenstücke) */
export const amountStep = (unit: AmountUnit) => (unit === 'portion' || unit === 'piece' ? 0.5 : unit === 'ml' ? 50 : 10);

/** gegessener Anteil einer Fotomahlzeit */
export const fmtShare = (s: number) => (s >= 1 ? 'ganze Portion' : s === 0.75 ? '¾ Portion' : s === 0.5 ? '½ Portion' : s === 0.25 ? '¼ Portion' : `${Math.round(s * 100)} % der Portion`);

export function fmtAmount(amount: number, unit: AmountUnit): string {
  const n = String(Math.round(amount * 100) / 100).replace('.', ',');
  const half = amount === 0.5 ? '½' : amount % 1 === 0.5 ? `${Math.floor(amount)}½` : n;
  if (unit === 'portion') return `${half} ${amount <= 1 ? 'Portion' : 'Portionen'}`;
  if (unit === 'piece') return `${half} ${amount <= 1 ? 'Stück' : 'Stücke'}`;
  return `${n} ${unit}`;
}

/** Menge eines Eintrags, bei Produktportionen mit Größe („2 Portionen à 30 g“) */
export function fmtEntryAmount(e: Pick<DiaryEntry, 'kind' | 'amount' | 'unit' | 'size' | 'basis'>, baseUnit: BaseUnit = 'g'): string {
  if (e.kind === 'meal') return fmtShare(e.amount);
  const a = fmtAmount(e.amount, e.unit);
  return e.kind === 'product' && e.unit === 'portion' && e.size ? `${a} à ${String(e.size).replace('.', ',')} ${baseUnit}` : a;
}

/** Faktor auf die Grundlage: g/ml → Menge/100; Produkt in Portionen → Portionen × Portionsgröße/100; Rezept → Portionen/Stücke */
export function entryFactor(e: Pick<DiaryEntry, 'kind' | 'unit' | 'amount' | 'size'>, amount = e.amount, unit = e.unit, size = e.size): number {
  if (unit === 'g' || unit === 'ml') return amount / 100;
  if (e.kind === 'product') return (amount * (size ?? 0)) / 100;
  return amount;
}

/**
 * Eintrag neu berechnen, wenn Menge, Einheit oder Portionsgröße gezielt geändert werden
 * (Grundlage = die beim Eintragen erfassten Werte).
 */
export function withAmount(e: DiaryEntry, amount: number, now = Date.now(), unit: AmountUnit = e.unit, size: number | undefined = e.size): DiaryEntry {
  const next: DiaryEntry = { ...e, amount, unit, nutr: scaleNutr(e.basis, entryFactor(e, amount, unit, size)), updatedAt: now };
  if (e.extraBasis) next.extra = scaleValues(e.extraBasis, entryFactor(e, amount, unit, size));
  if (e.kind === 'product' && unit === 'portion' && size) next.size = size;
  else delete next.size;
  return next;
}

/** Einheiten, zwischen denen ein Eintrag wechseln kann (Rezepte: Portionen bzw. Stücke; Produkte: g/ml oder Portionen) */
export function unitChoices(e: Pick<DiaryEntry, 'kind' | 'unit'>, baseUnit?: BaseUnit): AmountUnit[] {
  if (e.kind === 'recipe' || e.kind === 'meal') return [e.unit];
  const base = baseUnit ?? (e.unit === 'ml' ? 'ml' : 'g');
  return [base, 'portion'];
}

/** Menge beim Einheitenwechsel umrechnen, sodass die gegessene Menge gleich bleibt */
export function convertAmount(amount: number, from: AmountUnit, to: AmountUnit, size?: number): number {
  if (from === to || !size) return amount;
  if ((from === 'g' || from === 'ml') && to === 'portion') return Math.round((amount / size) * 100) / 100;
  if (from === 'portion' && (to === 'g' || to === 'ml')) return Math.round(amount * size * 10) / 10;
  return amount;
}

export function productEntry(p: Product, amount: number, slot: Slot, date: string, id: string, now = Date.now()): DiaryEntry {
  return { id, date, slot, kind: 'product', label: p.brand ? `${p.name}` : p.name, amount, unit: p.unit, productId: p.id, nutr: productNutr(p, amount), basis: { ...p.per100 }, createdAt: now, updatedAt: now };
}

export function recipeEntry(r: Recipe, amount: number, slot: Slot, date: string, id: string, plan?: DiaryEntry['plan'], now = Date.now()): DiaryEntry {
  const basis = recipeBasis(r);
  return { id, date, slot, kind: 'recipe', label: r.title, amount, unit: recipeUnit(r), recipeId: r.id, plan, nutr: scaleNutr(basis, amount), basis, createdAt: now, updatedAt: now };
}

const scaleValues = (v: MealValues, f: number): MealValues => {
  const out: MealValues = {};
  for (const [k, x] of Object.entries(v)) if (typeof x === 'number') out[k as keyof MealValues] = Math.round(x * f * 100) / 100;
  return out;
};

/**
 * Fotomahlzeit als Tagebucheintrag. `full`: Werte der ganzen fotografierten Mahlzeit; `share`: davon gegessen.
 * Protein, Energie, Kohlenhydrate, Fett, Ballaststoffe laufen in die Tagesbilanz, Gemüse/Obst/Mikros in `extra`.
 */
export function mealEntry(
  p: { id: string; date: string; slot: Slot; label: string; share: number; full: MealValues; meal: NonNullable<DiaryEntry['meal']>; plan?: DiaryEntry['plan']; createdAt?: number },
  now = Date.now(),
): DiaryEntry {
  const basis: DiaryNutr = {};
  for (const k of DIARY_KEYS) if (typeof p.full[k] === 'number') basis[k] = p.full[k];
  const extraBasis: MealValues = {};
  for (const [k, v] of Object.entries(p.full)) if (!(DIARY_KEYS as string[]).includes(k) && typeof v === 'number') extraBasis[k as keyof MealValues] = v;
  return {
    id: p.id,
    date: p.date,
    slot: p.slot,
    kind: 'meal',
    label: p.label,
    amount: p.share,
    unit: 'portion',
    plan: p.plan,
    nutr: scaleNutr(basis, p.share),
    basis,
    meal: p.meal,
    extra: scaleValues(extraBasis, p.share),
    extraBasis,
    createdAt: p.createdAt ?? now,
    updatedAt: now,
  };
}

/** feste ID für „Als gegessen eintragen“: ein Planeintrag ergibt höchstens einen Tagebucheintrag */
export const planDiaryId = (week: string, entryId: string) => `plan_${week}_${entryId}`;

export interface DaySum {
  total: Record<DiaryKey, number>;
  /** Werte, die mindestens ein Eintrag nicht liefert – Summe ist dann ein Mindestwert */
  incomplete: DiaryKey[];
  count: number;
}

export function daySum(entries: DiaryEntry[]): DaySum {
  const total = { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 };
  const inc = new Set<DiaryKey>();
  for (const e of entries) {
    for (const k of DIARY_KEYS) {
      const v = e.nutr[k];
      if (typeof v === 'number') total[k] = round1(total[k] + v);
      else inc.add(k);
    }
  }
  return { total, incomplete: DIARY_KEYS.filter((k) => inc.has(k)), count: entries.length };
}

/** Gemüse, Obst und weitere Werte aus Fotomahlzeiten (und anderen Einträgen mit erfassten Zusatzwerten) */
export function extraSum(entries: DiaryEntry[]): { values: MealValues; withExtra: number } {
  const values: MealValues = {};
  let withExtra = 0;
  for (const e of entries) {
    if (!e.extra) continue;
    withExtra++;
    for (const [k, v] of Object.entries(e.extra)) if (typeof v === 'number') values[k as keyof MealValues] = round1((values[k as keyof MealValues] ?? 0) + v);
  }
  return { values, withExtra };
}

export const entriesOn = (diary: Record<string, DiaryEntry>, date: string) =>
  Object.values(diary)
    .filter((e) => e.date === date && !e.deletedAt)
    .sort((a, b) => a.createdAt - b.createdAt);

// ───────────────────────── Produktkatalog ─────────────────────────

/** Barcode bereinigen: nur Ziffern, als Text (führende Nullen bleiben) */
export const cleanBarcode = (s: string) => s.replace(/\D/g, '');
export const validBarcode = (s: string) => /^\d{8}$|^\d{12,14}$/.test(cleanBarcode(s));

/**
 * Produkt in den Katalog übernehmen: ein Eintrag pro ID. Bestätigte manuelle Felder
 * des vorhandenen Eintrags bleiben erhalten, wenn neue Datenbankwerte eintreffen.
 */
export function mergeProduct(existing: Product | undefined, incoming: Product): Product {
  if (!existing || incoming.source === 'manual') {
    return { ...existing, ...incoming, manual: Array.from(new Set([...(existing?.manual ?? []), ...(incoming.manual ?? [])])), lastUsedAt: incoming.lastUsedAt ?? existing?.lastUsedAt };
  }
  const keep = new Set(existing.manual ?? []);
  const per100: DiaryNutr = { ...incoming.per100 };
  for (const k of DIARY_KEYS) if (keep.has(k) && typeof existing.per100[k] === 'number') per100[k] = existing.per100[k];
  return {
    ...incoming,
    name: keep.has('name') ? existing.name : incoming.name,
    brand: keep.has('brand') ? existing.brand : incoming.brand,
    packageSize: keep.has('packageSize') ? existing.packageSize : (incoming.packageSize ?? existing.packageSize),
    servingSize: keep.has('servingSize') ? existing.servingSize : (incoming.servingSize ?? existing.servingSize),
    per100,
    manual: existing.manual,
    source: existing.manual?.length ? 'manual' : incoming.source,
    lastUsedAt: existing.lastUsedAt,
  };
}

/** Welche Felder hat die Person gegenüber dem Datenbanktreffer geändert oder ergänzt? */
export function manualFields(base: Product | undefined, edited: Product): NonNullable<Product['manual']> {
  const out: NonNullable<Product['manual']> = [...(base?.manual ?? [])];
  const push = (k: NonNullable<Product['manual']>[number]) => !out.includes(k) && out.push(k);
  if (!base) return ['name', ...DIARY_KEYS.filter((k) => typeof edited.per100[k] === 'number')];
  if (edited.name !== base.name) push('name');
  if ((edited.brand ?? '') !== (base.brand ?? '')) push('brand');
  if (edited.packageSize !== base.packageSize) push('packageSize');
  if (edited.servingSize !== base.servingSize) push('servingSize');
  for (const k of DIARY_KEYS) if (edited.per100[k] !== base.per100[k]) push(k);
  return out;
}

export const recentProducts = (products: Record<string, Product>, n = 8) =>
  Object.values(products)
    .sort((a, b) => (b.lastUsedAt ?? b.updatedAt) - (a.lastUsedAt ?? a.updatedAt))
    .slice(0, n);

export function searchProducts(products: Record<string, Product>, q: string): Product[] {
  const t = q.trim().toLowerCase();
  if (!t) return recentProducts(products);
  return Object.values(products).filter((p) => `${p.name} ${p.brand ?? ''} ${p.barcode ?? ''}`.toLowerCase().includes(t));
}

// ───────────────────────── Open Food Facts ─────────────────────────

const num = (v: unknown): number | undefined => {
  const n = typeof v === 'string' ? parseFloat(v.replace(',', '.')) : typeof v === 'number' ? v : NaN;
  return isFinite(n) && n >= 0 ? round1(n) : undefined;
};

/** Mengenangabe wie „150 g“, „0,5 l“, „330 ml“ in g/ml */
export function parseQuantity(s: unknown): { value: number; unit: BaseUnit } | undefined {
  if (typeof s !== 'string') return undefined;
  const m = s.replace(',', '.').match(/(\d+(?:\.\d+)?)\s*(kg|g|mg|ml|cl|dl|l)\b/i);
  if (!m) return undefined;
  const v = parseFloat(m[1]);
  const u = m[2].toLowerCase();
  const f: Record<string, [number, BaseUnit]> = { kg: [1000, 'g'], g: [1, 'g'], mg: [0.001, 'g'], l: [1000, 'ml'], dl: [100, 'ml'], cl: [10, 'ml'], ml: [1, 'ml'] };
  return { value: round1(v * f[u][0]), unit: f[u][1] };
}

/** Antwort der Open-Food-Facts-API (v2, Produkt) in ein Katalogprodukt umwandeln */
export function parseOffProduct(json: unknown, barcode: string, now = Date.now()): Product | undefined {
  const j = json as { status?: number; product?: Record<string, unknown> };
  const p = j?.product;
  if (!p || j.status === 0) return undefined;
  const n = (p.nutriments ?? {}) as Record<string, unknown>;
  const kcal = num(n['energy-kcal_100g']) ?? (num(n['energy-kj_100g']) !== undefined ? round1(num(n['energy-kj_100g'])! / 4.184) : undefined);
  const per100: DiaryNutr = {};
  const put = (k: DiaryKey, v: number | undefined) => v !== undefined && (per100[k] = v);
  put('kcal', kcal !== undefined ? Math.round(kcal) : undefined);
  put('protein', num(n.proteins_100g));
  put('carbs', num(n.carbohydrates_100g));
  put('fat', num(n.fat_100g));
  put('fiber', num(n.fiber_100g));
  const qty = parseQuantity(p.quantity);
  const per = String(p.nutrition_data_per ?? '');
  const unit: BaseUnit = per.includes('ml') || p.product_quantity_unit === 'ml' || qty?.unit === 'ml' ? 'ml' : 'g';
  const name = String(p.product_name_de || p.product_name || p.generic_name_de || p.generic_name || '').trim();
  const brand = String(p.brands ?? '').split(',')[0].trim() || undefined;
  const serving = num(p.serving_quantity) ?? parseQuantity(p.serving_size)?.value;
  const pkg = num(p.product_quantity) ?? qty?.value;
  if (!name && !Object.keys(per100).length) return undefined;
  const cats = String(p.categories_tags ?? '');
  return {
    id: barcode,
    barcode,
    name,
    brand,
    source: 'openfoodfacts',
    unit,
    per100,
    packageSize: pkg && pkg > 0 ? pkg : undefined,
    servingSize: serving && serving > 0 ? serving : undefined,
    drink: unit === 'ml' || /beverages|getranke|drinks/.test(cats) || undefined,
    updatedAt: now,
  };
}

export const OFF_FIELDS = 'product_name,product_name_de,generic_name,generic_name_de,brands,nutriments,quantity,product_quantity,product_quantity_unit,serving_size,serving_quantity,nutrition_data_per,categories_tags';
export const offProductUrl = (barcode: string) => `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(barcode)}.json?fields=${OFF_FIELDS}`;
export const offSearchUrl = (q: string) => `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(q)}&search_simple=1&action=process&json=1&page_size=12&fields=code,${OFF_FIELDS}`;

/** Suchtreffer (cgi/search.pl) in Produkte umwandeln */
export function parseOffSearch(json: unknown, now = Date.now()): Product[] {
  const list = ((json as { products?: Record<string, unknown>[] })?.products ?? []) as Record<string, unknown>[];
  return list.flatMap((p) => {
    const code = cleanBarcode(String(p.code ?? ''));
    const prod = code ? parseOffProduct({ status: 1, product: p }, code, now) : undefined;
    return prod && prod.name ? [prod] : [];
  });
}
