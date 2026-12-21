/** Ernährungspräferenz „Wenig Fleisch“ */
import { SEED_RECIPES } from '../__fixtures__/recipes';
import { adaptForDiner } from '../adaptation';
import { generateFamilyWeek, selfDiner } from '../familyPlan';
import { isMeatRecipe, lowMeatActive, meatAlternativeFor, meatBudget, meatMealCount, proteinAlternatives } from '../lowMeat';
import { planHints, weekSummary, generateWeek } from '../planner';
import { rulesFromProfile, DIET_PREFS } from '../person';
import { defaultRules } from '../rules';
import { Profile, Recipe } from '../types';
import { defaultProfile } from '../../store/store';

const week = '2026-12-14';
const base: Profile = { ...defaultProfile, name: 'Alex', sex: 'male', age: 34, weightKg: 80, heightCm: 180, activityLevel: 'moderate', onboarded: true };
const low = (over: Partial<Profile> = {}): Profile => ({ ...base, prefs: ['lowMeat', 'highProtein', 'lowSugar'], ...over });
const byId = Object.fromEntries(SEED_RECIPES.map((r) => [r.id, r])) as Record<string, Recipe>;
// Rezeptauswahl, in der Fleischgerichte eine echte Option sind: alle Fleischgerichte, Frühstück/Snacks
// und nur wenige fleischlose Hauptgerichte
const MAINS = SEED_RECIPES.filter((r) => !isMeatRecipe(r) && (r.mealTypes.includes('lunch') || r.mealTypes.includes('dinner')));
const POOL = SEED_RECIPES.filter((r) => isMeatRecipe(r) || !(r.mealTypes.includes('lunch') || r.mealTypes.includes('dinner')) || MAINS.slice(0, 3).includes(r));
const plan = (p: Profile, seed = '0') => generateWeek({ recipes: POOL, profile: p, pantry: [], packs: {}, weekStart: week, seed });

test('eigene Auswahl „Wenig Fleisch“, kombinierbar mit „Proteinreich“ und „Zuckerarm“', () => {
  expect(DIET_PREFS.find((d) => d.id === 'lowMeat')?.label).toBe('Wenig Fleisch');
  const p = low();
  expect(lowMeatActive(p)).toBe(true);
  expect(rulesFromProfile(p).lowSugar).toBe(true);
  // kein Ausschluss von Fleisch in den Regeln
  expect(rulesFromProfile(p).diet).toBe('omni');
  // vegetarisch/vegan schließt Fleisch ohnehin aus → kein Budget
  expect(meatBudget({ prefs: ['lowMeat', 'vegetarian'] })).toBeUndefined();
});

test('Budget: Standard 3, wählbar 1–7', () => {
  expect(meatBudget(low())).toBe(3);
  expect(meatBudget(low({ meatMealsPerWeek: 1 }))).toBe(1);
  expect(meatBudget(low({ meatMealsPerWeek: 0 }))).toBe(1);
  expect(meatBudget(low({ meatMealsPerWeek: 12 }))).toBe(7);
  expect(meatBudget(base)).toBeUndefined();
});

test('Wochenplan: überwiegend fleischlos, Budget eingehalten, Fleisch nicht ausgeschlossen', () => {
  expect(SEED_RECIPES.filter(isMeatRecipe).length).toBeGreaterThan(0);
  const free = SEED_RECIPES.filter((r) => !isMeatRecipe(r));
  expect(free.length).toBeGreaterThan(0);
  let anyMeat = false;
  for (const seed of ['0', '1', '2', '3']) {
    for (const n of [1, 3, 5]) {
      const p = low({ meatMealsPerWeek: n });
      const w = plan(p, seed);
      const meat = meatMealCount(w.entries, byId);
      expect(meat).toBeLessThanOrEqual(n);
      expect(meat).toBeLessThan(w.entries.length / 2);
      if (meat > 0) anyMeat = true;
    }
  }
  expect(anyMeat).toBe(true);
  // ohne Präferenz gibt es (mit diesen Rezepten) mehr Fleisch
  const normal = meatMealCount(plan(base).entries, byId);
  expect(normal).toBeGreaterThan(meatMealCount(plan(low({ meatMealsPerWeek: 1 })).entries, byId));
});

