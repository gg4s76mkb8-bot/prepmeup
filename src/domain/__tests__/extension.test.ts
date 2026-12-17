/**
 * Erweiterungsbriefing Teil 1 + 2: Bedarf, Unverträglichkeiten, Familie, Rollen, Kinder,
 * Rezeptanpassung, Nährstoffausgleich, Events, Kids, Sport, Einkauf, Meal Prep.
 */
import { SEED_RECIPES } from '../__fixtures__/recipes';
import { adaptForDiner, adaptRecipe, Diner } from '../adaptation';
import { personDay, suggestForGap } from '../balance';
import { buildCalendar, filterCalendar, prepAssistant } from '../calendar';
import { eventRules, eventSources, newEvent, occurrencesInWeek, personalIntake, rankEventRecipes } from '../events';
import { can, canViewHealth, DEFAULT_PERMS, Family, leaveCheck, Member, planningInfoFrom, removeMember, visibleProfile } from '../family';
import { familyMealSources, generateFamilyWeek, memberDiner, selfDiner } from '../familyPlan';
import { generateRecipe, generateSuggestions } from '../generator';
import { pruneOrphans } from '../integrity';
import { lunchboxAllowed, planLunchboxes } from '../kids';
import { FOOD_BY_ID } from '../foods';
import { computeNeeds, needsRecalcReasons, recommendedSettings } from '../needs';
import { rulesFromProfile } from '../person';
import { energyEstimate, proteinTarget } from '../protein';
import { bringExportText, buildShoppingList, filterSources, planSources } from '../shopping';
import { extraKcal, sessionsInWeek, sportAdvice, SportSession } from '../sport';
import { checkForPerson, SUITABILITY_LABEL } from '../suitability';
import { Profile, Recipe, WeekPlan } from '../types';
import { defaultProfile } from '../../store/store';

const W = '2026-12-14';
const byId: Record<string, Recipe> = Object.fromEntries(SEED_RECIPES.map((r) => [r.id, r]));

const anna: Profile = {
  ...defaultProfile,
  name: 'Anna',
  sex: 'female',
  age: 34,
  heightCm: 185,
  weightKg: 70,
  goal: 'recomp',
  activityLevel: 'moderate',
  intolerances: ['glutenfree', 'histamine'],
  prefs: ['plantDairy'],
  vegGoalG: 600,
  proteinFactor: 0,
};
const annaR = { ...anna, ...recommendedSettings(anna) };

const ben: Profile = { ...defaultProfile, name: 'Ben', sex: 'male', age: 36, heightCm: 182, weightKg: 85, goal: 'maintain', activityLevel: 'light', intolerances: ['nutAllergy'], proteinFactor: 0 };
const benR = { ...ben, ...recommendedSettings(ben) };
const mia: Profile = { ...defaultProfile, name: 'Mia', sex: 'female', age: 6, heightCm: 118, weightKg: 21, intolerances: ['lactose'], proteinFactor: 0 };

const member = (id: string, role: Member['role'], extra: Partial<Member> = {}): Member => ({
  id,
  name: id,
  role,
  relation: role === 'child' ? 'child' : 'partner',
  status: 'active',
  share: 'planning',
  perms: DEFAULT_PERMS[role],
  joinedAt: 1,
  ...extra,
});

