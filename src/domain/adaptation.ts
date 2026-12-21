/**
 * Smart Recipe Adaptation – ein gemeinsames Basisgericht, individuell angepasst.
 *
 * Für jede Person am Tisch wird berechnet:
 *  - Portionsanpassung je Komponente (Protein, Sättigungsbeilage, Gemüse, Rest) statt nur
 *    proportionaler Vergrößerung,
 *  - Zutatenaustausch bei Unverträglichkeiten, Allergien, Präferenzen und Abneigungen,
 *  - Nährstoffergänzung / Beilage, wenn das Mahlzeitenziel deutlich verfehlt wird,
 *  - getrennte Zubereitung inklusive Zeitpunkt, an dem die Portion getrennt wird,
 *  - alternative Zubereitung (z. B. gedünstet statt roh) bei „leicht verdaulich“ oder Kleinkindern.
 * Kinder erhalten altersgerechte Portionen ohne Kalorienziel.
 */
import { convertTo } from './alternatives';
import { FOOD_BY_ID, Food, foodKeyOf } from './foods';
import { Nutr, ZERO, add, recipeNutrition } from './nutrition';
import { DEFAULT_MEAL_SHARES } from './protein';
import { checkIngredient, ingredientFood } from './rules';
import { PersonCheck, Suitability, SUITABILITY_LABEL, applySubstitutions, checkForRules, findSubstitute, worst } from './suitability';
import { DietRules, Ingredient, Recipe, RecipeVariant, Slot, VariantChange } from './types';
import { fmtNum } from './units';
import { LOW_MEAT_KEEP, meatAlternativeFor } from './lowMeat';

/** Eine Person am Tisch (ich, Familienmitglied oder Gast). */
export interface Diner {
  id: string;
  name: string;
  /** undefined = Anforderungen nicht freigegeben/unbekannt */
  rules?: DietRules;
  /** Portionsfaktor relativ zur Rezeptportion (Energie bzw. Alter) */
  portion: number;
  /** Tagesziele (nur Erwachsene mit Freigabe) */
  protein?: number;
  kcal?: number;
  child: boolean;
  age?: number;
  dislikes?: string[];
  likes?: string[];
  easyDigest?: boolean;
  /** „Wenig Fleisch“: fleischreduzierte Variante anbieten */
  lowMeat?: boolean;
  /** Höchstzahl fleischhaltiger Mahlzeiten pro Woche (nur bei „Wenig Fleisch“) */
  meatBudget?: number;
  mealShares?: Record<Slot, number>;
}

export type Component = 'protein' | 'carb' | 'veg' | 'other';
export const COMPONENT_LABEL: Record<Component, string> = {
  protein: 'Proteinkomponente',
  carb: 'Sättigungsbeilage',
  veg: 'Gemüse & Obst',
  other: 'Sonstiges (Öl, Gewürze, Sauce)',
};

export function componentOf(ing: Ingredient): Component {
  const f = ingredientFood(ing);
  if (!f) return 'other';
  if (f.kind === 'protein' || f.kind === 'legume' || (f.kind === 'dairy' && f.protein >= 8)) return 'protein';
  if (f.kind === 'grain') return 'carb';
  if (f.kind === 'veg' || f.kind === 'fruit') return 'veg';
  return 'other';
}

export interface PersonAdaptation {
  diner: Diner;
  check: PersonCheck;
  status: Suitability;
  /** Faktor je Komponente relativ zu EINER Rezeptportion */
  factors: Record<Component, number>;
  changes: VariantChange[];
  /** Zutaten der persönlichen Portion (nach Austausch, Skalierung, Ergänzung) */
  ingredients: Ingredient[];
  nutrition: Nutr;
  /** Ziel für diese Mahlzeit (falls bekannt) */
  mealProteinTarget?: number;
  mealKcalTarget?: number;
  reasons: string[];
  /** Schritt, nach dem die Portion getrennt wird */
  split?: { step: number; text: string };
  /** geschätzte Werte enthalten */
  estimated: boolean;
}

export interface Adaptation {
  recipe: Recipe;
  people: PersonAdaptation[];
  /** Gesamtstatus über alle Personen */
  status: Suitability;
  label: string;
  /** Allergie betroffen → nie „bedenkenlos für alle“ */
  allergyCaution: boolean;
  /** Summe aller Zutaten für Einkauf und Meal Prep */
  totalIngredients: Ingredient[];
  /** gemeinsame Zubereitung */
  steps: string[];
}

