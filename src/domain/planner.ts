import { classifyRecipe, dietOfTag } from './classify';
import { FOOD_BY_ID, Food, foodKeyOf } from './foods';
import { Nutr, ZERO, add, recipeNutrition, scale } from './nutrition';
import { autoPlanOk, entryIntake, isBatch } from './quantity';
import { Deviation, deviation, energyEstimate, mealTargets, proteinTarget } from './protein';
import { autoPlannable, checkIngredient, checkRecipe, rulesOf } from './rules';
import { MICROS, MICRO_LABEL, MICRO_SOURCES_TEXT } from './references';
import { Micro } from './foods';
import { effectivePack, requirements } from './shopping';
import { fridgeDays } from './mealprep';
import { rng, uid } from './dates';
import { toBase, fmtNum } from './units';
import { PackSize, PantryItem, PlanEntry, PrepBatch, Profile, Recipe, SLOTS, Slot, WeekPlan } from './types';
import { planningWeights } from './goals';

import { alternativesText, isMeatRecipe, lowMeatActive, meatBudget, meatMealCount } from './lowMeat';

const MEAT_FISH = new Set(['haehnchen', 'pute', 'rind', 'rinderhack', 'lachs', 'thunfisch', 'raeucherlachs', 'garnelen', 'schwein', 'speck', 'salami']);
const ANIMAL = new Set([...MEAT_FISH, 'skyr', 'magerquark', 'huettenkaese', 'joghurt', 'milch', 'feta', 'mozzarella', 'parmesan', 'ei']);

export function passesFilters(r: Recipe, filters: string[]): boolean {
  // Ernährungskennzeichnungen folgen den Badges (automatisch erkannt oder manuell gekennzeichnet)
  return filters.every((f) => {
    const d = dietOfTag(f);
    return d ? classifyRecipe(r).some((c) => c.id === d && c.state === 'yes') : r.tags.includes(f);
  });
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
  /** Abweichung vom Proteinziel mit Toleranz */
  protein: Deviation;
  vegGoal: number;
  fruitGoal: number;
  fiberGoal: number;
  /** geschätzter Energiebedarf (optional) */
  kcalTarget?: number;
  provisional: boolean;
  missingValues: string[];
  /** Nährwerte mit unbekannten Anteilen (Summe = Mindestwert) */
  unknown: string[];
  estimated: boolean;
  bySlot: Record<Slot, Nutr>;
  mealCount: number;
  micro: Micro[];
  /** Rezepte des Tages, die nicht zum Profil passen */
  ruleWarnings: string[];
}

export function entryNutr(e: PlanEntry, recipes: Record<string, Recipe>): Nutr {
  const r = recipes[e.recipeId];
  if (!r) return ZERO;
  return entryIntake(e, r).nutr;
}

export function dayBalance(plan: WeekPlan | undefined, day: number, recipes: Record<string, Recipe>, profile: Profile): DayBalance {
  const target = proteinTarget(profile).target;
  const rules = rulesOf(profile);
  const bySlot = { breakfast: ZERO, lunch: ZERO, dinner: ZERO, snack: ZERO } as Record<Slot, Nutr>;
  let nutr = ZERO;
  let provisional = false;
  let estimated = false;
  const missingValues: string[] = [];
  const unknown = new Set<string>();
  const micro = new Set<Micro>();
  const ruleWarnings: string[] = [];
  const entries = plan?.entries.filter((e) => e.day === day) ?? [];
  for (const e of entries) {
    const r = recipes[e.recipeId];
    if (!r) continue;
    const rn = recipeNutrition(r);
    const intake = entryIntake(e, r);
    const n = intake.nutr;
    // Rezeptmenge (Salat, Dip, Platte) ohne eigene Verzehrmenge: zählt nicht – keine falsche Zielerreichung
    if (intake.unknown) {
      provisional = true;
      missingValues.push(`${r.title}: Verzehrmenge in g fehlt`);
    }
    nutr = add(nutr, n);
    bySlot[e.slot] = add(bySlot[e.slot], n);
    if (rn.provisional) {
      provisional = true;
      for (const m of rn.missing) missingValues.push(`${r.title}: ${m.name} (${m.reason})`);
      if (r.ingredients.length === 0) missingValues.push(`${r.title}: keine Zutaten erfasst`);
    }
    for (const u of rn.unknown) unknown.add(u);
    for (const m of rn.micro) micro.add(m);
    if (rn.estimated) estimated = true;
    const chk = checkRecipe(r, rules);
    if (chk.status !== 'ok') ruleWarnings.push(`${r.title}: ${chk.status === 'blocked' ? 'passt nicht zu deinem Profil' : 'bitte prüfen'} – ${chk.issues.filter((i) => i.level !== 'info').map((i) => i.text).slice(0, 2).join('; ')}`);
  }
  return {
    day,
    nutr,
    target,
    missingProtein: Math.max(0, target - nutr.protein),
    protein: deviation(nutr.protein, target, profile.proteinTolerance ?? 10),
    vegGoal: profile.vegGoalG,
    fruitGoal: profile.fruitGoalG,
    fiberGoal: profile.fiberGoalG ?? 30,
    kcalTarget: energyEstimate(profile)?.target,
    provisional,
    missingValues,
    unknown: [...unknown],
    estimated,
    bySlot,
    mealCount: entries.length,
    micro: [...micro],
    ruleWarnings,
  };
}