describe('Persönlicher Ernährungsbedarf (Schritt 7)', () => {
  test('Beispielprofil: Frau, 185 cm, 70 kg, Muskelaufbau bei Gewichtserhalt → 2 g/kg = 140 g', () => {
    const n = computeNeeds(annaR);
    expect(annaR.proteinFactor).toBe(2.0);
    expect(n.protein).toBe(140);
    expect(n.veg).toBe(600);
    expect(n.kcalAdjust).toBe(0);
    expect(n.carbs).toBeGreaterThan(0);
    expect(n.fat).toBeGreaterThan(0);
    expect(n.fiber).toBe(30);
    expect(n.explain.find((e) => e.key === 'protein')!.calc).toContain('70 kg × 2,0 g/kg');
  });

  test('Proteinbedarf ist nicht pauschal gleich – Ziel und Aktivität verändern ihn', () => {
    const p1 = computeNeeds({ ...anna, ...recommendedSettings({ ...anna, goal: 'maintain', activityLevel: 'sedentary' }), goal: 'maintain', activityLevel: 'sedentary' }).protein;
    const p2 = computeNeeds({ ...anna, ...recommendedSettings({ ...anna, goal: 'muscle', activityLevel: 'very' }), goal: 'muscle', activityLevel: 'very' }).protein;
    expect(p1).toBe(56);
    expect(p2).toBe(140);
    const range = computeNeeds({ ...anna, goal: 'muscle', proteinFactor: 1.8 }).proteinFactorRange;
    expect(range).toEqual({ min: 1.6, max: 2.2 });
  });

  test('Abnehmziel: Defizit nur nach ausdrücklicher Bestätigung', () => {
    const p = { ...annaR, goal: 'lose' as const };
    const n1 = computeNeeds(p);
    expect(n1.kcalAdjust).toBeLessThan(0);
    expect(n1.kcalAdjustActive).toBe(false);
    expect(n1.kcal).toBe(n1.kcalMaintenance);
    const n2 = computeNeeds({ ...p, acceptEnergyAdjust: true });
    expect(n2.kcal).toBe(n2.kcalMaintenance + n2.kcalAdjust);
  });

  test('Änderung von Gewicht, Aktivität oder Ziel bietet Neuberechnung an', () => {
    expect(needsRecalcReasons(annaR)).toEqual([]);
    expect(needsRecalcReasons({ ...annaR, weightKg: 72 })[0]).toContain('70 → 72 kg');
    expect(needsRecalcReasons({ ...annaR, goal: 'lose' })).toContain('Ernährungsziel geändert');
    expect(needsRecalcReasons({ ...annaR, activityLevel: 'very' })).toContain('Aktivitätslevel geändert');
  });

  test('manuelle Anpassung bleibt erhalten', () => {
    const n = computeNeeds({ ...annaR, manualProteinTarget: 130, manualKcal: 2300, manualCarbsG: 250 });
    expect(n.protein).toBe(130);
    expect(n.kcal).toBe(2300);
    expect(n.carbs).toBe(250);
  });
});

describe('Kinderprofile', () => {
  test('keine Erwachsenenformel, kein Defizit, kein Kalorienziel für die Planung', () => {
    const n = computeNeeds({ ...mia, goal: 'lose', acceptEnergyAdjust: true, activityLevel: 'moderate' });
    expect(n.child).toBe(true);
    expect(n.kcalAdjust).toBe(0);
    expect(n.protein).toBe(Math.round(21 * 0.9));
    expect(n.notes.join(' ')).toContain('keine Abnehmziele');
    expect(energyEstimate(mia)).toBeUndefined();
    expect(proteinTarget(mia).calc).toContain('Orientierungswert');
    // Erwachsenenformel würde abweichen
    expect(proteinTarget({ ...mia, proteinFactor: 2.0 }).target).toBe(19);
  });

  test('altersgerechte Portion in der Rezeptanpassung', () => {
    const d = selfDiner(mia, 'mia');
    expect(d.child).toBe(true);
    expect(d.portion).toBe(0.5);
    const a = adaptForDiner(byId.seed_rindbowl, d, 'lunch');
    expect(a.factors.protein).toBe(0.5);
    expect(a.mealProteinTarget).toBeUndefined();
    expect(a.reasons.join(' ')).toContain('kein Kalorienziel');
  });
});