const SIDE_FOODS = ['skyr', 'magerquark', 'huettenkaese', 'sojajoghurt', 'edamame', 'kichererbsen', 'ei', 'kuerbiskerne', 'haehnchen', 'tofu'];
const RAW_VEG = ['gurke', 'paprika', 'karotte', 'kohlrabi', 'radieschen', 'salat', 'kirschtomate', 'tomate'];

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const round05 = (v: number) => Math.round(v * 20) / 20;

function mealShare(slot: Slot, shares?: Record<Slot, number>) {
  const s = shares ?? DEFAULT_MEAL_SHARES;
  const sum = Object.values(s).reduce((a, b) => a + b, 0) || 1;
  return s[slot] / sum;
}

/** Nährwerte je Komponente für EINE Rezeptportion. */
function componentNutrition(recipe: Recipe): Record<Component, Nutr> {
  const out: Record<Component, Nutr> = { protein: { ...ZERO }, carb: { ...ZERO }, veg: { ...ZERO }, other: { ...ZERO } };
  for (const ing of recipe.ingredients) {
    const one: Recipe = { ...recipe, ingredients: [ing], manualPerServing: undefined };
    out[componentOf(ing)] = add(out[componentOf(ing)], recipeNutrition(one).perServing);
  }
  return out;
}

/** Bevorzugte Teilungsstelle: vor dem ersten Schritt, der eine getauschte Zutat nennt. */
function splitPoint(recipe: Recipe, names: string[]): { step: number; text: string } | undefined {
  if (!names.length) return undefined;
  const lower = names.map((n) => n.toLowerCase().split(' ')[0]);
  const idx = recipe.steps.findIndex((s) => lower.some((n) => n.length > 2 && s.toLowerCase().includes(n)));
  if (idx >= 0) return { step: idx, text: `Vor Schritt ${idx + 1} eine Portion abnehmen bzw. getrennt weiterführen: ${names.join(', ')} separat zubereiten.` };
  return { step: Math.max(0, recipe.steps.length - 1), text: `Beim Anrichten trennen: ${names.join(', ')} separat zubereiten und erst auf dem Teller kombinieren.` };
}

