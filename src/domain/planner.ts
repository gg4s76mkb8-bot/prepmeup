import { FOOD_BY_ID, Food, foodKeyOf } from './foods';
import { Nutr, ZERO, add, recipeNutrition, scale } from './nutrition';
import { mealTargets, proteinTarget } from './protein';
import { effectivePack, requirements } from './shopping';
import { rng, uid } from './dates';
import { toBase, fmtNum } from './units';
import { PackSize, PantryItem, PlanEntry, PrepBatch, Profile, Recipe, SLOTS, Slot, WeekPlan } from './types';

const MEAT_FISH = new Set(['haehnchen', 'pute', 'rinderhack', 'lachs', 'thunfisch', 'garnelen']);
const ANIMAL = new Set([...MEAT_FISH, 'skyr', 'magerquark', 'huettenkaese', 'joghurt', 'milch', 'feta', 'mozzarella', 'parmesan', 'ei']);

export function passesFilters(r: Recipe, filters: string[]): boolean {
  return filters.every((f) => r.tags.includes(f));
}

export function plannable(r: Recipe) {
  return !r.isIdea && r.ingredients.length > 0 && r.mealTypes.length > 0;
}

// ---------- Tagesbilanz ----------

export interface DayBalance {
  day: number;
  nutr: Nutr;
  target: number;
  missingProtein: number;
  vegGoal: number;
  fruitGoal: number;
  provisional: boolean;
  missingValues: string[];
  estimated: boolean;
  bySlot: Record<Slot, Nutr>;
  mealCount: number;
}

export function entryNutr(e: PlanEntry, recipes: Record<string, Recipe>): Nutr {
  const r = recipes[e.recipeId];
  if (!r) return ZERO;
  return scale(recipeNutrition(r).perServing, e.servings);
}

export function dayBalance(plan: WeekPlan | undefined, day: number, recipes: Record<string, Recipe>, profile: Profile): DayBalance {
  const target = proteinTarget(profile).target;
  const bySlot = { breakfast: ZERO, lunch: ZERO, dinner: ZERO, snack: ZERO } as Record<Slot, Nutr>;
  let nutr = ZERO;
  let provisional = false;
  let estimated = false;
  const missingValues: string[] = [];
  const entries = plan?.entries.filter((e) => e.day === day) ?? [];
  for (const e of entries) {
    const r = recipes[e.recipeId];
    if (!r) continue;
    const rn = recipeNutrition(r);
    const n = scale(rn.perServing, e.servings);
    nutr = add(nutr, n);
    bySlot[e.slot] = add(bySlot[e.slot], n);
    if (rn.provisional) {
      provisional = true;
      for (const m of rn.missing) missingValues.push(`${r.title}: ${m.name} (${m.reason})`);
      if (r.ingredients.length === 0) missingValues.push(`${r.title}: keine Zutaten erfasst`);
    }
    if (rn.estimated) estimated = true;
  }
  return {
    day,
    nutr,
    target,
    missingProtein: Math.max(0, target - nutr.protein),
    vegGoal: profile.vegGoalG,
    fruitGoal: profile.fruitGoalG,
    provisional,
    missingValues,
    estimated,
    bySlot,
    mealCount: entries.length,
  };
}

// ---------- Ergänzungsvorschlag ----------

const SUPPLEMENT_FOODS = ['skyr', 'magerquark', 'huettenkaese', 'edamame', 'tofu', 'ei', 'sojajoghurt', 'kichererbsen', 'thunfisch', 'tempeh', 'mandeln', 'proteinpulver'];

export interface Supplement {
  food: Food;
  amountText: string;
  protein: number;
  reason: string;
}