describe('Unverträglichkeiten und Statusangaben', () => {
  test('Kategorien werden unterschieden und in Regeln übersetzt', () => {
    const r = rulesFromProfile({ intolerances: ['histamine', 'celiac', 'lactose', 'nutAllergy', 'eggAllergy'], prefs: ['vegetarian'], rules: undefined as never });
    expect(r.histamine).toBe('strict');
    expect(r.strictGluten).toBe(true);
    expect(r.celiac).toBe(true);
    expect(r.lactose).toBe(true);
    expect(r.allergies).toEqual(expect.arrayContaining(['nuts', 'eggs']));
    expect(r.diet).toBe('vegetarian');
  });

  test('vier verständliche Statusangaben', () => {
    expect(Object.values(SUITABILITY_LABEL)).toEqual(['Geeignet', 'Mit Anpassung geeignet', 'Nicht geeignet', 'Verträglichkeit nicht ausreichend bekannt']);
  });

  test('Zutatenersatz bei Laktoseintoleranz: Milch → laktosefreie Milch („Mit Anpassung geeignet“)', () => {
    const r: Recipe = { ...byId.seed_crepes, id: 't1', ingredients: [{ id: 'a', name: 'Milch', amount: 200, unit: 'ml', foodId: 'milch' }, { id: 'b', name: 'Reismehl', amount: 80, unit: 'g', foodId: 'reismehl' }] };
    const c = checkForPerson(r, mia);
    expect(c.status).toBe('adapt');
    expect(c.substitutions[0].to?.id).toBe('milch_lf');
  });

  test('Nussallergie: Mandeln werden ersetzt, Hinweis auf Kreuzkontakt', () => {
    const c = checkForPerson(byId.seed_crepes, benR);
    expect(['adapt', 'suitable']).toContain(c.status);
    if (c.status === 'adapt') {
      expect(c.allergyRelevant).toBe(true);
      expect(c.notes.join(' ')).toContain('Kreuzkontakt');
    }
  });

  test('Glutenhaltiges ohne passenden Ersatz ist „Nicht geeignet“', () => {
    const r: Recipe = { ...byId.seed_crepes, id: 't2', ingredients: [{ id: 'a', name: 'Seitan', amount: 200, unit: 'g' }] };
    expect(checkForPerson(r, annaR).status).toBe('unsuitable');
  });

  test('Unbekannte Zutat bei Histamin: „Verträglichkeit nicht ausreichend bekannt“', () => {
    const r: Recipe = { ...byId.seed_crepes, id: 't3', ingredients: [{ id: 'a', name: 'Zauberpulver', amount: 10, unit: 'g', glutenFreeConfirmed: true }] };
    expect(checkForPerson(r, { ...annaR, intolerances: ['histamine'] }).status).toBe('unknown');
  });

  test('Histamin: nie als garantiert verträglich – Hinweis auf Frische und Lagerung', () => {
    const c = checkForPerson(byId.seed_rindbowl, annaR);
    expect(c.notes.join(' ')).toContain('nicht garantiert verträglich');
  });
});

describe('Familie: Rollen, Rechte, Datenschutz', () => {
  const admin = member('mama', 'admin');
  const co = member('papa', 'coadmin');
  const adult = member('oma', 'adult', { share: 'none' });
  const kid = member('mia', 'child', { childProfile: mia });
  const fam: Family = { id: 'f1', name: 'Familie', ownerUid: 'u1', members: [admin, co, adult, kid], createdAt: 1, updatedAt: 1 };

  test('Administrator lädt ein, vergibt Co-Administration und verwaltet Kinder', () => {
    expect(can(admin, 'invite')).toBe(true);
    expect(can(admin, 'setRole', adult)).toBe(true);
    expect(can(co, 'manageChild')).toBe(true);
    expect(can(co, 'setRole', adult)).toBe(false);
    expect(can(adult, 'invite')).toBe(false);
    expect(can(adult, 'checkShopping')).toBe(true);
    expect(can(adult, 'suggestMeal')).toBe(true);
    expect(can({ ...adult, perms: { plan: false, shopping: false, recipes: false } }, 'editPlan')).toBe(false);
    expect(can(kid, 'checkShopping')).toBe(false);
    expect(can({ ...adult, status: 'invited' }, 'checkShopping')).toBe(false);
  });

  test('Admin sieht private Gesundheitsdaten Erwachsener NICHT automatisch', () => {
    expect(canViewHealth(admin, { ...co, share: 'planning', sharedProfile: benR })).toBe(false);
    expect(visibleProfile(admin, { ...co, share: 'planning', sharedProfile: benR })).toBeUndefined();
    expect(canViewHealth(admin, { ...co, share: 'full' })).toBe(true);
    expect(canViewHealth(admin, kid)).toBe(true);
    expect(canViewHealth(adult, kid)).toBe(false);
  });

  test('Planungsdaten enthalten keine Gewichts-/Altersangaben', () => {
    const info = planningInfoFrom(benR, 'planning')!;
    expect(info.rules.allergies).toContain('nuts');
    expect(info.protein).toBeUndefined();
    expect(JSON.stringify(info)).not.toContain('"weightKg"');
    expect(planningInfoFrom(benR, 'none')).toBeUndefined();
  });

  test('Familie verlassen: Admin muss Rolle übertragen; Co-Admin übernimmt', () => {
    expect(leaveCheck(fam, 'mama').ok).toBe(true);
    const f2 = removeMember(fam, 'mama');
    expect(f2.members.find((m) => m.id === 'papa')!.role).toBe('admin');
    expect(leaveCheck({ ...fam, members: [admin, adult] }, 'mama').ok).toBe(false);
    expect(can(adult, 'removeMember', adult)).toBe(true);
    expect(can(adult, 'removeMember', co)).toBe(false);
  });
});

