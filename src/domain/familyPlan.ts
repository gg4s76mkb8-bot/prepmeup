/**
 * Gemeinsame Familien-Wochenplanung.
 *
 * Ziel: möglichst gemeinsame Basisgerichte, die für alle ausgewählten Personen geeignet sind –
 * mit individuellen Portionen, Austauschzutaten und Ergänzungen statt komplett verschiedener Gerichte.
 * Ein Gericht, das wegen Allergie oder medizinischer Ausschlussdiät für jemanden ungeeignet ist,
 * wird nie für diese Person eingeplant und nie als „für alle geeignet“ markiert.
 */
import { Diner, adaptRecipe } from './adaptation';
import { PlanningWeights } from './goals';
import { uid, rng } from './dates';
import { Family, Member, memberPortion, memberProtein, memberRules, portionFactorOf } from './family';
import { FOOD_BY_ID, foodKeyOf, foodOfKey } from './foods';
import { computeNeeds } from './needs';
import { recipeNutrition } from './nutrition';
import { autoPlanOk } from './quantity';
import { rulesOf } from './rules';
import { isMeatRecipe, lowMeatActive, meatBudget } from './lowMeat';
import { IngredientSource } from './shopping';
import { Suitability, worst } from './suitability';
import { PantryItem, PlanEntry, Profile, Recipe, SLOTS, SLOT_LABEL, Slot, WeekPlan } from './types';

export const ME = 'me';

/** Tischgast-Beschreibung für mich selbst. */
export function selfDiner(profile: Profile, id = ME): Diner {
  const n = computeNeeds(profile);
  return {
    id,
    name: profile.name?.trim() || 'Ich',
    rules: rulesOf(profile),
    portion: portionFactorOf(profile),
    protein: n.child ? undefined : n.protein,
    kcal: n.child ? undefined : n.kcal,
    child: n.child,
    age: profile.age,
    dislikes: profile.dislikes,
    likes: profile.likes,
    easyDigest: profile.prefs?.includes('easyDigest'),
    lowMeat: lowMeatActive(profile),
    meatBudget: meatBudget(profile),
    mealShares: profile.mealShares,
  };
}

export function memberDiner(m: Member): Diner {
  const child = m.role === 'child';
  const p = child ? m.childProfile : m.sharedProfile;
  return {
    id: m.id,
    name: m.name,
    rules: memberRules(m),
    portion: memberPortion(m),
    protein: child ? undefined : memberProtein(m),
    kcal: child ? undefined : m.planning?.kcal,
    child,
    age: child ? m.childProfile?.age : undefined,
    dislikes: m.dislikes ?? p?.dislikes,
    likes: m.likes ?? p?.likes,
    easyDigest: p?.prefs?.includes('easyDigest'),
    lowMeat: lowMeatActive(p),
    meatBudget: meatBudget(p),
    mealShares: p?.mealShares,
  };
}

export type Audience = 'me' | 'couple' | 'family' | 'custom';
export const AUDIENCE_LABEL: Record<Audience, string> = {
  me: 'Nur für mich',
  couple: 'Für mich und meinen Partner',
  family: 'Für die gesamte Familie',
  custom: 'Individuelle Auswahl',
};

/** Personen-ids für eine Auswahl. `myMemberId` = meine Mitglieds-id in der Familie. */
export function audiencePeople(a: Audience, family: Family | undefined, myMemberId: string | undefined, custom: string[] = []): string[] {
  const me = myMemberId ?? ME;
  if (!family || a === 'me') return [me];
  if (a === 'family') return family.members.filter((m) => m.status === 'active' || m.role === 'child').map((m) => m.id);
  if (a === 'couple') {
    const partner = family.members.find((m) => m.id !== me && (m.relation === 'partner' || m.relation === 'spouse'));
    return partner ? [me, partner.id] : [me];
  }
  return custom.length ? custom : [me];
}

export interface FamilyGenerateInput {
  recipes: Recipe[];
  diners: Diner[];
  weekStart: string;
  pantry: PantryItem[];
  /** Person → ['tag:slot'] */
  absent?: Record<string, string[]>;
  base?: WeekPlan;
  seed?: string;
  /** Mahlzeiten, die geplant werden (Standard alle vier) */
  slots?: Slot[];
  /** Organisatorische Ziele der planenden Person (Zeit sparen, Einkauf, Reste …) */
  weights?: PlanningWeights;
}