export interface WeekSummary {
  days: DayBalance[];
  /** Tage mit mindestens einer Mahlzeit */
  plannedDays: number;
  avg: Nutr;
  protein: Deviation;
  daysProteinOk: number;
  daysVegOk: number;
  daysFruitOk: number;
  daysFiberOk: number;
  /** je Mikronährstoff: an wie vielen Tagen eine Quelle eingeplant ist */
  microDays: Record<string, number>;
}

/** Wochenwerte: Durchschnitt über geplante Tage, Abweichungen, Zieltage. */
export function weekSummary(plan: WeekPlan | undefined, recipes: Record<string, Recipe>, profile: Profile): WeekSummary {
  const days = Array.from({ length: 7 }, (_, d) => dayBalance(plan, d, recipes, profile));
  const planned = days.filter((d) => d.mealCount > 0);
  const n = Math.max(1, planned.length);
  const sum = planned.reduce((a, d) => add(a, d.nutr), ZERO);
  const avg = scale(sum, 1 / n);
  const target = days[0].target;
  const microDays: Record<string, number> = {};
  for (const m of MICROS) microDays[m] = planned.filter((d) => d.micro.includes(m)).length;
  return {
    days,
    plannedDays: planned.length,
    avg,
    protein: deviation(avg.protein, target, profile.proteinTolerance ?? 10),
    daysProteinOk: planned.filter((d) => d.protein.status === 'within' || d.protein.status === 'above').length,
    daysVegOk: planned.filter((d) => d.nutr.veg >= d.vegGoal - 0.5).length,
    daysFruitOk: planned.filter((d) => d.nutr.fruit >= d.fruitGoal - 0.5).length,
    daysFiberOk: planned.filter((d) => d.nutr.fiber >= d.fiberGoal - 0.5).length,
    microDays,
  };
}

/** Sichtbare Hinweise zu einem Tag: fehlende Werte, verfehlte Ziele, Mikronährstoffe – nie stille Lockerung. */
export function dayHints(b: DayBalance): string[] {
  const out: string[] = [];
  if (b.mealCount === 0) return out;
  if (b.protein.status === 'below') out.push(`Protein: ${b.protein.text}.`);
  if (b.protein.status === 'above') out.push(`Protein: ${b.protein.text} – das ist in Ordnung, wenn es dir gut bekommt.`);
  if (b.vegGoal && b.nutr.veg < b.vegGoal - 0.5) out.push(`Gemüse: ${fmtNum(b.vegGoal - b.nutr.veg)} g fehlen bis ${fmtNum(b.vegGoal)} g (Kartoffeln, Obst und Getreide zählen nicht).`);
  if (b.fruitGoal && b.nutr.fruit < b.fruitGoal - 0.5) out.push(`Obst: ${fmtNum(b.fruitGoal - b.nutr.fruit)} g fehlen bis ${fmtNum(b.fruitGoal)} g.`);
  if (b.fiberGoal && b.nutr.fiber < b.fiberGoal - 0.5) out.push(`Ballaststoffe: ${fmtNum(b.nutr.fiber)} von ca. ${fmtNum(b.fiberGoal)} g – langsam steigern und ausreichend trinken.`);
  if (b.kcalTarget && b.nutr.kcal < b.kcalTarget * 0.8) out.push(`Energie: ${fmtNum(b.nutr.kcal)} kcal geplant, Schätzung ${fmtNum(b.kcalTarget)} kcal – für Sport und Regeneration ggf. ergänzen (kein automatisches Defizit).`);
  if (b.provisional) out.push('Nährwerte unvollständig: ' + b.missingValues.slice(0, 3).join('; ') + (b.missingValues.length > 3 ? ' …' : ''));
  else if (b.unknown.length) out.push('Einzelne Werte unbekannt – Summen sind Mindestwerte.');
  if (b.micro.includes('iron') && !b.micro.includes('vitC')) out.push('Eisenquelle eingeplant – mit einer verträglichen Vitamin-C-Quelle wie Brokkoli oder Paprika kombinieren.');
  out.push(...b.ruleWarnings);
  return out;
}