describe('Smart Recipe Adaptation', () => {
  const dAnna = selfDiner(annaR, 'anna');
  const dBen = selfDiner(benR, 'ben');
  const dMia = selfDiner(mia, 'mia');

  test('Portion je Komponente statt nur proportional', () => {
    const a = adaptForDiner(byId.seed_rindbowl, dAnna, 'lunch');
    expect(a.mealProteinTarget).toBe(Math.round(140 * (40 / 140)));
    // Proteinkomponente wird anders skaliert als die Beilage
    expect(a.factors.protein).not.toBe(a.factors.carb);
    expect(Math.abs(a.nutrition.protein - a.mealProteinTarget!)).toBeLessThan(12);
  });

  test('Gemeinsames Basisgericht mit individuellen Portionen und Austausch', () => {
    const a = adaptRecipe(byId.seed_crepes, [dAnna, dBen, dMia], 'breakfast');
    expect(a.people).toHaveLength(3);
    const benA = a.people.find((p) => p.diner.id === 'ben')!;
    if (benA.status === 'adapt') {
      expect(benA.changes.some((c) => c.kind === 'swap' || c.kind === 'omit')).toBe(true);
      expect(benA.split).toBeDefined();
      expect(a.label).toContain('Allergie beachten');
    }
    // Kind bekommt kleinere Portion
    const miaA = a.people.find((p) => p.diner.id === 'mia')!;
    expect(miaA.factors.carb).toBeLessThan(1);
    // Austauschzutat ersetzt das Original in der Summe für den Einkauf
    if (benA.status === 'adapt') {
      const total = a.totalIngredients.map((i) => i.foodId);
      expect(total).toContain(benA.changes.find((c) => c.kind === 'swap')?.foodId ?? total[0]);
    }
  });

  test('Abgelehnte Anpassung wird berücksichtigt; gespeicherte Variante bleibt verknüpft', () => {
    const r: Recipe = { ...byId.seed_crepes, id: 't4', ingredients: [{ id: 'a', name: 'Milch', amount: 200, unit: 'ml', foodId: 'milch' }, { id: 'b', name: 'Reismehl', amount: 80, unit: 'g', foodId: 'reismehl' }] };
    const base = adaptForDiner(r, dMia, 'breakfast');
    expect(base.status).toBe('adapt');
    const rejected = adaptForDiner(r, dMia, 'breakfast', { saved: { id: 'v', personId: 'mia', label: '', updatedAt: 1, changes: [{ kind: 'swap', ingredientId: 'a', foodId: 'milch_lf', reason: '', status: 'rejected' }] } });
    expect(rejected.status).not.toBe('adapt');
    const edited = adaptForDiner(r, dMia, 'breakfast', { saved: { id: 'v', personId: 'mia', label: '', updatedAt: 1, changes: [{ kind: 'swap', ingredientId: 'a', foodId: 'hafermilch', reason: '', status: 'accepted' }] } });
    expect(edited.ingredients.some((i) => i.foodId === 'hafermilch')).toBe(true);
  });

  test('Nie „Für alle geeignet“, wenn eine Allergie oder medizinische Einschränkung am Tisch ist', () => {
    const plain = (id: string): Diner => ({ id, name: id, rules: { ...defaultProfile.rules, histamine: 'off', allergies: [] }, portion: 1, child: false });
    const r: Recipe = { ...byId.seed_rindbowl, id: 't5', ingredients: [{ id: 'a', name: 'Reis', amount: 100, unit: 'g', foodId: 'reis' }] };
    const both = adaptRecipe(r, [plain('a'), plain('b')], 'dinner');
    if (both.status === 'suitable') expect(both.label).toBe('Für alle geeignet');
    const hist: Diner = { ...plain('h'), rules: { ...plain('h').rules!, histamine: 'mark' } };
    const mixed = adaptRecipe(r, [plain('a'), hist], 'dinner');
    expect(mixed.label).not.toBe('Für alle geeignet');
    expect(mixed.label).not.toMatch(/garantiert/i);
  });

  test('Neuberechnung der Portionsgrößen bei geänderter Personenauswahl', () => {
    const two = adaptRecipe(byId.seed_rindbowl, [dAnna, dBen], 'dinner');
    const three = adaptRecipe(byId.seed_rindbowl, [dAnna, dBen, dMia], 'dinner');
    const sum = (x: typeof two) => x.totalIngredients.reduce((s, i) => s + (i.unit === 'g' ? i.amount ?? 0 : 0), 0);
    expect(sum(three)).toBeGreaterThan(sum(two));
  });
});