/** Bewertung eines Rezepts für eine Tischrunde. */
export function scoreForTable(recipe: Recipe, diners: Diner[], slot: Slot): { score: number; status: Suitability; portions: Record<string, number> } {
  const a = adaptRecipe(recipe, diners, slot);
  let score = 0;
  let status: Suitability = 'suitable';
  const portions: Record<string, number> = {};
  for (const p of a.people) {
    status = worst(status, p.status);
    if (p.status === 'unsuitable') return { score: -Infinity, status, portions };
    score += p.status === 'suitable' ? 3 : p.status === 'adapt' ? 1.6 : -2.5;
    if (p.mealProteinTarget) score -= Math.min(2, Math.abs(p.nutrition.protein - p.mealProteinTarget) / Math.max(10, p.mealProteinTarget));
    score += p.diner.likes?.some((k) => recipe.ingredients.some((i) => foodKeyOf(i) === k)) ? 0.6 : 0;
    // Abneigungen (weich) leicht abwerten
    score -= p.changes.filter((c) => c.reason.includes('mag')).length * 0.4;
    portions[p.diner.id] = Math.round(((p.factors.carb + p.factors.protein) / 2) * 20) / 20;
  }
  if (a.allergyCaution) score -= 0.5;
  // möglichst wenige getrennte Zubereitungen
  score -= a.people.filter((p) => p.changes.some((c) => c.kind === 'separate')).length * 0.3;
  return { score, status, portions };
}

/**
 * Plant eine Familienwoche: gemeinsame Gerichte je Mahlzeit, Abwesenheiten berücksichtigt,
 * Wiederholungen vermieden, Zutaten mehrfach verwertet (weniger Reste).
 */
export function generateFamilyWeek(input: FamilyGenerateInput): WeekPlan {
  const { diners, weekStart } = input;
  const rand = rng(`${weekStart}|fam|${input.seed ?? ''}`);
  const slots = input.slots ?? SLOTS;
  const pool = input.recipes.filter((r) => autoPlanOk(r) && r.ingredients.length > 0 && r.mealTypes.length > 0);
  const entries: PlanEntry[] = (input.base?.entries ?? []).filter((e) => e.pinned).map((e) => ({ ...e }));
  const used = new Map<string, number>();
  const usedKeys = new Map<string, number>();
  const pantryKeys = new Set(input.pantry.filter((p) => p.amount > 0).map((p) => p.foodKey));
  for (const e of entries) used.set(e.recipeId, (used.get(e.recipeId) ?? 0) + 1);
  const cache = new Map<string, ReturnType<typeof scoreForTable>>();
  // „Wenig Fleisch“: fleischhaltige Mahlzeiten je Person zählen (Fleisch bleibt gelegentlich möglich)
  const meatEaten = new Map<string, number>();
  const isMeat = new Map(pool.map((r) => [r.id, isMeatRecipe(r)]));
  const countMeat = (e: PlanEntry) => {
    if (!isMeat.get(e.recipeId)) return;
    for (const id of e.people ?? diners.map((d) => d.id)) meatEaten.set(id, (meatEaten.get(id) ?? 0) + 1);
  };
  entries.forEach(countMeat);

  for (let day = 0; day < 7; day++) {
    for (const slot of slots) {
      if (entries.some((e) => e.day === day && e.slot === slot)) continue;
      const present = diners.filter((d) => !input.absent?.[d.id]?.includes(`${day}:${slot}`));
      if (!present.length) continue;
      const tableKey = present.map((d) => d.id).join(',');
      let best: { r: Recipe; s: number; portions: Record<string, number> } | undefined;
      for (const r of pool) {
        if (!r.mealTypes.includes(slot)) continue;
        const ck = `${r.id}|${slot}|${tableKey}`;
        let sc = cache.get(ck);
        if (!sc) {
          sc = scoreForTable(r, present, slot);
          cache.set(ck, sc);
        }
        if (sc.score === -Infinity) continue;
        let s = sc.score;
        const n = used.get(r.id) ?? 0;
        s -= n * 2.2;
        if (entries.some((e) => e.recipeId === r.id && Math.abs(e.day - day) <= 1)) s -= 1.5;
        // Zutatenverwertung: geteilte frische Zutaten und Vorräte bevorzugen
        const keys = r.ingredients.map((i) => foodKeyOf(i));
        const fresh = keys.filter((k) => foodOfKey(k)?.kind === 'veg' || foodOfKey(k)?.perishable);
        const W = input.weights;
        s += fresh.filter((k) => usedKeys.has(k)).length * (0.35 + (W?.shopping ?? 0) * 0.3);
        s += keys.filter((k) => pantryKeys.has(k)).length * (0.3 + (W?.waste ?? 0) * 0.3);
        if (W?.quick && r.minutes !== undefined) s += r.minutes <= 20 ? 0.6 : r.minutes <= 30 ? 0.3 : r.minutes > 45 ? -0.5 : 0;
        if (W?.prep && (r.tags.includes('Meal Prep') || r.occasion?.freezable)) s += 0.4;
        if (r.favorite) s += 0.4;
        const lowMeat = present.filter((d) => d.lowMeat);
        if (lowMeat.length) {
          if (isMeat.get(r.id)) {
            s -= 0.6 * lowMeat.length;
            // Wochenbudget erreicht: Fleischgerichte stark abwerten (aber nicht verbieten)
            s -= lowMeat.filter((d) => (meatEaten.get(d.id) ?? 0) >= (d.meatBudget ?? 3)).length * 4;
          } else s += 0.3;
        }
        s += rand() * 0.6;
        if (!best || s > best.s) best = { r, s, portions: sc.portions };
      }
      if (!best) continue;
      const servings = Math.round(Object.values(best.portions).reduce((a, b) => a + b, 0) * 20) / 20;
      entries.push({
        id: uid('e'),
        day,
        slot,
        recipeId: best.r.id,
        servings,
        pinned: false,
        people: present.map((d) => d.id),
        portions: best.portions,
      });
      used.set(best.r.id, (used.get(best.r.id) ?? 0) + 1);
      countMeat(entries[entries.length - 1]);
      for (const i of best.r.ingredients) usedKeys.set(foodKeyOf(i), (usedKeys.get(foodKeyOf(i)) ?? 0) + 1);
    }
  }
  entries.sort((a, b) => a.day - b.day || SLOTS.indexOf(a.slot) - SLOTS.indexOf(b.slot));
  return { weekStart, entries, batches: [], createdAt: Date.now(), auto: true, people: diners.map((d) => d.id), absent: input.absent };
}

