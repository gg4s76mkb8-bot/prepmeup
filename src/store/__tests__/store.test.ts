import AsyncStorage from '@react-native-async-storage/async-storage';
import { dayBalance } from '../../domain/planner';
import { buildShoppingList } from '../../domain/shopping';
import { extractInstagramUrl, parseCaption, draftToRecipe } from '../../domain/instagram';
import { weekShareText } from '../../domain/shareText';
import { proteinTarget } from '../../domain/protein';

const W = '2026-12-14';

import { useStore as store } from '../store';
import { SEED_RECIPES } from '../../domain/__fixtures__/recipes';

/** Testrezepte laden (die App selbst startet mit leerer Rezeptdatenbank) */
const loadFixtures = () => store.setState({ recipes: Object.fromEntries(SEED_RECIPES.map((r) => [r.id, { ...r, createdAt: 1, updatedAt: 1 }])) });

/** Simuliert einen Neustart: Arbeitsspeicher leeren, dann aus dem Gerätespeicher laden. */
async function freshStore() {
  await new Promise((r) => setTimeout(r, 10));
  const saved = await AsyncStorage.getItem('prepmeup-v1');
  expect(saved).toBeTruthy();
  // Arbeitsspeicher leeren (wie nach einem App-Neustart) …
  store.setState({ recipes: {}, weeks: {}, checked: {}, pantry: [], hydrated: false });
  // … der Gerätespeicher enthält weiterhin den Stand von vorher
  await AsyncStorage.setItem('prepmeup-v1', saved!);
  await store.persist.rehydrate();
  return store;
}

beforeEach(async () => {
  store.getState().resetAll();
  await new Promise((r) => setTimeout(r, 5));
  await AsyncStorage.clear();
  store.getState().resetAll();
  loadFixtures();
});

it('vollständiger Ablauf: Import → Entwurf korrigieren → speichern → Charge → Einkauf → Bilanz → Teilen → Neustart', async () => {
  let useStore = store;
  const s = () => useStore.getState();

  // Instagram-Link + Caption
  const shared = 'Schau dir das an https://www.instagram.com/reel/C9xYz_12AB/?igsh=abc';
  const url = extractInstagramUrl(shared)!;
  const draft = parseCaption('Protein Pancakes\nZutaten:\n- 100 g Haferflocken\n- 250 g Magerquark\n- 2 Eier\n- Beeren nach Belieben\nZubereitung:\n1. Alles mixen und ausbacken.', url);
  expect(draft.ingredients[3].amount).toBeUndefined();
  // Entwurf korrigieren (Menge ergänzen, Portionen festlegen, Mahlzeit wählen)
  draft.ingredients[3] = { ...draft.ingredients[3], name: 'Beeren', amount: 100, unit: 'g' };
  draft.mealTypes = ['breakfast'];
  const recipe = draftToRecipe(draft, 2);
  s().upsertRecipe(recipe);
  expect(s().recipes[recipe.id].sourceUrl).toBe('https://www.instagram.com/reel/C9xYz_12AB/');

  // Wochenvorschlag + Meal-Prep-Charge: So vorkochen, Mo + Di essen
  s().ensureWeek(W);
  expect(s().weeks[W].draft!.entries).toHaveLength(28);
  s().saveBatch(W, 'draft', { recipeId: 'seed_dal', cookDay: -1, totalServings: 4 }, [
    { day: 0, slot: 'lunch', servings: 1 },
    { day: 1, slot: 'lunch', servings: 1 },
  ]);
  s().addEntry(W, 'draft', 2, 'breakfast', recipe.id, 1);
  s().acceptDraft(W);
  const plan = s().weeks[W].accepted!;
  expect(s().weeks[W].draft).toBeUndefined();
  const batch = plan.batches.find((b) => b.recipeId === 'seed_dal' && b.cookDay === -1)!;
  expect(plan.entries.filter((e) => e.batchId === batch.id).map((e) => [e.day, e.slot])).toEqual([
    [0, 'lunch'],
    [1, 'lunch'],
  ]);
  expect(batch.totalServings).toBe(4);

  // Einkaufsliste: Quark aus dem importierten Rezept ist enthalten
  const items = buildShoppingList(plan, s().recipes, s().pantry, s().packs);
  expect(items.find((i) => i.key === 'magerquark')).toBeTruthy();

  // Proteinbilanz aktualisiert sich beim Tauschen sofort
  const snack = plan.entries.find((e) => e.day === 3 && e.slot === 'snack')!;
  const before = dayBalance(plan, 3, s().recipes, s().profile).nutr.protein;
  const other = snack.recipeId === 'seed_edamame' ? 'seed_apfelnuss' : 'seed_edamame';
  s().swapEntry(W, 'accepted', snack.id, other);
  const after = dayBalance(s().weeks[W].accepted, 3, s().recipes, s().profile).nutr.protein;
  expect(after).not.toBeCloseTo(before, 3);

  // Abgehakte Positionen bleiben, solange sich ihr Bedarf nicht ändert
  const list1 = buildShoppingList(s().weeks[W].accepted, s().recipes, [], {});
  const quark = list1.find((i) => i.key === 'magerquark')!;
  s().toggleChecked(W, quark.key, quark.sig);
  const dinner = s().weeks[W].accepted!.entries.find((e) => e.day === 6 && e.slot === 'dinner')!;
  s().setServings(W, 'accepted', dinner.id, dinner.servings + 1); // Planänderung, die Quark nicht betrifft
  const quark2 = buildShoppingList(s().weeks[W].accepted, s().recipes, [], {}).find((i) => i.key === 'magerquark')!;
  const usesQuark = s().recipes[dinner.recipeId].ingredients.some((i) => i.foodId === 'magerquark');
  if (!usesQuark) expect(s().checked[W][quark.key]).toBe(quark2.sig);
  s().setServings(W, 'accepted', s().weeks[W].accepted!.entries.find((e) => e.recipeId === recipe.id)!.id, 2); // Bedarf ändert sich
  const quark3 = buildShoppingList(s().weeks[W].accepted, s().recipes, [], {}).find((i) => i.key === 'magerquark')!;
  expect(s().checked[W][quark.key]).not.toBe(quark3.sig);

  // Wochenplan teilen
  const text = weekShareText(s().weeks[W].accepted!, s().recipes, s().profile);
  expect(text).toContain('Sonntag (Vorwoche): 4 Portionen Linsen-Dal mit Spinat → Montag, Dienstag');
  expect(text).toContain('https://www.instagram.com/reel/C9xYz_12AB/');

  // Neustart: Daten werden aus dem Gerätespeicher geladen
  const snapshot = JSON.stringify({ recipes: s().recipes, weeks: s().weeks, checked: s().checked });
  await new Promise((r) => setTimeout(r, 10));
  useStore = await freshStore();
  expect(useStore.getState().hydrated).toBe(true);
  expect(JSON.stringify({ recipes: useStore.getState().recipes, weeks: useStore.getState().weeks, checked: useStore.getState().checked })).toBe(snapshot);
});