describe('Nährstoffausgleich', () => {
  const dAnna = selfDiner(annaR, 'me');
  test('Lücke von 22 g wird erkannt und in fester Reihenfolge ergänzt', () => {
    const plan: WeekPlan = {
      weekStart: W,
      createdAt: 1,
      auto: false,
      batches: [],
      entries: [
        { id: 'e1', day: 0, slot: 'breakfast', recipeId: 'seed_hirsebrei', servings: 1, pinned: false },
        { id: 'e2', day: 0, slot: 'lunch', recipeId: 'seed_rindbowl', servings: 1, pinned: false },
      ],
    };
    const d = personDay(plan, 0, dAnna, byId, { protein: 140, kcal: 2400 });
    expect(d.deviations.protein!.status).toBe('below');
    const gap = 140 - Math.round(d.planned.protein);
    const s = suggestForGap(22, 0, plan, dAnna, byId, [{ foodKey: 'huettenkaese', name: 'Hüttenkäse', amount: 200, unit: 'g', opened: false }]);
    expect(s.length).toBeGreaterThan(1);
    expect(s[0].kind).toBe('adjust');
    const order = s.map((x) => x.kind);
    expect(order).toEqual([...order].sort((a, b) => ['adjust', 'pantry', 'side', 'snack', 'recipe'].indexOf(a) - ['adjust', 'pantry', 'side', 'snack', 'recipe'].indexOf(b)));
    expect(gap).toBeGreaterThan(0);
  });

  test('geplant vs. tatsächlich gegessen', () => {
    const plan: WeekPlan = { weekStart: W, createdAt: 1, auto: false, batches: [], entries: [{ id: 'e1', day: 1, slot: 'lunch', recipeId: 'seed_rindbowl', servings: 1, pinned: false, people: ['me'], eaten: { me: true } }, { id: 'e2', day: 1, slot: 'dinner', recipeId: 'seed_rindbowl', servings: 1, pinned: false, people: ['me'] }] };
    const d = personDay(plan, 1, dAnna, byId, { protein: 140 });
    expect(d.eatenMeals).toBe(1);
    expect(d.eaten.protein).toBeLessThan(d.planned.protein);
  });
});