/** Mikronährstoff-Quellen, die an einem Tag fehlen (nur Hinweis, keine Supplementempfehlung). */
export function microGaps(b: DayBalance): { key: string; label: string; sources: string }[] {
  if (b.mealCount === 0) return [];
  return MICROS.filter((m) => !b.micro.includes(m)).map((m) => ({ key: m, label: MICRO_LABEL[m], sources: MICRO_SOURCES_TEXT[m] }));
}

export interface PoolInfo {
  total: number;
  released: number;
  review: number;
  blocked: number;
  bySlot: Record<Slot, number>;
  reasons: Record<string, number>;
}

/** Wie viele Rezepte gibt der Regelsatz für die automatische Planung frei? */
export function poolInfo(recipes: Recipe[], profile: Profile): PoolInfo {
  const rules = rulesOf(profile);
  const info: PoolInfo = { total: 0, released: 0, review: 0, blocked: 0, bySlot: { breakfast: 0, lunch: 0, dinner: 0, snack: 0 }, reasons: {} };
  for (const r of recipes) {
    if (!plannable(r)) continue;
    info.total++;
    if (!passesFilters(r, profile.dietFilters)) {
      info.reasons['Tag-Filter'] = (info.reasons['Tag-Filter'] ?? 0) + 1;
      continue;
    }
    const c = checkRecipe(r, rules);
    if (c.status === 'ok') {
      info.released++;
      for (const s of r.mealTypes) info.bySlot[s]++;
    } else {
      if (c.status === 'blocked') info.blocked++;
      else info.review++;
      const RULE: Record<string, string> = { gluten: 'Gluten', histamine: 'Histamin', pork: 'Schwein', blocked: 'Gesperrte Zutat', unknown: 'Unbekannte Zutat', tag: 'Gluten', nutrition: 'Nährwerte' };
      for (const rule of new Set(c.issues.filter((i) => i.level !== 'info').map((i) => RULE[i.rule]))) info.reasons[rule] = (info.reasons[rule] ?? 0) + 1;
    }
  }
  return info;
}

/** Hinweise zum ganzen Plan: leere Mahlzeiten, unerreichbare Ziele, Regel-Ausschlüsse. */
export function planHints(plan: WeekPlan | undefined, recipes: Record<string, Recipe>, profile: Profile, kind: 'draft' | 'accepted' = 'draft'): string[] {
  const out: string[] = [];
  if (!plan) return out;
  const info = poolInfo(Object.values(recipes), profile);
  const excluded = info.review + info.blocked;
  if (excluded > 0) {
    const reasons = Object.entries(info.reasons).map(([k, v]) => `${k} ${v}`).join(', ');
    out.push(`${excluded} von ${info.total} Rezepten werden wegen deines Profils nicht automatisch eingeplant (${reasons}). Die Ausschlussregeln werden nicht gelockert.`);
  }
  for (const s of SLOTS) {
    const missingDays = [0, 1, 2, 3, 4, 5, 6].filter((d) => !plan.entries.some((e) => e.day === d && e.slot === s));
    if (plan.auto && missingDays.length && info.bySlot[s] === 0)
      out.push(`Für „${SLOT_NAMES[s]}“ gibt es kein freigegebenes Rezept – lege eines an oder prüfe die Verträglichkeiten.`);
  }
  if (plan.auto) {
    const sum = weekSummary(plan, recipes, profile);
    const low = sum.days.filter((d) => d.mealCount > 0 && d.protein.status === 'below').length;
    if (low)
      out.push(
        kind === 'accepted'
          ? `Proteinziel an ${low} ${low === 1 ? 'Tag' : 'Tagen'} unterschritten – der übernommene Plan bleibt unverändert. „Woche neu vorschlagen“ berücksichtigt dein aktuelles Profil.`
          : `Proteinziel an ${low} ${low === 1 ? 'Tag' : 'Tagen'} mit den freigegebenen Rezepten nicht erreichbar – siehe Ergänzungsvorschlag am Tag.`,
      );
    const budget = meatBudget(profile);
    if (budget !== undefined) {
      const meat = meatMealCount(plan.entries, recipes);
      out.push(
        meat > budget
          ? `Wenig Fleisch: ${meat} fleischhaltige Mahlzeiten – mehr als deine gewünschten ${budget}, weil passende fleischlose Rezepte fehlen. Proteinquellen für dich: ${alternativesText(profile)}.`
          : `Wenig Fleisch: ${meat} von höchstens ${budget} Mahlzeiten mit Fleisch, der Rest fleischlos. Protein kommt u. a. aus ${alternativesText(profile)}.`,
      );
    }
    const vegLow = sum.days.filter((d) => d.mealCount > 0 && d.nutr.veg < d.vegGoal - 0.5).length;
    if (vegLow) out.push(`Gemüseziel an ${vegLow} ${vegLow === 1 ? 'Tag' : 'Tagen'} nicht erreicht – z. B. eine Portion gegartes Gemüse ergänzen.`);
  }
  return out;
}