export function suggestSupplement(
  missing: number,
  profile: Profile,
  pantry: PantryItem[],
  plan: WeekPlan | undefined,
  recipes: Record<string, Recipe>,
): Supplement | undefined {
  if (missing < 3) return undefined;
  const vegan = profile.dietFilters.includes('Vegan');
  const veggie = vegan || profile.dietFilters.includes('Vegetarisch');
  const shoppingKeys = new Set(plan ? requirements(plan, recipes).map((r) => r.key) : []);
  const pantryKeys = new Set(pantry.filter((p) => p.amount > 0).map((p) => p.foodKey));
  const options = SUPPLEMENT_FOODS.map((id) => FOOD_BY_ID[id]).filter(
    (f) => f && !(vegan && ANIMAL.has(f.id)) && !(veggie && MEAT_FISH.has(f.id)),
  );
  let best: { s: Supplement; score: number } | undefined;
  for (const food of options) {
    let grams: number;
    let amountText: string;
    if (food.id === 'ei') {
      const pieces = Math.min(3, Math.ceil(missing / ((food.protein * food.pieceG!) / 100)));
      grams = pieces * food.pieceG!;
      amountText = `${pieces} ${pieces === 1 ? 'Ei' : 'Eier'}`;
    } else {
      grams = Math.ceil(((missing / food.protein) * 100) / 25) * 25;
      const cap = food.kind === 'fat' ? 40 : food.id === 'proteinpulver' ? 40 : 300;
      grams = Math.min(grams, cap);
      amountText = `${grams} g ${food.name}`;
    }
    const protein = (grams * food.protein) / 100;
    let score = Math.min(protein, missing) / missing;
    let reason = 'neu auf der Einkaufsliste';
    if (pantryKeys.has(food.id)) {
      score += 1;
      reason = 'hast du im Vorrat';
    } else if (shoppingKeys.has(food.id)) {
      score += 0.7;
      reason = 'kaufst du diese Woche ohnehin';
    }
    if (food.id === 'proteinpulver') score -= 0.3;
    if (!best || score > best.score) best = { s: { food, amountText, protein, reason }, score };
  }
  return best?.s;
}

// ---------- Automatischer Wochenvorschlag ----------

export interface GenerateInput {
  recipes: Recipe[];
  profile: Profile;
  pantry: PantryItem[];
  packs: Record<string, PackSize | null>;
  weekStart: string;
  /** Plan, dessen fixierte Mahlzeiten erhalten bleiben */
  base?: WeekPlan;
  seed?: string;
}

const LUNCH_BLOCKS: { days: number[]; cookDay: number }[] = [
  { days: [0, 1], cookDay: -1 },
  { days: [2, 3], cookDay: 1 },
  { days: [4, 5], cookDay: 3 },
];