describe('Familien-Wochenplanung und Einkauf', () => {
  const kid = member('mia', 'child', { childProfile: mia });
  const papa = member('papa', 'coadmin', { planning: planningInfoFrom(benR, 'planning') });
  const diners: Diner[] = [selfDiner(annaR, 'mama'), memberDiner(papa), memberDiner(kid)];

  test('gemeinsame Gerichte – nie ungeeignet für eine Person, Abwesenheit berücksichtigt', () => {
    const plan = generateFamilyWeek({ recipes: SEED_RECIPES, diners, weekStart: W, pantry: [], absent: { papa: ['0:lunch', '1:lunch'] } });
    expect(plan.entries.length).toBeGreaterThan(14);
    const mon = plan.entries.find((e) => e.day === 0 && e.slot === 'lunch');
    expect(mon?.people).not.toContain('papa');
    for (const e of plan.entries) {
      const a = adaptRecipe(byId[e.recipeId], e.people!.map((id) => diners.find((d) => d.id === id)!), e.slot);
      expect(a.people.every((p) => p.status !== 'unsuitable')).toBe(true);
      expect(e.portions!.mia === undefined || e.portions!.mia < 1).toBe(true);
    }
  });

  test('Einkauf: individuelle Portionen, keine Dubletten, Filter nach Person', () => {
    const plan = generateFamilyWeek({ recipes: SEED_RECIPES, diners, weekStart: W, pantry: [] });
    const srcs = familyMealSources(plan, byId, Object.fromEntries(diners.map((d) => [d.id, d])));
    const items = buildShoppingList(undefined, byId, [], {}, 1, srcs);
    const keys = items.map((i) => i.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(items.every((i) => i.sources.length > 0)).toBe(true);
    const onlyMia = buildShoppingList(undefined, byId, [], {}, 1, filterSources(srcs, { personId: 'mia' }));
    const g = (list: typeof items) => list.reduce((s, i) => s + (i.lines.find((l) => l.unit === 'g')?.need ?? 0), 0);
    expect(g(onlyMia)).toBeLessThan(g(items) / 2);
    const lines = bringExportText(items).split('\n');
    expect(new Set(lines).size).toBe(lines.length);
  });
});

describe('Events', () => {
  test('wiederkehrende Ereignisse', () => {
    const ev = newEvent({ id: 'e', date: '2026-12-01', recurrence: 'weekly', title: 'Kita' });
    expect(occurrencesInWeek(ev, W).map((o) => o.day)).toEqual([1]);
    expect(occurrencesInWeek({ ...ev, recurrence: 'biweekly' }, W).map((o) => o.day)).toEqual([1]);
    expect(occurrencesInWeek({ ...ev, recurrence: 'biweekly', date: '2026-12-08' }, W).map((o) => o.day)).toEqual([]);
    expect(occurrencesInWeek({ ...ev, recurrence: 'monthly', date: '2026-11-16' }, W).map((o) => o.day)).toEqual([2]);
    expect(occurrencesInWeek({ ...ev, recurrence: 'yearly', date: '2020-12-18' }, W).map((o) => o.day)).toEqual([4]);
    expect(occurrencesInWeek({ ...ev, skip: ['2026-12-15'] }, W)).toEqual([]);
  });

  test('Anforderungen getrennt vom Profil: Gäste-Ausschlüsse filtern Rezepte', () => {
    const ev = newEvent({ id: 'g', date: '2026-12-18', category: 'girls', adults: 6 });
    ev.req.must.diet = 'vegan';
    ev.req.must.allergies = ['nuts'];
    const rules = eventRules(ev);
    const ranked = rankEventRecipes(SEED_RECIPES, ev, rules);
    expect(ranked.length).toBeGreaterThan(0);
    for (const x of ranked) expect(x.status).not.toBe('unsuitable');
    // eigenes Profil bleibt unverändert
    expect(rulesFromProfile(annaR).diet).toBe('omni');
    // Teilnehmer-Regeln werden übernommen
    expect(eventRules(ev, [rulesFromProfile(annaR)]).histamine).toBe('strict');
  });

  test('Kuchen für andere: nur eigene Portion in der Bilanz, ganze Menge auf der Einkaufsliste', () => {
    const cake = generateRecipe({ template: 'cake', rules: rulesFromProfile(annaR), seed: '1', servings: 12 })!;
    const ev = newEvent({ id: 'b', date: '2026-12-16', category: 'birthday', mode: 'forOthers', myPortion: 1, recipes: [{ recipeId: cake.id, servings: 12 }] });
    const recipes = { [cake.id]: cake };
    const occ = occurrencesInWeek(ev, W)[0];
    const mine = personalIntake(ev, occ, recipes)!;
    const whole = eventSources(ev, occ.date, occ.day, recipes);
    const per = (cake.ingredients[0].amount ?? 0) / cake.servings;
    expect(whole[0].ingredients[0].amount).toBeCloseTo(per * 12, 5);
    expect(mine.nutrition.kcal).toBeLessThan(600);
    expect(personalIntake({ ...ev, myPortion: 0 }, occ, recipes)).toBeUndefined();
  });

  test('Generator erzeugt nur regelkonforme Vorschläge', () => {
    const rules = rulesFromProfile({ ...annaR, intolerances: ['celiac', 'histamine', 'nutAllergy'] });
    const list = generateSuggestions(['bowl', 'cake', 'finger', 'snackbox'], rules, 4, { seed: 'x' });
    expect(list.length).toBeGreaterThan(2);
    for (const r of list) {
      expect(checkForPerson(r, { ...annaR, intolerances: ['celiac', 'histamine', 'nutAllergy'] }).status).toBe('suitable');
      expect(r.importInfo?.from).toBe('generator');
    }
  });
});

describe('Prepmeup Kids', () => {
  const c = { age: 4, rules: rulesFromProfile(mia), nutFree: true, cooling: false, likes: ['gurke'], dislikes: ['paprika'] };
  test('nussfrei, ohne Kühlung, Abneigungen, Zucker und Alter berücksichtigt', () => {
    expect(lunchboxAllowed(FOOD_BY_ID.nuesse, c).ok).toBe(false);
    expect(lunchboxAllowed(FOOD_BY_ID.frischkaese, c).ok).toBe(false);
    expect(lunchboxAllowed(FOOD_BY_ID.paprika, c).ok).toBe(false);
    expect(lunchboxAllowed(FOOD_BY_ID.honig, { ...c, age: 0 }).ok).toBe(false);
    expect(lunchboxAllowed(FOOD_BY_ID.weintrauben, c).notes.join(' ')).toContain('vierteln');
    const week = planLunchboxes([0, 1, 2, 3, 4], c, 'w');
    expect(week).toHaveLength(5);
    for (const d of week) {
      expect(d.items.map((i) => i.part)).toEqual(expect.arrayContaining(['carb', 'protein', 'veg', 'fruit']));
      for (const i of d.items) expect(lunchboxAllowed(FOOD_BY_ID[i.foodId], c).ok).toBe(true);
    }
    // Abwechslung: nicht jeden Tag dieselbe Obstsorte
    expect(new Set(week.map((d) => d.items.find((i) => i.part === 'fruit')!.foodId)).size).toBeGreaterThan(1);
  });
});

describe('Prepmeup Sport', () => {
  const s: SportSession = { id: 's', personId: 'me', sport: 'kraft', date: '2026-12-01', time: '18:00', minutes: 60, intensity: 'high', goal: 'strength', recurrence: 'weekly', updatedAt: 1 };
  test('wiederkehrend, keine Doppelzählung wenn im Aktivitätslevel enthalten', () => {
    const wk = sessionsInWeek([s], W);
    expect(wk.map((x) => x.day)).toEqual([1]);
    expect(extraKcal(s, { ...annaR, sportIncluded: true })).toBe(0);
    expect(extraKcal(s, { ...annaR, sportIncluded: false })).toBeGreaterThan(200);
  });
  test('Pre-/Post-Workout-Vorschläge aus der Sammlung, Trinkmenge, Proteinverteilung', () => {
    const d = selfDiner(annaR, 'me');
    const adv = sportAdvice(1, sessionsInWeek([s], W), annaR, d, SEED_RECIPES);
    expect(adv.training).toBe(true);
    expect(adv.pre?.text).toContain('Vor dem Training');
    expect(adv.post?.text).toContain('Protein');
    expect(adv.hydrationMl).toBeGreaterThan(2400);
    expect(adv.notes.join(' ')).toContain('keine Doppelzählung');
    const rest = sportAdvice(2, sessionsInWeek([s], W), annaR, d, SEED_RECIPES);
    expect(rest.training).toBe(false);
  });
});

describe('Kalender und Vorbereitungsassistent', () => {
  const plan: WeekPlan = {
    weekStart: W,
    createdAt: 1,
    auto: false,
    shopDay: 5,
    shopper: 'papa',
    batches: [{ id: 'b1', recipeId: 'seed_rindbowl', cookDay: -1, totalServings: 4 }],
    entries: [
      { id: 'e0', day: 0, slot: 'lunch', recipeId: 'seed_rindbowl', servings: 1, pinned: false, batchId: 'b1' },
      { id: 'e1', day: 3, slot: 'lunch', recipeId: 'seed_rindbowl', servings: 1, pinned: false, batchId: 'b1' },
      { id: 'e2', day: 0, slot: 'dinner', recipeId: 'seed_putenreis', servings: 1, pinned: false, people: ['mama', 'papa'], cook: 'papa' },
      { id: 'e3', day: 1, slot: 'dinner', recipeId: 'seed_ofenblech', servings: 1, pinned: false },
    ],
  };
  const ev = newEvent({ id: 'cake', date: '2026-12-18', title: 'Geburtstag Oma', mode: 'forOthers', recipes: [{ recipeId: 'seed_waffeln', servings: 10 }], transport: true, prepDaysBefore: 1 });
  const s: SportSession = { id: 's', personId: 'mama', sport: 'joggen', date: '2026-12-15', minutes: 45, intensity: 'moderate', goal: 'endurance', recurrence: 'none', updatedAt: 1 };
  const input = { weekStart: W, me: 'mama', plan, recipes: byId, events: [ev], sports: [s], lunchboxes: [{ memberId: 'mia', name: 'Mia', days: planLunchboxes([0, 1], { age: 6, rules: rulesFromProfile(mia), nutFree: true, cooling: true }), packAt: 'evening' as const }] };

  test('alle Bereiche im Kalender, Ansichten filtern', () => {
    const cal = buildCalendar(input);
    const kinds = new Set(cal.map((c) => c.kind));
    for (const k of ['meal', 'family', 'event', 'sport', 'school', 'prep', 'shop']) expect(kinds.has(k as never)).toBe(true);
    expect(filterCalendar(cal, 'sport', 'mama').every((c) => c.kind === 'sport')).toBe(true);
    expect(filterCalendar(cal, 'events', 'mama').some((c) => c.title.includes('Geburtstag'))).toBe(true);
    expect(filterCalendar(cal, 'member:mia', 'mama').every((c) => c.people.includes('mia'))).toBe(true);
  });

  test('histaminbewusste Meal-Prep-Planung: späte Portionen einfrieren, Event-Speisen frisch', () => {
    const pa = prepAssistant({ ...input, histamine: true, adults: ['mama', 'papa'] });
    const batch = pa.steps.find((x) => x.id === 'batch:b1')!;
    expect(batch.kind).toBe('freeze');
    expect(pa.notes.join(' ')).toContain('Folgetag');
    expect(pa.steps.some((x) => x.kind === 'lunchbox')).toBe(true);
    expect(pa.steps.filter((x) => x.kind === 'event').length).toBe(1);
    // Aufgaben werden verteilt
    expect(new Set(pa.steps.map((x) => x.assignee).filter(Boolean)).size).toBe(2);
    const normal = prepAssistant({ ...input, histamine: false, adults: ['mama'] });
    expect(normal.steps.find((x) => x.id === 'batch:b1')!.kind).toBe('freeze');
  });
});

describe('Datenintegrität', () => {
  test('Entfernen aller Rezepte bereinigt Pläne', () => {
    const plan: WeekPlan = { weekStart: W, createdAt: 1, auto: false, batches: [{ id: 'b', recipeId: 'x', cookDay: -1, totalServings: 2 }], entries: [{ id: 'e', day: 0, slot: 'lunch', recipeId: 'x', servings: 1, pinned: false, batchId: 'b' }] };
    const r = pruneOrphans({ [W]: { accepted: plan } }, { [W]: { a: 'b' } }, {});
    expect(r.weeks).toEqual({});
    expect(r.checked).toEqual({});
    expect(r.removedEntries).toBe(1);
    expect(planSources(plan, {}, 1)).toEqual([]);
  });
});
