/**
 * Zutatenalternativen dauerhaft übernehmen – das Original bleibt im Hintergrund erhalten.
 *
 * Die gewählte Fassung ersetzt Zutaten und Schritte des Rezepts direkt, damit Nährwerte, Badges,
 * Hinweise, Einkaufsliste, Wochenplan und Meal Prep automatisch die Alternative verwenden.
 * Jederzeit kann je Zutat zum Original zurückgewechselt werden.
 */
import { AltOption, AltSuggestion, applyAlternatives, candidatesFor, convertTo } from './alternatives';
import { classifyRecipe, recheckOverrides } from './classify';
import { FOOD_BY_ID } from './foods';
import { Issue, checkIngredient, ingredientFood } from './rules';
import { DietRules, Ingredient, Recipe } from './types';
import { altSourceKey, ownAltsFor, ownVersion } from './ownAlts';

export type DietProp = 'vegan' | 'glutenfrei' | 'glutenhaltig' | 'laktosefrei' | 'mit Laktose';
type Dim = 'vegan' | 'gluten' | 'lactose';
const DIMS: Dim[] = ['vegan', 'gluten', 'lactose'];

const propCache = new Map<string, Record<Dim, DietProp | undefined>>();

/** Eindeutige Ernährungseigenschaften einer Zutat – aus denselben Regeln wie die Rezept-Badges. */
export function dietProps(ing: Pick<Ingredient, 'name' | 'foodId' | 'glutenFreeConfirmed'>): Record<Dim, DietProp | undefined> {
  const key = `${ownVersion()}|${ing.foodId ?? ''}|${ing.name.toLowerCase()}|${ing.glutenFreeConfirmed ? 1 : 0}`;
  const hit = propCache.get(key);
  if (hit) return hit;
  const r = { id: '_', title: '', servings: 1, mealTypes: [], tags: [], steps: [], createdAt: 0, updatedAt: 0, ingredients: [{ id: 'i', amount: 100, unit: 'g', ...ing }] } as unknown as Recipe;
  const cats = Object.fromEntries(classifyRecipe(r).map((c) => [c.id, c.state]));
  const out: Record<Dim, DietProp | undefined> = {
    vegan: cats.vegan === 'yes' ? 'vegan' : undefined,
    gluten: cats.glutenFree === 'yes' ? 'glutenfrei' : cats.glutenFree === 'no' ? 'glutenhaltig' : undefined,
    lactose: cats.lactoseFree === 'yes' ? 'laktosefrei' : cats.lactoseFree === 'no' ? 'mit Laktose' : undefined,
  };
  propCache.set(key, out);
  return out;
}

/**
 * Kennzeichnung je Option: nur Eigenschaften, in denen sich die Optionen unterscheiden
 * (Joghurt: Laktose und vegan; Mehl: Gluten). Unklares wird nicht behauptet.
 */
export function labelOptions(list: Pick<Ingredient, 'name' | 'foodId'>[]): DietProp[][] {
  const props = list.map((x) => dietProps(x));
  const varying = DIMS.filter((d) => new Set(props.map((p) => p[d] ?? '?')).size > 1);
  return props.map((p) => varying.map((d) => p[d]).filter((x): x is DietProp => !!x));
}

const blocking = (issues: Issue[]) => issues.filter((x) => x.level !== 'info');

/** Mögliche Ersatz-Lebensmittel (auch rückwärts: laktosefreier Joghurt → Naturjoghurt, Sojajoghurt …). */
function groupOf(foodId: string): string[] {
  const out = new Set(candidatesFor(foodId));
  for (const id of Object.keys(FOOD_BY_ID)) {
    const c = candidatesFor(id);
    if (c.includes(foodId)) {
      out.add(id);
      c.forEach((x) => out.add(x));
    }
  }
  out.delete(foodId);
  return [...out].filter((id) => FOOD_BY_ID[id]);
}

/** Original eines Rezepts (ohne gewählte Alternativen). */
export function originalOf(r: Recipe): Recipe {
  if (!r.swap) return r;
  const { swap, ...rest } = r;
  return { ...rest, ingredients: swap.base.ingredients, steps: swap.base.steps };
}