export function generateWeek(input: GenerateInput): WeekPlan {
  const { profile, pantry, packs, weekStart } = input;
  const rand = rng(`${weekStart}|${input.seed ?? ''}`);
  const T = proteinTarget(profile).target;
  const MT = mealTargets(T, profile.mealShares);
  const pool = input.recipes.filter((r) => plannable(r) && passesFilters(r, profile.dietFilters));
  const byId: Record<string, Recipe> = Object.fromEntries(input.recipes.map((r) => [r.id, r]));
  const nutr = new Map(pool.map((r) => [r.id, recipeNutrition(r).perServing]));

  // fixierte Mahlzeiten übernehmen
  const entries: PlanEntry[] = [];
  const batches: PrepBatch[] = [];
  if (input.base) {
    const pinned = input.base.entries.filter((e) => e.pinned && byId[e.recipeId]);
    for (const e of pinned) entries.push({ ...e });
    for (const b of input.base.batches) {
      const kept = pinned.filter((e) => e.batchId === b.id);
      if (kept.length) batches.push({ ...b, totalServings: kept.reduce((s, e) => s + e.servings, 0) });
    }
    for (const e of entries) if (e.batchId && !batches.some((b) => b.id === e.batchId)) delete e.batchId;
  }
  const occupied = (day: number, slot: Slot) => entries.some((e) => e.day === day && e.slot === slot);

  // laufende Zustände
  const used = new Map<string, number>();
  const inUse = new Set<string>();
  const pantryKeys = new Set(pantry.filter((p) => p.amount > 0).map((p) => p.foodKey));
  const openKeys = new Set(pantry.filter((p) => p.opened && p.amount > 0).map((p) => p.foodKey));
  const dayN: Nutr[] = Array.from({ length: 7 }, () => ZERO);
  const track = (e: PlanEntry) => {
    const r = byId[e.recipeId];
    used.set(e.recipeId, (used.get(e.recipeId) ?? 0) + 1);
    for (const i of r.ingredients) inUse.add(foodKeyOf(i));
    dayN[e.day] = add(dayN[e.day], scale(nutr.get(r.id) ?? recipeNutrition(r).perServing, e.servings));
  };
  entries.forEach(track);

  /** aktuelle Packungsreste je Zutat, um angebrochene Packungen aufzubrauchen */
  const leftovers = () => {
    const out = new Map<string, number>();
    const reqs = requirements({ weekStart, entries, batches, createdAt: 0, auto: true }, byId);
    for (const req of reqs) {
      const pack = effectivePack(req.key, req.food, packs);
      if (!pack) continue;
      const pb = toBase(pack.amount, pack.unit);
      const need = req.qty[pb.unit];
      if (!need) continue;
      const rest = Math.ceil(need / pb.value - 1e-6) * pb.value - need;
      if (rest > 0) out.set(req.key, rest / pb.value);
    }
    return out;
  };
  let rest = leftovers();

  const remainingSlotTargets = (day: number, after: Slot) => {
    const idx = SLOTS.indexOf(after);
    return SLOTS.slice(idx + 1)
      .filter((s) => !occupied(day, s))
      .reduce((sum, s) => sum + MT[s], 0);
  };

  const score = (r: Recipe, day: number, slot: Slot, days: number[] = [day]): { score: number; servings: number } => {
    const ps = nutr.get(r.id)!;
    const need = Math.max(MT[slot], T - dayN[day].protein - remainingSlotTargets(day, slot));
    const options = slot === 'snack' || slot === 'breakfast' ? [1, 1.5] : [1, 1.5, 2];
    let best = { score: -Infinity, servings: 1 };
    for (const s of options) {
      const p = ps.protein * s;
      const diff = p - need;
      let sc = -(Math.abs(diff) / T) * (diff < 0 ? 6 : 2);
      if (p > need * 1.35) sc -= ((p - need * 1.35) / T) * 4;
      sc -= (s - 1) * 0.35;
      const vegNeed = Math.max(0, profile.vegGoalG - dayN[day].veg);
      const fruitNeed = Math.max(0, profile.fruitGoalG - dayN[day].fruit);
      if (profile.vegGoalG) sc += (Math.min(ps.veg * s, vegNeed) / profile.vegGoalG) * 1.5;
      if (profile.fruitGoalG) sc += (Math.min(ps.fruit * s, fruitNeed) / profile.fruitGoalG) * 2.6;
      if (sc > best.score) best = { score: sc, servings: s };
    }
    let sc = best.score;
    // Abwechslung
    sc -= (used.get(r.id) ?? 0) * 1.1;
    for (const d of days) {
      if (entries.some((e) => e.recipeId === r.id && e.day === d)) sc -= 3;
      if (entries.some((e) => e.recipeId === r.id && (e.day === d - 1 || e.day === d + 1) && !e.batchId)) sc -= 0.8;
    }
    // Zutaten gut verbrauchen
    const keys = [...new Set(r.ingredients.filter((i) => FOOD_BY_ID[i.foodId ?? '']?.kind !== 'spice').map(foodKeyOf))];
    if (keys.length) {
      const shared = keys.filter((k) => inUse.has(k) || pantryKeys.has(k)).length / keys.length;
      sc += shared * 1.2;
      sc += Math.min(2, keys.filter((k) => openKeys.has(k)).length) * 0.6;
      sc += Math.min(2, keys.filter((k) => (rest.get(k) ?? 0) > 0.15).length) * 0.4;
    }
    if (r.favorite) sc += 0.3;
    sc += rand() * 0.7;
    return { score: sc, servings: best.servings };
  };

  const pick = (slot: Slot, day: number, filter: (r: Recipe) => boolean = () => true, days?: number[]) => {
    let best: { r: Recipe; servings: number; score: number } | undefined;
    for (const r of pool) {
      if (!r.mealTypes.includes(slot) || !filter(r)) continue;
      const s = score(r, day, slot, days);
      if (!best || s.score > best.score) best = { r, ...s };
    }
    return best;
  };

  // 1) Meal-Prep-Chargen fürs Mittagessen
  for (const block of LUNCH_BLOCKS) {
    if (block.days.some((d) => occupied(d, 'lunch'))) continue;
    const choice = pick('lunch', block.days[0], (r) => r.tags.includes('Meal Prep') && r.servings >= 2, block.days);
    if (!choice) continue;
    const batch: PrepBatch = { id: uid('b'), recipeId: choice.r.id, cookDay: block.cookDay, totalServings: 0 };
    for (const d of block.days) {
      const e: PlanEntry = { id: uid('e'), day: d, slot: 'lunch', recipeId: choice.r.id, servings: choice.servings, pinned: false, batchId: batch.id };
      entries.push(e);
      track(e);
      batch.totalServings += e.servings;
    }
    batches.push(batch);
    rest = leftovers();
  }

  // 2) restliche Mahlzeiten Tag für Tag – freie Portionen aus Chargen werden bevorzugt aufgebraucht
  const freeBatch = (day: number, slot: Slot) =>
    batches.find((b) => {
      const r = byId[b.recipeId];
      if (!r || !r.mealTypes.includes(slot) || day <= b.cookDay || day > b.cookDay + 3) return false;
      if (entries.some((e) => e.day === day && e.recipeId === b.recipeId)) return false;
      const assigned = entries.filter((e) => e.batchId === b.id).reduce((s, e) => s + e.servings, 0);
      return r.servings - assigned >= 1;
    });
  for (let day = 0; day < 7; day++) {
    for (const slot of SLOTS) {
      if (occupied(day, slot)) continue;
      const choice = pick(slot, day);
      const fb = freeBatch(day, slot);
      if (fb) {
        const r = byId[fb.recipeId];
        const s = score(r, day, slot);
        if (s.score + 1.2 >= (choice?.score ?? -Infinity)) {
          const e: PlanEntry = { id: uid('e'), day, slot, recipeId: r.id, servings: 1, pinned: false, batchId: fb.id };
          entries.push(e);
          track(e);
          continue;
        }
      }
      if (!choice) continue;
      const e: PlanEntry = { id: uid('e'), day, slot, recipeId: choice.r.id, servings: choice.servings, pinned: false };
      entries.push(e);
      track(e);
    }
    rest = leftovers();
  }

  // 3) Portionen nachjustieren, falls das Tagesziel noch fehlt
  for (let day = 0; day < 7; day++) {
    for (let guard = 0; guard < 6 && dayN[day].protein < T * 0.97; guard++) {
      const missing = T - dayN[day].protein;
      const cands = entries
        .filter((e) => e.day === day && !e.pinned && e.servings < 2)
        .map((e) => ({ e, gain: (nutr.get(e.recipeId)?.protein ?? 0) * 0.5 }))
        .filter((c) => c.gain >= 4 && c.gain <= missing + T * 0.12)
        .sort((a, b) => b.gain - a.gain);
      if (!cands.length) break;
      const { e, gain } = cands[0];
      e.servings += 0.5;
      dayN[day] = add(dayN[day], scale(nutr.get(e.recipeId)!, 0.5));
      void gain;
    }
  }
  for (const b of batches) {
    b.totalServings = entries.filter((e) => e.batchId === b.id).reduce((s, e) => s + e.servings, 0);
  }

  entries.sort((a, b) => a.day - b.day || SLOTS.indexOf(a.slot) - SLOTS.indexOf(b.slot));
  return { weekStart, entries, batches, createdAt: Date.now(), auto: true };
}

export function supplementText(s: Supplement): string {
  return `${s.amountText} (≈ ${fmtNum(s.protein)} g Protein) – ${s.reason}`;
}
