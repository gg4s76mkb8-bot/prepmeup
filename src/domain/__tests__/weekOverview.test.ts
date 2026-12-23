import { SEED_RECIPES } from '../__fixtures__/recipes';
import { generateWeek } from '../planner';
import { Profile, Recipe, WeekPlan } from '../types';
import { defaultProfile } from '../../store/store';
import { dayHeading, excludedRecipes, planIssues, weekGoals, weekRangeLabel } from '../weekOverview';
import { DAY_LONG } from '../dates';
import { checkRecipe, rulesOf } from '../rules';

const byId: Record<string, Recipe> = Object.fromEntries(SEED_RECIPES.map((r) => [r.id, r]));
const profile: Profile = { ...defaultProfile, weightKg: 65, age: 32, sex: 'female' };
const empty: WeekPlan = { weekStart: '2026-12-21', entries: [], batches: [], auto: false } as unknown as WeekPlan;

describe('Wochenübersicht', () => {
  it('Kalenderwoche kompakt, Jahr nur bei Abweichung', () => {
    const now = new Date(2026, 11, 23);
    expect(weekRangeLabel('2026-12-21', now)).toBe('21. – 27. Dezember');
    expect(weekRangeLabel('2026-12-28', now)).toBe('28. Dez. – 3. Jan. 2027');
    expect(dayHeading('2026-12-21', 2, DAY_LONG)).toBe('Mittwoch, 23. Dezember');
  });

  it('Wochenziele: geplante Werte gegen Tagesziel × 7, kein Lob ohne Mahlzeiten', () => {
    const g0 = weekGoals(empty, byId, profile);
    expect(g0.mealCount).toBe(0);
    expect(g0.protein.pct).toBe(0);
    expect(g0.message).toBe('Zeit für eine leckere Woche.');
    const plan = generateWeek({ recipes: SEED_RECIPES, profile, pantry: [], packs: {}, weekStart: '2026-12-21' });
    const g = weekGoals(plan, byId, profile);
    expect(g.mealCount).toBeGreaterThan(0);
    expect(g.protein.goal).toBeGreaterThan(0);
    expect(g.protein.pct).toBeCloseTo(g.protein.value / g.protein.goal);
    expect(['Du bist auf einem guten Weg!', 'Deine Woche nimmt Form an.', 'Mit kleinen Ergänzungen erreichst du deine Ziele.']).toContain(g.message);
  });

  it('Hinweise gebündelt: Konflikt einer eingeplanten Mahlzeit je Rezept einmal, mit Lösung', () => {
    const strict: Profile = { ...profile, rules: { ...profile.rules, strictGluten: true, celiac: true, histamine: 'strict' } };
    const gluten = SEED_RECIPES.find((r) => r.mealTypes.length && checkRecipe(r, rulesOf(strict)).status !== 'ok');
    expect(gluten).toBeDefined();
    const plan = { ...empty, entries: [0, 1].map((d) => ({ id: `e${d}`, day: d, slot: gluten!.mealTypes[0], recipeId: gluten!.id, servings: 1 })) } as WeekPlan;
    const issues = planIssues(plan, byId, strict);
    const conflicts = issues.filter((i) => i.id === `conflict-${gluten!.id}`);
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0].group).toBe('tolerance');
    expect(conflicts[0].text).toContain('Mo, Di');
    expect(conflicts[0].actions.map((a) => a.kind)).toEqual(['swap', 'recipe']);
    expect(new Set(issues.map((i) => i.id)).size).toBe(issues.length);
    // Ausschluss bleibt bestehen: Rezept erscheint in der Liste der ausgeschlossenen
    expect(excludedRecipes(SEED_RECIPES, strict).some((x) => x.recipe.id === gluten!.id)).toBe(true);
  });
});