it('fixierte Mahlzeiten bleiben beim neuen Vorschlag erhalten, übernommener Plan bleibt bis zur Übernahme', async () => {
  const useStore = store;
  const s = () => useStore.getState();
  s().ensureWeek(W);
  s().acceptDraft(W);
  const accepted = s().weeks[W].accepted!;
  const e = accepted.entries.find((x) => x.day === 4 && x.slot === 'breakfast')!;
  s().togglePin(W, 'accepted', e.id);
  s().proposeWeek(W);
  const draft = s().weeks[W].draft!;
  expect(draft.entries).toHaveLength(28);
  expect(draft.entries.find((x) => x.id === e.id)).toMatchObject({ recipeId: e.recipeId, pinned: true });
  // übernommener Plan unverändert
  expect(s().weeks[W].accepted!.entries.map((x) => x.id)).toEqual(accepted.entries.map((x) => x.id));
  s().discardDraft(W);
  expect(s().weeks[W].draft).toBeUndefined();
});

it('manuelles Proteinziel bleibt bei Profiländerung aktiv, Vorschlag aktualisiert sich', async () => {
  const useStore = store;
  const s = () => useStore.getState();
  s().setProfile({ manualProteinTarget: 80 });
  s().setProfile({ weightKg: 75 });
  const t = proteinTarget(s().profile);
  expect(t.target).toBe(80);
  expect(t.suggested).toBe(60);
});

it('Merkmale umbenennen wirkt auf Rezepte und Filter', async () => {
  const useStore = store;
  const s = () => useStore.getState();
  s().setProfile({ dietFilters: ['Vegan'] });
  s().renameTag('Vegan', 'Pflanzlich');
  expect(s().recipes.seed_crepes.tags).toContain('Pflanzlich');
  expect(s().profile.dietFilters).toEqual(['Pflanzlich']);
});

