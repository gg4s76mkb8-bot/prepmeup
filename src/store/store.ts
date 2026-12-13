import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { uid, weekStartOf } from '../domain/dates';
import { generateWeek } from '../domain/planner';
import { DEFAULT_FRUIT_G, DEFAULT_MEAL_SHARES, DEFAULT_VEG_G } from '../domain/protein';
import { DEFAULT_TAGS, SEED_RECIPES } from '../domain/seed';
import { PackSize, PantryItem, PlanEntry, PrepBatch, Profile, Recipe, Slot, WeekPlan, WeekState } from '../domain/types';

export type PlanKind = 'draft' | 'accepted';

export interface AppState {
  recipes: Record<string, Recipe>;
  tags: string[];
  profile: Profile;
  weeks: Record<string, WeekState>;
  pantry: PantryItem[];
  packs: Record<string, PackSize | null>;
  checked: Record<string, Record<string, string>>;
  regen: Record<string, number>;
  hydrated: boolean;

  upsertRecipe: (r: Recipe) => void;
  deleteRecipe: (id: string) => void;
  duplicateRecipe: (id: string) => string | undefined;
  toggleFavorite: (id: string) => void;
  addTag: (t: string) => void;
  renameTag: (from: string, to: string) => void;
  deleteTag: (t: string) => void;

  setProfile: (p: Partial<Profile>) => void;

  ensureWeek: (weekStart: string) => void;
  proposeWeek: (weekStart: string) => void;
  acceptDraft: (weekStart: string) => void;
  discardDraft: (weekStart: string) => void;

  addEntry: (w: string, kind: PlanKind, day: number, slot: Slot, recipeId: string, servings?: number) => void;
  removeEntry: (w: string, kind: PlanKind, id: string) => void;
  moveEntry: (w: string, kind: PlanKind, id: string, day: number, slot: Slot) => void;
  copyEntry: (w: string, kind: PlanKind, id: string, day: number, slot: Slot) => void;
  swapEntry: (w: string, kind: PlanKind, id: string, recipeId: string) => void;
  setServings: (w: string, kind: PlanKind, id: string, servings: number) => void;
  togglePin: (w: string, kind: PlanKind, id: string) => void;
  saveBatch: (
    w: string,
    kind: PlanKind,
    batch: Omit<PrepBatch, 'id'> & { id?: string },
    assignments: { day: number; slot: Slot; servings: number }[],
  ) => void;
  deleteBatch: (w: string, kind: PlanKind, batchId: string) => void;

  setPantry: (item: PantryItem) => void;
  removePantry: (foodKey: string) => void;
  setPack: (key: string, pack: PackSize | null | undefined) => void;
  toggleChecked: (w: string, key: string, sig: string) => void;
  resetAll: () => void;
}

export const defaultProfile: Profile = {
  sex: 'female',
  age: 32,
  weightKg: 65,
  condition: 'none',
  vegGoalG: DEFAULT_VEG_G,
  fruitGoalG: DEFAULT_FRUIT_G,
  mealShares: { ...DEFAULT_MEAL_SHARES },
  dietFilters: [],
  onboarded: false,
};

const seedRecipes = () => Object.fromEntries(SEED_RECIPES.map((r) => [r.id, { ...r, createdAt: Date.now(), updatedAt: Date.now() }]));

const initial = () => ({
  recipes: seedRecipes(),
  tags: [...DEFAULT_TAGS],
  profile: { ...defaultProfile },
  weeks: {} as Record<string, WeekState>,
  pantry: [] as PantryItem[],
  packs: {} as Record<string, PackSize | null>,
  checked: {} as Record<string, Record<string, string>>,
  regen: {} as Record<string, number>,
});

/** Plan nach Änderung bereinigen: Chargen-Gesamtmenge ≥ eingeplante Portionen. */
function tidy(plan: WeekPlan): WeekPlan {
  const batches = plan.batches
    .map((b) => {
      const assigned = plan.entries.filter((e) => e.batchId === b.id).reduce((s, e) => s + e.servings, 0);
      return { ...b, totalServings: Math.max(b.totalServings, assigned) };
    })
    .filter((b) => b.totalServings > 0);
  return { ...plan, batches };
}