export function adaptForDiner(recipe: Recipe, diner: Diner, slot: Slot, opts: { dayProteinOther?: number; saved?: RecipeVariant } = {}): PersonAdaptation {
  const reasons: string[] = [];
  const changes: VariantChange[] = [];
  const unknownRules = !diner.rules;
  const rules: DietRules = diner.rules ?? { strictGluten: false, celiac: false, histamine: 'off', noPork: false, preferPlantDairy: false, lowSugar: false, tolerances: {}, blocked: [] };
  const check = checkForRules(recipe, rules);
  let status: Suitability = unknownRules ? 'unknown' : check.status;
  if (unknownRules) reasons.push(`${diner.name} hat keine Ernährungsangaben freigegeben – Verträglichkeit nicht bekannt.`);

  // 1) Austausch / Weglassen
  const subs = [...check.substitutions];
  // Abneigungen (weich): ersetzen, wenn möglich, sonst getrennt anrichten
  for (const ing of recipe.ingredients) {
    const key = foodKeyOf(ing);
    if (!diner.dislikes?.includes(key) || subs.some((s) => s.ingredientId === ing.id)) continue;
    const sub = findSubstitute(ing, rules);
    if (sub) subs.push({ ingredientId: ing.id, from: ing.name, to: sub.to, omit: sub.omit, reason: `${diner.name} mag ${ing.name} nicht`, cls: 'preference' });
    else changes.push({ kind: 'separate', ingredientId: ing.id, name: ing.name, reason: `${diner.name} mag ${ing.name} nicht – Portion ohne ${ing.name} anrichten`, status: 'suggested' });
  }
  for (const s of subs) {
    changes.push(
      s.omit
        ? { kind: 'omit', ingredientId: s.ingredientId, name: s.from, reason: s.reason, status: 'suggested' }
        : { kind: 'swap', ingredientId: s.ingredientId, foodId: s.to!.id, name: s.to!.name, reason: s.reason, status: 'suggested' },
    );
  }

  // gespeicherte Entscheidungen übernehmen (angenommen/abgelehnt/bearbeitet)
  const saved = opts.saved?.changes ?? [];
  const merged = changes.map((c) => {
    const m = saved.find((x) => x.kind === c.kind && x.ingredientId === c.ingredientId);
    return m ? { ...c, ...m } : c;
  });
  for (const m of saved) if (!merged.some((c) => c.kind === m.kind && c.ingredientId === m.ingredientId && c.foodId === m.foodId)) merged.push(m);
  const active = merged.filter((c) => c.status !== 'rejected');
  const rejectedFix = merged.some((c) => c.status === 'rejected' && (c.kind === 'swap' || c.kind === 'omit') && check.substitutions.some((s) => s.ingredientId === c.ingredientId));
  if (rejectedFix) status = worst(status, check.substitutions.some((s) => s.cls === 'allergy' || s.cls === 'medical') ? 'unsuitable' : 'unknown');

  const appliedSubs = check.substitutions
    .concat(subs.filter((s) => !check.substitutions.includes(s)))
    .filter((s) => active.some((c) => (c.kind === 'swap' || c.kind === 'omit') && c.ingredientId === s.ingredientId))
    .map((s) => {
      const edited = active.find((c) => c.kind === 'swap' && c.ingredientId === s.ingredientId);
      return edited?.foodId && FOOD_BY_ID[edited.foodId] ? { ...s, to: FOOD_BY_ID[edited.foodId], omit: false } : s;
    });
  const swapped = applySubstitutions(recipe, appliedSubs);
  // Mengen/Einheit an die Funktion der Ersatzzutat anpassen (z. B. 1 Ei → 10 g Leinsamen + 30 ml Wasser)
  const base: Recipe = {
    ...swapped,
    ingredients: swapped.ingredients.flatMap((i) => {
      const s = appliedSubs.find((x) => x.ingredientId === i.id && x.to);
      const orig = recipe.ingredients.find((x) => x.id === i.id);
      if (!s?.to || !orig) return [i];
      const c = convertTo(orig, s.to.id);
      return [{ ...i, amount: c.amount, unit: c.unit }, ...(c.extra ? [c.extra] : [])];
    }),
  };

  // 2) Portion je Komponente
  const comp = componentNutrition(base);
  const f = diner.portion;
  const factors: Record<Component, number> = { protein: f, carb: f, veg: Math.max(f, diner.child ? f : 1), other: f };
  let mealProteinTarget: number | undefined;
  let mealKcalTarget: number | undefined;
  if (!diner.child && diner.protein) {
    const share = mealShare(slot, diner.mealShares);
    mealProteinTarget = Math.round(diner.protein * share);
    const Pp = comp.protein.protein;
    const Po = comp.carb.protein * factors.carb + comp.veg.protein * factors.veg + comp.other.protein * factors.other;
    if (Pp > 1) factors.protein = round05(clamp((mealProteinTarget - Po) / Pp, f * 0.6, 2.5));
    if (diner.kcal) {
      mealKcalTarget = Math.round(diner.kcal * share);
      const Kc = comp.carb.kcal;
      const rest = comp.protein.kcal * factors.protein + comp.veg.kcal * factors.veg + comp.other.kcal * factors.other;
      if (Kc > 20) factors.carb = round05(clamp((mealKcalTarget - rest) / Kc, f * 0.4, f * 2.2));
    }
  }
  for (const c of ['protein', 'carb'] as Component[]) {
    if (Math.abs(factors[c] - f) / f >= 0.15 && comp[c].kcal > 0) {
      const why =
        c === 'protein'
          ? `für ca. ${mealProteinTarget} g Protein (Ziel dieser Mahlzeit)`
          : `für ca. ${fmtNum(mealKcalTarget ?? 0)} kcal (Energieziel dieser Mahlzeit)`;
      active.push({ kind: 'portion', name: COMPONENT_LABEL[c], factor: factors[c], reason: `${COMPONENT_LABEL[c]} ×${fmtNum(factors[c], 2)} ${why}`, status: 'suggested' });
    }
  }
  if (diner.child) reasons.push(`Altersgerechte Portion (×${fmtNum(f, 2)} einer Erwachsenenportion) – kein Kalorienziel für Kinder.`);

  // 2b) „Wenig Fleisch“: fleischreduzierte Variante – halbe Fleischmenge, fehlendes Protein pflanzlich ergänzen
  const reduce = new Map<string, number>();
  const extra: Ingredient[] = [];
  if (diner.lowMeat) {
    for (const ing of base.ingredients) {
      const fd = ingredientFood(ing);
      if (!fd?.meat || ing.amount === undefined) continue;
      if (merged.some((c) => c.kind === 'reduce' && c.ingredientId === ing.id && c.status === 'rejected')) continue;
      const alt = meatAlternativeFor(ing, rules);
      if (!alt) continue;
      const grams = (ing.amount * factors.protein) / recipe.servings;
      const missingProtein = (grams * (1 - LOW_MEAT_KEEP) * fd.protein) / 100;
      const altGrams = Math.max(25, Math.round(((missingProtein / alt.protein) * 100) / 5) * 5);
      reduce.set(ing.id, LOW_MEAT_KEEP);
      const reason = `Wenig Fleisch: ${ing.name} halbiert, dafür ${fmtNum(altGrams)} g ${alt.name} – gleiches Protein`;
      active.push({ kind: 'reduce', ingredientId: ing.id, name: ing.name, factor: LOW_MEAT_KEEP, reason, status: 'suggested' });
      active.push({ kind: 'add', foodId: alt.id, name: alt.name, amount: altGrams, unit: 'g', reason, status: 'suggested' });
      extra.push({ id: `x_${alt.id}`, name: alt.name, foodId: alt.id, amount: altGrams, unit: 'g' });
    }
  }

  // 3) Persönliche Zutatenliste
  let ingredients: Ingredient[] = base.ingredients.map((i) => ({
    ...i,
    amount: i.amount === undefined ? undefined : Math.round(((i.amount * factors[componentOf(i)] * (reduce.get(i.id) ?? 1)) / recipe.servings) * 10) / 10,
  }));
  ingredients = ingredients.concat(extra);

  // 4) Beilage / Ergänzung bei großer Proteinlücke
  const nut0 = recipeNutrition({ ...base, ingredients, servings: 1, manualPerServing: undefined }).perServing;
  if (mealProteinTarget && mealProteinTarget - nut0.protein > 8) {
    const gap = mealProteinTarget - nut0.protein;
    const side = SIDE_FOODS.map((id) => FOOD_BY_ID[id]).find(
      (fd): fd is Food => !!fd && checkIngredient({ id: 'x', name: fd.name, foodId: fd.id, unit: 'g', amount: 100 }, rules).every((x) => x.level === 'info'),
    );
    if (side) {
      const grams = side.id === 'ei' ? 55 * Math.min(2, Math.ceil(gap / 7)) : Math.min(250, Math.ceil(((gap / side.protein) * 100) / 25) * 25);
      const amount = side.id === 'ei' ? grams / 55 : grams;
      const unit = side.id === 'ei' ? 'Stück' : 'g';
      active.push({ kind: 'side', foodId: side.id, name: side.name, amount, unit, reason: `${fmtNum(gap)} g Protein fehlen zum Mahlzeitenziel – ${fmtNum(amount)} ${unit} ${side.name} als Beilage`, status: 'suggested' });
    }
  }
  for (const c of active) {
    if ((c.kind === 'side' || c.kind === 'add') && c.foodId && c.amount) {
      if (ingredients.some((i) => i.id === `x_${c.foodId}`)) continue;
      const fd = FOOD_BY_ID[c.foodId];
      ingredients = [...ingredients, { id: `x_${c.foodId}`, name: fd?.name ?? c.name ?? c.foodId, foodId: c.foodId, amount: c.amount, unit: c.unit ?? 'g' }];
    }
  }

  // 5) Zubereitungsart
  if (diner.easyDigest || (diner.child && (diner.age ?? 10) < 4)) {
    for (const ing of base.ingredients) {
      const fd = ingredientFood(ing);
      if (fd && RAW_VEG.includes(fd.id) && !/gedünstet|gegart/.test(ing.note ?? '')) {
        active.push({ kind: 'method', ingredientId: ing.id, name: ing.name, reason: `${ing.name} kurz dünsten statt roh – ${diner.child ? 'für Kleinkinder leichter zu kauen' : 'leichter verdaulich'}`, status: 'suggested' });
      }
    }
  }
  if (diner.child) {
    for (const ing of base.ingredients) {
      const fd = ingredientFood(ing);
      if (fd?.childNote && (!fd.minAge || (diner.age ?? 10) < 6)) reasons.push(`${fd.name}: ${fd.childNote}`);
      if (fd?.minAge && (diner.age ?? 10) < fd.minAge) {
        status = worst(status, 'unsuitable');
        reasons.push(`${fd.name} ist erst ab ${fd.minAge} Jahr(en) geeignet.`);
      }
    }
  }

  const nutrition = recipeNutrition({ ...base, ingredients, servings: 1, manualPerServing: undefined });
  const separateNames = active.filter((c) => c.kind === 'swap' || c.kind === 'omit' || c.kind === 'separate').map((c) => c.name ?? '');
  const split = separateNames.length ? splitPoint(recipe, active.filter((c) => c.ingredientId).map((c) => recipe.ingredients.find((i) => i.id === c.ingredientId)?.name ?? '')) : undefined;
  if (split && !active.some((c) => c.kind === 'separate')) active.push({ kind: 'separate', reason: split.text, status: 'suggested' });
  for (const n of check.notes) reasons.push(n);

  return {
    diner,
    check,
    status,
    factors,
    changes: active.concat(merged.filter((c) => c.status === 'rejected')),
    ingredients,
    nutrition: nutrition.perServing,
    mealProteinTarget,
    mealKcalTarget,
    reasons,
    split,
    estimated: nutrition.estimated || nutrition.provisional,
  };
}