const SLOT_NAMES: Record<Slot, string> = { breakfast: 'Frühstück', lunch: 'Mittagessen', dinner: 'Abendessen', snack: 'Snack' };

// ---------- Ergänzungsvorschlag ----------

const SUPPLEMENT_FOODS = ['magerquark', 'huettenkaese', 'skyr', 'ei', 'edamame', 'tofu', 'sojajoghurt', 'kichererbsen', 'thunfisch', 'tempeh', 'kuerbiskerne', 'mandeln', 'proteinpulver'];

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
  const rules = rulesOf(profile);
  // Ergänzungen unterliegen denselben Regeln wie Rezepte: nur eindeutig freigegebene Lebensmittel
  const options = SUPPLEMENT_FOODS.map((id) => FOOD_BY_ID[id]).filter(
    (f) =>
      f &&
      !(vegan && ANIMAL.has(f.id)) &&
      !(veggie && MEAT_FISH.has(f.id)) &&
      !(lowMeatActive(profile) && f.meat) &&
      checkIngredient({ id: 'x', name: f.name, foodId: f.id, unit: 'g', amount: 100 }, rules).every((i) => i.level === 'info'),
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
      if (food.kind === 'fat') grams = Math.min(Math.ceil(((missing / food.protein) * 100) / 10) * 10, cap);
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
    if (rules.preferPlantDairy && food.dairy === 'animal') score -= 0.15;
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
  const TOL = profile.proteinTolerance ?? 10;
  const MT = mealTargets(T, profile.mealShares);
  const kcalGoal = energyEstimate(profile)?.target;
  const shareSum = SLOTS.reduce((a, x) => a + profile.mealShares[x], 0) || 1;
  // Anteil des verbleibenden Energiebedarfs, den eine Mahlzeit nutzen darf
  const MS = Object.fromEntries(SLOTS.map((x, i) => [x, Math.min(1, (profile.mealShares[x] / shareSum) * (1 + i * 0.6))])) as Record<Slot, number>;
  const rules = rulesOf(profile);
  // Verbindliche Regeln: nur eindeutig freigegebene Rezepte – keine stille Lockerung
  const pool = input.recipes.filter((r) => plannable(r) && autoPlanOk(r) && passesFilters(r, profile.dietFilters) && autoPlannable(r, rules));
  const month = Number(weekStart.slice(5, 7));
  // Ziele (Mehrfachauswahl) als weiche Gewichtung – verbindliche Regeln bleiben unberührt
  const W = planningWeights(profile);
  const budget = meatBudget(profile);
  const isMeat = new Map(pool.map((r) => [r.id, isMeatRecipe(r)]));
  let meatMeals = 0;
  /** passt eine (Fleisch-)Mahlzeit für n Tage noch ins Wochenbudget? */
  const meatOk = (r: Recipe, n = 1) => budget === undefined || !isMeat.get(r.id) || meatMeals + n <= budget;
  const prefBonus = new Map(
    pool.map((r) => {
      let b = 0;
      if (W.quick && r.minutes !== undefined) b += r.minutes <= 20 ? 0.6 : r.minutes <= 30 ? 0.3 : r.minutes > 45 ? -0.5 : 0;
      if (W.prep && (r.tags.includes('Meal Prep') || r.occasion?.freezable)) b += 0.5;
      if (W.protein || W.carbs || W.balance) {
        const n = recipeNutrition(r).perServing;
        if (W.protein && n.kcal > 0) b += Math.min(0.5, ((n.protein * 4) / n.kcal) * 1.5);
        if (W.carbs && n.carbs >= 40) b += 0.3;
        if (W.balance) b += Math.min(0.5, n.fiber / 20) + Math.min(0.3, n.veg / 400);
      }
      const foods = r.ingredients.map((i) => FOOD_BY_ID[i.foodId ?? '']).filter(Boolean) as Food[];
      if (rules.preferPlantDairy) {
        if (foods.some((f) => f.dairy === 'plant')) b += 0.35;
        if (foods.some((f) => f.dairy === 'animal')) b -= 0.25;
      }
      if (rules.lowSugar && foods.some((f) => f.addedSugar)) b -= 0.3;
      const seasonal = foods.filter((f) => f.season);
      if (seasonal.length) b += (seasonal.filter((f) => f.season!.includes(month)).length / seasonal.length - 0.5) * 0.6;
      if (foods.some((f) => f.micro?.includes('iron'))) b += 0.15;
      // „Wenig Fleisch“: überwiegend fleischlos, pflanzliche Proteinquellen bevorzugen
      if (budget !== undefined) {
        if (isMeat.get(r.id)) b -= 0.6;
        else if (foods.some((f) => f.kind === 'legume' || f.allergens?.includes('soy') || f.id === 'ei' || f.fish)) b += 0.35;
      }
      return [r.id, b];
    }),
  );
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
    if (isMeatRecipe(r)) meatMeals++;
    for (const i of r.ingredients) inUse.add(foodKeyOf(i));
    dayN[e.day] = add(dayN[e.day], isBatch(r) ? entryIntake(e, r).nutr : scale(nutr.get(r.id) ?? recipeNutrition(r).perServing, e.servings));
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
    // alle noch freien Mahlzeiten außer der aktuellen (auch frühere, z. B. Frühstück bei Meal-Prep-Mittagessen)
    return SLOTS.filter((s) => s !== after && !occupied(day, s))
      .reduce((sum, s) => sum + MT[s], 0);
  };

  const score = (r: Recipe, day: number, slot: Slot, days: number[] = [day]): { score: number; servings: number } => {
    const ps = nutr.get(r.id)!;
    const need = Math.max(MT[slot], T - dayN[day].protein - remainingSlotTargets(day, slot));
    const options = [1, 1.5, 2];
    let best = { score: -Infinity, servings: 1 };
    for (const s of options) {
      const p = ps.protein * s;
      const diff = p - need;
      let sc = -(Math.abs(diff) / T) * (diff < 0 ? 6 : 3);
      if (p > need * 1.25) sc -= ((p - need * 1.25) / T) * 12;
      sc -= (s - 1) * 0.6;
      if (kcalGoal) {
        const kcalLeft = kcalGoal - dayN[day].kcal;
        const over = ps.kcal * s - Math.max(0, kcalLeft) * MS[slot];
        if (over > 0) sc -= (over / kcalGoal) * 3;
      }
      const vegNeed = Math.max(0, profile.vegGoalG - dayN[day].veg);
      const fruitNeed = Math.max(0, profile.fruitGoalG - dayN[day].fruit);
      if (profile.vegGoalG) sc += (Math.min(ps.veg * s, vegNeed) / profile.vegGoalG) * 2.2;
      if (profile.fruitGoalG) sc += (Math.min(ps.fruit * s, fruitNeed) / profile.fruitGoalG) * 2.6;
      if (sc > best.score) best = { score: sc, servings: s };
    }
    let sc = best.score;
    // Abwechslung
    sc -= (used.get(r.id) ?? 0) * (1.1 + W.balance * 0.4);
    if (batches.some((b) => b.recipeId === r.id)) sc -= 2.5;
    for (const d of days) {
      if (entries.some((e) => e.recipeId === r.id && e.day === d)) sc -= 3;
      if (entries.some((e) => e.recipeId === r.id && (e.day === d - 1 || e.day === d + 1) && !e.batchId)) sc -= 0.8;
    }
    // Zutaten gut verbrauchen
    const keys = [...new Set(r.ingredients.filter((i) => FOOD_BY_ID[i.foodId ?? '']?.kind !== 'spice').map(foodKeyOf))];
    if (keys.length) {
      const shared = keys.filter((k) => inUse.has(k) || pantryKeys.has(k)).length / keys.length;
      // Einkauf effizient: gemeinsame Zutaten stärker belohnen · weniger Verschwendung: Vorrat/Reste zuerst
      sc += shared * (1.2 + W.shopping * 1.0);
      sc += Math.min(2, keys.filter((k) => openKeys.has(k)).length) * 0.6 * (1 + W.waste);
      sc += Math.min(2, keys.filter((k) => (rest.get(k) ?? 0) > 0.15).length) * 0.4 * (1 + W.waste);
      if (W.waste) sc += (keys.filter((k) => pantryKeys.has(k)).length / keys.length) * 0.8;
    }
    if (r.favorite) sc += 0.3;
    sc += prefBonus.get(r.id) ?? 0;
    sc += rand() * 0.7;
    return { score: sc, servings: best.servings };
  };

  const pick = (slot: Slot, day: number, filter: (r: Recipe) => boolean = () => true, days?: number[]) => {
    const run = (ok: (r: Recipe) => boolean) => {
      let best: { r: Recipe; servings: number; score: number } | undefined;
      for (const r of pool) {
        if (!r.mealTypes.includes(slot) || !filter(r) || !ok(r)) continue;
        const s = score(r, day, slot, days);
        if (!best || s.score > best.score) best = { r, ...s };
      }
      return best;
    };
    // Fleischbudget einhalten; nur wenn es gar kein fleischloses Rezept gibt, bleibt die Mahlzeit nicht leer
    return run((r) => meatOk(r, days?.length ?? 1)) ?? (budget !== undefined ? run(() => true) : undefined);
  };

  // 1) Meal-Prep-Chargen fürs Mittagessen
  for (const block of LUNCH_BLOCKS) {
    if (block.days.some((d) => occupied(d, 'lunch'))) continue;
    // Ziel „Meal Prep“: auch einfrierbare bzw. größere Rezepte als Charge vorkochen
    const prepOk = (r: Recipe) => (r.tags.includes('Meal Prep') || (W.prep > 0 && (r.occasion?.freezable || r.servings >= 4))) && r.servings >= 2;
    const choice = pick('lunch', block.days[0], prepOk, block.days);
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
      if (!r || !r.mealTypes.includes(slot) || day <= b.cookDay || day > b.cookDay + fridgeDays(profile) + 1) return false;
      if (entries.some((e) => e.day === day && e.recipeId === b.recipeId)) return false;
      const assigned = entries.filter((e) => e.batchId === b.id).reduce((s, e) => s + e.servings, 0);
      return r.servings - assigned >= 1;
    });
  for (let day = 0; day < 7; day++) {
    for (const slot of SLOTS) {
      if (occupied(day, slot)) continue;
      const choice = pick(slot, day);
      const fb = freeBatch(day, slot);
      if (fb && meatOk(byId[fb.recipeId])) {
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
        .filter((e) => e.day === day && !e.pinned && e.servings < 2.5)
        .map((e) => ({ e, gain: (nutr.get(e.recipeId)?.protein ?? 0) * 0.5 }))
        .filter((c) => c.gain >= 4 && c.gain <= missing + TOL * 0.9)
        .sort((a, b) => b.gain - a.gain);
      if (!cands.length) break;
      const { e, gain } = cands[0];
      e.servings += 0.5;
      dayN[day] = add(dayN[day], scale(nutr.get(e.recipeId)!, 0.5));
      void gain;
    }
  }
  // 4) Toleranz nach oben einhalten (Ziel ± Toleranz): Portionen in 0,5er-Schritten reduzieren
  for (let day = 0; day < 7; day++) {
    for (let guard = 0; guard < 6 && dayN[day].protein > T + TOL; guard++) {
      const cands = entries
        .filter((e) => e.day === day && !e.pinned && e.servings >= 1.5 && nutr.has(e.recipeId))
        .map((e) => ({ e, after: dayN[day].protein - nutr.get(e.recipeId)!.protein * 0.5 }))
        .filter((c) => c.after >= T - TOL)
        .sort((a, b) => Math.abs(a.after - T) - Math.abs(b.after - T));
      if (!cands.length) break;
      const { e } = cands[0];
      e.servings -= 0.5;
      dayN[day] = add(dayN[day], scale(nutr.get(e.recipeId)!, -0.5));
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