test('Proteinbedarf wird weiterhin erreicht', () => {
  const ref = weekSummary(plan(base), byId, base);
  const p = low({ meatMealsPerWeek: 2 });
  const s = weekSummary(plan(p), byId, p);
  const below = (x: typeof s) => x.days.filter((d) => d.mealCount > 0 && d.protein.status === 'below').length;
  expect(below(s)).toBeLessThanOrEqual(below(ref));
  expect(planHints(plan(p), byId, p).some((h) => h.startsWith('Wenig Fleisch:'))).toBe(true);
});

test('alternative Proteinquellen passend zu Unverträglichkeiten', () => {
  const all = proteinAlternatives(low()).map((a) => a.food.id);
  expect(all).toEqual(expect.arrayContaining(['linsen', 'kichererbsen', 'tofu', 'ei']));
  const soy = low({ intolerances: ['soyAllergy'] });
  const noSoy = proteinAlternatives(soy).map((a) => a.food.id);
  expect(noSoy).not.toContain('tofu');
  expect(noSoy).not.toContain('edamame');
  const egg = proteinAlternatives(low({ intolerances: ['eggAllergy', 'milkAllergy'] })).map((a) => a.food.id);
  expect(egg).not.toContain('ei');
  expect(egg).not.toContain('huettenkaese');
  const vegan = proteinAlternatives({ prefs: ['vegan'], rules: defaultRules() }).map((a) => a.food.id);
  expect(vegan.every((id) => !['ei', 'huettenkaese', 'lachs'].includes(id))).toBe(true);
  // Ersatz für Hackfleisch ohne Soja: Linsen
  expect(meatAlternativeFor({ id: 'i', name: 'Rinderhack', foodId: 'rinderhack', amount: 200, unit: 'g' }, rulesFromProfile(soy))?.id).toBe('linsen');
});

test('Familiengericht: fleischreduzierte Variante mit gleichem Protein', () => {
  const meatDish = SEED_RECIPES.find((r) => isMeatRecipe(r) && r.mealTypes.includes('dinner'))!;
  const me = selfDiner(low());
  const normal = adaptForDiner(meatDish, { ...me, lowMeat: false }, 'dinner');
  const a = adaptForDiner(meatDish, me, 'dinner');
  const reduce = a.changes.find((c) => c.kind === 'reduce');
  expect(reduce?.factor).toBe(0.5);
  expect(a.changes.some((c) => c.kind === 'add')).toBe(true);
  const meatG = (x: typeof a) => x.ingredients.filter((i) => meatDish.ingredients.some((o) => o.id === i.id && isMeatRecipe({ ingredients: [o] }))).reduce((s, i) => s + (i.amount ?? 0), 0);
  expect(meatG(a)).toBeCloseTo(meatG(normal) / 2, 0);
  expect(a.nutrition.protein).toBeGreaterThan(normal.nutrition.protein * 0.85);
  // abgelehnt → bleibt beim Original
  const rejected = adaptForDiner(meatDish, me, 'dinner', { saved: { id: 'v', personId: me.id, label: '', updatedAt: 1, changes: [{ ...reduce!, status: 'rejected' }] } });
  expect(meatG(rejected)).toBeCloseTo(meatG(normal), 0);
});

test('Familienwoche: Fleisch für „Wenig Fleisch“-Personen begrenzt', () => {
  const me = selfDiner(low({ meatMealsPerWeek: 2 }));
  const partner = selfDiner({ ...base, name: 'Sam' }, 'sam');
  const w = generateFamilyWeek({ recipes: SEED_RECIPES, diners: [me, partner], weekStart: week, pantry: [], slots: ['lunch', 'dinner'] });
  const mine = w.entries.filter((e) => e.people?.includes(me.id));
  expect(meatMealCount(mine, byId)).toBeLessThanOrEqual(3);
  const plain = generateFamilyWeek({ recipes: SEED_RECIPES, diners: [selfDiner(base), partner], weekStart: week, pantry: [], slots: ['lunch', 'dinner'] });
  expect(meatMealCount(mine, byId)).toBeLessThanOrEqual(meatMealCount(plain.entries, byId));
});