export function adaptRecipe(recipe: Recipe, diners: Diner[], slot: Slot, opts: { variants?: RecipeVariant[] } = {}): Adaptation {
  const people = diners.map((d) => adaptForDiner(recipe, d, slot, { saved: opts.variants?.find((v) => v.personId === d.id) ?? recipe.variants?.find((v) => v.personId === d.id) }));
  let status: Suitability = 'suitable';
  for (const p of people) status = worst(status, p.status);
  // Allergie im Rezept betroffen – oder eine Person mit Allergie bzw. medizinischer Ausschlussdiät am Tisch
  // (Zöliakie, Histamin): dann nie pauschal „für alle geeignet“.
  const allergyCaution = people.some((p) => p.check.allergyRelevant);
  const strictAtTable = diners.some((d) => !!d.rules && (!!d.rules.allergies?.length || d.rules.celiac || d.rules.histamine !== 'off'));
  const ok = people.filter((p) => p.status === 'suitable').map((p) => p.diner.name);
  const adapt = people.filter((p) => p.status === 'adapt').map((p) => p.diner.name);
  const no = people.filter((p) => p.status === 'unsuitable').map((p) => p.diner.name);
  const unk = people.filter((p) => p.status === 'unknown').map((p) => p.diner.name);
  let label: string;
  if (people.length === 1) label = SUITABILITY_LABEL[status];
  else if (status === 'suitable' && !allergyCaution && !strictAtTable) label = 'Für alle geeignet';
  else if (status === 'suitable' && !allergyCaution) label = `Nach den Angaben geeignet für ${ok.join(', ')} – Allergien bzw. Unverträglichkeiten bleiben individuell zu beachten`;
  else {
    const parts: string[] = [];
    if (ok.length) parts.push(`geeignet: ${ok.join(', ')}`);
    if (adapt.length) parts.push(`mit Anpassung: ${adapt.join(', ')}`);
    if (unk.length) parts.push(`unklar: ${unk.join(', ')}`);
    if (no.length) parts.push(`nicht geeignet: ${no.join(', ')}`);
    label = parts.join(' · ') + (allergyCaution ? ' · Allergie beachten – nicht bedenkenlos für alle' : '');
  }
  // Summe für Einkauf
  const totals = new Map<string, Ingredient>();
  for (const p of people) {
    for (const ing of p.ingredients) {
      const k = `${foodKeyOf(ing)}|${ing.unit}`;
      const cur = totals.get(k);
      if (cur) totals.set(k, { ...cur, amount: cur.amount === undefined || ing.amount === undefined ? undefined : Math.round((cur.amount + ing.amount) * 10) / 10 });
      else totals.set(k, { ...ing, id: `t_${totals.size}` });
    }
  }
  return { recipe, people, status, label, allergyCaution, totalIngredients: [...totals.values()], steps: recipe.steps };
}

/** Änderungen einer Person als speicherbare Variante (verknüpft mit dem Basisrezept). */
export function variantFrom(a: PersonAdaptation, id: string): RecipeVariant {
  return {
    id,
    personId: a.diner.id,
    label: `Variante für ${a.diner.name}`,
    changes: a.changes.filter((c) => c.kind !== 'portion').map((c) => ({ ...c, status: c.status === 'suggested' ? 'accepted' : c.status })),
    updatedAt: Date.now(),
  };
}

export const CHANGE_LABEL: Record<VariantChange['kind'], string> = {
  swap: 'Austausch',
  add: 'Ergänzung',
  portion: 'Portion',
  side: 'Beilage',
  separate: 'Getrennt zubereiten',
  method: 'Zubereitung',
  omit: 'Weglassen',
  reduce: 'Weniger Fleisch',
};