/**
 * Alternativen für alle Zutaten des Originals. options[0] = Originalzutat. Alternativen, die eine Allergie
 * oder eine gesperrte Zutat betreffen, werden nicht angeboten; passende stehen vorn.
 */
export function swapSuggestions(r: Recipe, rules: DietRules, opts: { includeAll?: boolean } = {}): AltSuggestion[] {
  const base = originalOf(r);
  const out: AltSuggestion[] = [];
  for (const ing of base.ingredients) {
    const food = ingredientFood(ing);
    const key = altSourceKey(ing);
    const mine = new Set(ownAltsFor(key).map((a) => a.foodId));
    if (!food && !mine.size && !(opts.includeAll && ing.name.trim() && ing.foodId !== 'wasser')) continue;
    if (food?.id === 'wasser') continue;
    const ok = (i: Ingredient) => blocking(checkIngredient(i, rules));
    const ids = food ? groupOf(food.id) : [...mine].filter((id) => FOOD_BY_ID[id]);
    const cands = ids
      .map((id) => ({ id, issues: ok({ ...ing, name: FOOD_BY_ID[id].name, foodId: id, glutenFreeConfirmed: false }) }))
      .filter((c) => !c.issues.some((x) => x.cls === 'allergy' || x.rule === 'blocked' || x.rule === 'allergy'))
      // passende zuerst; bei gleicher Eignung persönlich hinterlegte Alternativen bevorzugt
      .sort((a, b) => a.issues.length - b.issues.length || Number(mine.has(b.id)) - Number(mine.has(a.id)));
    if (!cands.length && !opts.includeAll) continue;
    const alts: AltOption[] = cands.map((c) => convertTo(ing, c.id));
    const orig: AltOption = { name: ing.name, amount: ing.amount, unit: ing.unit, original: true };
    const labels = labelOptions([{ name: ing.name, foodId: food?.id }, ...alts.map((a) => ({ name: FOOD_BY_ID[a.foodId!].name, foodId: a.foodId }))]);
    const options = [orig, ...alts].map((o, i) => ({ ...o, props: labels[i] }));
    const origIssues = ok(ing);
    const fitIdx = cands.findIndex((c) => !c.issues.length);
    // eigene Alternative bevorzugen, wenn sie zu den Unverträglichkeiten passt (nie eine mit Konflikt)
    const ownIdx = cands.findIndex((c) => mine.has(c.id) && !c.issues.length);
    out.push({
      ingredientId: ing.id,
      from: ing.name,
      reason: origIssues.length ? 'passt nicht zu deinem Profil' : 'Alternative möglich',
      level: origIssues.some((x) => x.level === 'block') ? 'block' : 'review',
      options,
      best: origIssues.length && ownIdx >= 0 ? ownIdx + 1 : origIssues.length && fitIdx >= 0 ? fitIdx + 1 : 0,
      preferred: ownIdx >= 0 ? ownIdx + 1 : undefined,
    });
  }
  return out;
}

/** Alternative wählen (foodId) oder zum Original zurück (undefined) – Ergebnis wird so gespeichert. */
export function withSwap(r: Recipe, ingredientId: string, foodId: string | undefined): Recipe {
  return withSwaps(r, { ...(r.swap?.picks ?? {}), [ingredientId]: foodId as string });
}

export function withSwaps(r: Recipe, picksIn: Record<string, string | undefined>): Recipe {
  const base = originalOf(r);
  const picks = Object.fromEntries(Object.entries(picksIn).filter(([id, f]) => !!f && FOOD_BY_ID[f] && base.ingredients.some((i) => i.id === id))) as Record<string, string>;
  if (!Object.keys(picks).length) return { ...base, catOverrides: recheckOverrides(r, base) };
  const applied = applyAlternatives(
    base,
    Object.entries(picks).map(([ingredientId, f]) => ({ ingredientId, opt: convertTo(base.ingredients.find((i) => i.id === ingredientId)!, f) })),
  );
  return { ...applied, catOverrides: recheckOverrides(r, applied), swap: { base: { ingredients: base.ingredients, steps: base.steps }, picks } };
}