export const useStore = create<AppState>()(
  persist(
    (set, get) => {
      const mutate = (w: string, kind: PlanKind, fn: (p: WeekPlan) => WeekPlan) =>
        set((s) => {
          const ws = s.weeks[w] ?? {};
          const plan = ws[kind] ?? (kind === 'accepted' ? undefined : undefined);
          const base: WeekPlan = plan ?? { weekStart: w, entries: [], batches: [], createdAt: Date.now(), auto: false };
          return { weeks: { ...s.weeks, [w]: { ...ws, [kind]: tidy(fn(base)) } } };
        });
      const editEntry = (w: string, kind: PlanKind, id: string, fn: (e: PlanEntry) => PlanEntry | null) =>
        mutate(w, kind, (p) => ({
          ...p,
          entries: p.entries.flatMap((e) => {
            if (e.id !== id) return [e];
            const r = fn(e);
            return r ? [r] : [];
          }),
        }));
      const generate = (w: string, base?: WeekPlan) => {
        const s = get();
        return generateWeek({
          recipes: Object.values(s.recipes),
          profile: s.profile,
          pantry: s.pantry,
          packs: s.packs,
          weekStart: w,
          base,
          seed: String(s.regen[w] ?? 0),
        });
      };

      return {
        ...initial(),
        hydrated: false,

        upsertRecipe: (r) => set((s) => ({ recipes: { ...s.recipes, [r.id]: { ...r, updatedAt: Date.now() } } })),
        deleteRecipe: (id) =>
          set((s) => {
            const { [id]: _, ...rest } = s.recipes;
            return { recipes: rest };
          }),
        duplicateRecipe: (id) => {
          const r = get().recipes[id];
          if (!r) return undefined;
          const copy: Recipe = {
            ...r,
            id: uid('r'),
            title: `${r.title} (Kopie)`,
            ingredients: r.ingredients.map((i) => ({ ...i, id: uid('i') })),
            favorite: false,
            createdAt: Date.now(),
            updatedAt: Date.now(),
          };
          set((s) => ({ recipes: { ...s.recipes, [copy.id]: copy } }));
          return copy.id;
        },
        toggleFavorite: (id) =>
          set((s) => (s.recipes[id] ? { recipes: { ...s.recipes, [id]: { ...s.recipes[id], favorite: !s.recipes[id].favorite } } } : {})),
        addTag: (t) => set((s) => (t.trim() && !s.tags.includes(t.trim()) ? { tags: [...s.tags, t.trim()] } : {})),
        renameTag: (from, to) =>
          set((s) => {
            const t = to.trim();
            if (!t || from === t) return {};
            const recipes = Object.fromEntries(
              Object.entries(s.recipes).map(([id, r]) => [id, { ...r, tags: [...new Set(r.tags.map((x) => (x === from ? t : x)))] }]),
            );
            return {
              tags: [...new Set(s.tags.map((x) => (x === from ? t : x)))],
              recipes,
              profile: { ...s.profile, dietFilters: s.profile.dietFilters.map((x) => (x === from ? t : x)) },
            };
          }),
        deleteTag: (t) =>
          set((s) => ({
            tags: s.tags.filter((x) => x !== t),
            recipes: Object.fromEntries(Object.entries(s.recipes).map(([id, r]) => [id, { ...r, tags: r.tags.filter((x) => x !== t) }])),
            profile: { ...s.profile, dietFilters: s.profile.dietFilters.filter((x) => x !== t) },
          })),

        setProfile: (p) => set((s) => ({ profile: { ...s.profile, ...p } })),

        ensureWeek: (w) => {
          const ws = get().weeks[w];
          if (ws?.accepted || ws?.draft) return;
          const draft = generate(w);
          set((s) => ({ weeks: { ...s.weeks, [w]: { ...s.weeks[w], draft } } }));
        },
        proposeWeek: (w) => {
          set((s) => ({ regen: { ...s.regen, [w]: (s.regen[w] ?? 0) + 1 } }));
          const ws = get().weeks[w] ?? {};
          const draft = generate(w, ws.draft ?? ws.accepted);
          set((s) => ({ weeks: { ...s.weeks, [w]: { ...s.weeks[w], draft } } }));
        },
        acceptDraft: (w) =>
          set((s) => {
            const ws = s.weeks[w];
            if (!ws?.draft) return {};
            return { weeks: { ...s.weeks, [w]: { accepted: ws.draft } } };
          }),
        discardDraft: (w) =>
          set((s) => {
            const ws = s.weeks[w];
            if (!ws?.accepted) return {}; // ohne übernommenen Plan bleibt der Entwurf stehen
            return { weeks: { ...s.weeks, [w]: { accepted: ws.accepted } } };
          }),

        addEntry: (w, kind, day, slot, recipeId, servings = 1) =>
          mutate(w, kind, (p) => ({ ...p, entries: [...p.entries, { id: uid('e'), day, slot, recipeId, servings, pinned: false }] })),
        removeEntry: (w, kind, id) => editEntry(w, kind, id, () => null),
        moveEntry: (w, kind, id, day, slot) => editEntry(w, kind, id, (e) => ({ ...e, day, slot })),
        copyEntry: (w, kind, id, day, slot) =>
          mutate(w, kind, (p) => {
            const e = p.entries.find((x) => x.id === id);
            if (!e) return p;
            return { ...p, entries: [...p.entries, { ...e, id: uid('e'), day, slot, pinned: false }] };
          }),
        swapEntry: (w, kind, id, recipeId) =>
          editEntry(w, kind, id, (e) => ({ ...e, recipeId, batchId: e.recipeId === recipeId ? e.batchId : undefined })),
        setServings: (w, kind, id, servings) => editEntry(w, kind, id, (e) => ({ ...e, servings: Math.max(0.25, Math.round(servings * 4) / 4) })),
        togglePin: (w, kind, id) => editEntry(w, kind, id, (e) => ({ ...e, pinned: !e.pinned })),
        saveBatch: (w, kind, batch, assignments) =>
          mutate(w, kind, (p) => {
            const id = batch.id ?? uid('b');
            const others = p.batches.filter((b) => b.id !== id);
            // alte Einträge der Charge entfernen, belegte Slots ersetzen
            const keep = p.entries.filter(
              (e) => e.batchId !== id && !assignments.some((a) => a.day === e.day && a.slot === e.slot),
            );
            const newEntries: PlanEntry[] = assignments.map((a) => ({
              id: uid('e'),
              day: a.day,
              slot: a.slot,
              recipeId: batch.recipeId,
              servings: a.servings,
              pinned: false,
              batchId: id,
            }));
            return {
              ...p,
              entries: [...keep, ...newEntries],
              batches: [...others, { id, recipeId: batch.recipeId, cookDay: batch.cookDay, totalServings: batch.totalServings }],
            };
          }),
        deleteBatch: (w, kind, batchId) =>
          mutate(w, kind, (p) => ({
            ...p,
            batches: p.batches.filter((b) => b.id !== batchId),
            entries: p.entries.map((e) => (e.batchId === batchId ? { ...e, batchId: undefined } : e)),
          })),

        setPantry: (item) =>
          set((s) => ({ pantry: [...s.pantry.filter((p) => p.foodKey !== item.foodKey), item] })),
        removePantry: (key) => set((s) => ({ pantry: s.pantry.filter((p) => p.foodKey !== key) })),
        setPack: (key, pack) =>
          set((s) => {
            const packs = { ...s.packs };
            if (pack === undefined) delete packs[key];
            else packs[key] = pack;
            return { packs };
          }),
        toggleChecked: (w, key, sig) =>
          set((s) => {
            const cur = { ...(s.checked[w] ?? {}) };
            if (cur[key] === sig) delete cur[key];
            else cur[key] = sig;
            return { checked: { ...s.checked, [w]: cur } };
          }),
        resetAll: () => set({ ...initial() }),
      };
    },
    {
      name: 'prepmeup-v1',
      version: 1,
      storage: createJSONStorage(() => AsyncStorage),
      partialize: ({ recipes, tags, profile, weeks, pantry, packs, checked, regen }) => ({
        recipes,
        tags,
        profile,
        weeks,
        pantry,
        packs,
        checked,
        regen,
      }),
      onRehydrateStorage: () => () => {
        useStore.setState({ hydrated: true });
      },
    },
  ),
);

/** Plan, der für Einkaufsliste & Übersicht gilt: übernommener Plan, sonst Entwurf. */
export const activePlan = (ws?: WeekState) => ws?.accepted ?? ws?.draft;
export const currentWeekStart = () => weekStartOf(new Date());