/**
 * Einkaufsquellen für Mahlzeiten mit Personenzuordnung: je Person die angepasste Portion
 * (Austauschzutaten ersetzen das Original, Ergänzungen kommen hinzu).
 */
export function familyMealSources(plan: WeekPlan, recipes: Record<string, Recipe>, diners: Record<string, Diner>): IngredientSource[] {
  const out: IngredientSource[] = [];
  const DAY = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
  for (const e of plan.entries) {
    if (!e.people?.length || e.batchId) continue;
    const r = recipes[e.recipeId];
    if (!r) continue;
    const ds = e.people
      .map((id) => diners[id])
      .filter((d): d is Diner => !!d && !plan.absent?.[d.id]?.includes(`${e.day}:${e.slot}`))
      .map((d) => (e.portions?.[d.id] ? { ...d, portion: e.portions[d.id] } : d));
    const a = adaptRecipe(r, ds, e.slot);
    for (const p of a.people) {
      out.push({
        id: `${e.id}:${p.diner.id}`,
        kind: 'meal',
        label: `${DAY[e.day]} · ${SLOT_LABEL[e.slot]} · ${r.title} (${p.diner.name})`,
        recipeTitle: r.title,
        recipeId: r.id,
        day: e.day,
        ingredients: p.ingredients,
        people: [p.diner.id],
        shop: e.shop,
      });
    }
  }
  return out;
}

/** Wie viele Portionen eines Rezepts insgesamt (für Kochmenge und Meal Prep). */
export function tableServings(e: PlanEntry): number {
  if (!e.portions) return e.servings;
  return Math.round(Object.values(e.portions).reduce((a, b) => a + b, 0) * 20) / 20;
}

export interface FamilyTask {
  id: string;
  title: string;
  kind: 'cook' | 'shop' | 'prep' | 'lunchbox' | 'event' | 'other';
  day?: number;
  assignee?: string;
  done: boolean;
  doneBy?: string;
  doneAt?: number;
  /** Verweis auf Planeintrag, Ereignis o. Ä. */
  ref?: string;
}

/** Leitet Koch- und Einkaufsaufgaben aus dem Plan ab (Zuständigkeit aus den Einträgen). */
export function tasksFromPlan(plan: WeekPlan, recipes: Record<string, Recipe>, existing: FamilyTask[] = []): FamilyTask[] {
  const out: FamilyTask[] = [];
  const has = (ref: string) => existing.find((t) => t.ref === ref);
  if (plan.shopper !== undefined || plan.shopDay !== undefined) {
    const ref = `shop:${plan.weekStart}`;
    out.push(has(ref) ?? { id: uid('t'), title: 'Wocheneinkauf', kind: 'shop', day: plan.shopDay ?? 5, assignee: plan.shopper, done: false, ref });
  }
  for (const e of plan.entries) {
    if (!e.cook) continue;
    const r = recipes[e.recipeId];
    const ref = `cook:${e.id}`;
    const prev = has(ref);
    out.push(prev ? { ...prev, assignee: e.cook } : { id: uid('t'), title: `${r?.title ?? 'Mahlzeit'} kochen`, kind: 'cook', day: e.day, assignee: e.cook, done: false, ref });
  }
  for (const t of existing) if (!t.ref?.startsWith('cook:') && !t.ref?.startsWith('shop:') && !out.includes(t)) out.push(t);
  return out;
}

/** Kurztext: Protein je Person für einen Familieneintrag (für die Rezeptkarte). */
export function portionSummary(e: PlanEntry, r: Recipe, diners: Record<string, Diner>): string {
  const per = recipeNutrition(r).perServing.protein;
  return (e.people ?? [])
    .map((id) => {
      const d = diners[id];
      const f = e.portions?.[id] ?? d?.portion ?? 1;
      return `${d?.name ?? id}: ×${String(f).replace('.', ',')} (~${Math.round(per * f)} g Protein)`;
    })
    .join(' · ');
}