describe('Migration auf Datenstand 3 (leere Rezeptdatenbank)', () => {
  test('alle bisherigen Rezepte werden entfernt, Pläne und Einkaufshaken bereinigt, Profil bleibt', async () => {
    const old = {
      state: {
        recipes: {
          seed_chicken: { id: 'seed_chicken', title: 'Alt', servings: 2, ingredients: [], steps: [], category: 'Sonstiges', mealTypes: ['lunch'], tags: [], favorite: true, createdAt: 1000, updatedAt: 1001 },
          mine: { id: 'mine', title: 'Mein Rezept', servings: 1, ingredients: [], steps: [], category: 'Sonstiges', mealTypes: ['lunch'], tags: [], favorite: false, createdAt: 1000, updatedAt: 99999 },
        },
        tags: [],
        profile: { name: 'Anna', age: 70, weightKg: 60, condition: 'pregnant2', mealShares: { breakfast: 0.25, lunch: 0.3, dinner: 0.3, snack: 0.15 }, onboarded: true, dietFilters: [] },
        weeks: {
          '2026-12-14': {
            accepted: { weekStart: '2026-12-14', entries: [{ id: 'e1', day: 0, slot: 'lunch', recipeId: 'mine', servings: 1, pinned: false, batchId: 'b1' }], batches: [{ id: 'b1', recipeId: 'mine', cookDay: -1, totalServings: 2 }], createdAt: 1, auto: false },
          },
        },
        pantry: [{ foodKey: 'reis', name: 'Reis', amount: 500, unit: 'g', opened: false }],
        packs: {},
        checked: { '2026-12-14': { reis: 'x' } },
        regen: {},
      },
      version: 1,
    };
    await AsyncStorage.setItem('prepmeup-v1', JSON.stringify(old));
    await store.persist.rehydrate();
    const st = store.getState();
    expect(Object.keys(st.recipes)).toHaveLength(0);
    expect(st.weeks['2026-12-14']).toBeUndefined();
    expect(st.checked['2026-12-14']).toBeUndefined();
    expect(st.profile.name).toBe('Anna');
    expect(st.profile.condition).toBe('pregnant');
    expect(st.pantry).toHaveLength(1);
  });

  test('nach Reset und Neustart werden keine Beispielrezepte wieder angelegt', async () => {
    store.getState().resetAll();
    expect(Object.keys(store.getState().recipes)).toHaveLength(0);
    await new Promise((r) => setTimeout(r, 10));
    await store.persist.rehydrate();
    expect(Object.keys(store.getState().recipes)).toHaveLength(0);
  });

  test('Rezept löschen entfernt verknüpfte Planeinträge', () => {
    const st = store.getState();
    st.proposeWeek(W);
    const used = store.getState().weeks[W].draft!.entries[0].recipeId;
    st.deleteRecipe(used);
    expect(store.getState().weeks[W].draft!.entries.some((e) => e.recipeId === used)).toBe(false);
    store.getState().deleteAllRecipes();
    expect(store.getState().weeks[W]).toBeUndefined();
  });
});

describe('Profil: Ziele und Alter', () => {
  test('Migration: bisheriges Einzelziel wird zur Mehrfachauswahl, Alter aus dem Geburtsdatum', async () => {
    const old = {
      state: {
        recipes: {},
        tags: [],
        profile: { ...store.getState().profile, goal: 'recomp', age: 20, birthDate: '1990-01-15', bodyGoals: undefined, lifeGoals: undefined },
        weeks: {},
        pantry: [],
        packs: {},
        checked: {},
        regen: {},
      },
      version: 3,
    };
    await AsyncStorage.setItem('prepmeup-v1', JSON.stringify(old));
    await store.persist.rehydrate();
    const p = store.getState().profile;
    expect(p.bodyGoals).toEqual(['muscle', 'maintain']);
    expect(p.lifeGoals).toEqual([]);
    expect(p.goal).toBe('recomp');
    expect(p.age).toBeGreaterThanOrEqual(36);
  });

  test('Geburtsdatum ändern aktualisiert das Alter sofort; refreshAges hält es aktuell', () => {
    const { refreshAges } = require('../ages') as typeof import('../ages');
    store.getState().setProfile({ birthDate: '2000-06-30' });
    const expected = new Date().getFullYear() - 2000 - (new Date() < new Date(new Date().getFullYear(), 5, 30) ? 1 : 0);
    expect(store.getState().profile.age).toBe(expected);
    // veraltetes Alter (z. B. nach einem Geburtstag) wird korrigiert
    store.setState({ profile: { ...store.getState().profile, age: 1 } });
    expect(refreshAges()).toBeGreaterThanOrEqual(1);
    expect(store.getState().profile.age).toBe(expected);
    expect(refreshAges()).toBe(0);
  });

  test('Ziele werden gespeichert und überstehen einen Neustart', async () => {
    const { withGoals } = require('../../domain/goals') as typeof import('../../domain/goals');
    store.getState().setProfile(withGoals(['lose', 'gain'], ['mealprep'], 'gain'));
    await new Promise((r) => setTimeout(r, 10));
    store.setState({ profile: { ...store.getState().profile, bodyGoals: [], lifeGoals: [] } });
    const saved = await AsyncStorage.getItem('prepmeup-v1');
    expect(JSON.parse(saved!).state.profile.bodyGoals).toEqual([]);
    store.getState().setProfile(withGoals(['lose', 'gain'], ['mealprep'], 'gain'));
    await new Promise((r) => setTimeout(r, 10));
    await store.persist.rehydrate();
    const p = store.getState().profile;
    expect(p.bodyGoals).toEqual(['lose', 'gain']);
    expect(p.primaryGoal).toBe('gain');
    expect(p.goal).toBe('gain');
    expect(p.lifeGoals).toEqual(['mealprep']);
  });
});
