import { normalizePhotos } from '../domain/photos';
import { normRecipeUnits } from '../domain/units';
import { bodyGoalsOf, lifeGoalsOf, withGoals } from '../domain/goals';
import { currentAge } from '../domain/person';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { uid, weekStartOf } from '../domain/dates';
import { generateWeek } from '../domain/planner';
import { DEFAULT_FIBER_G, DEFAULT_FRUIT_G, DEFAULT_MEAL_SHARES, DEFAULT_TOLERANCE_G, DEFAULT_VEG_G } from '../domain/protein';
import { defaultRules } from '../domain/rules';
import { DEFAULT_TAGS } from '../domain/catalog';
import { pruneOrphans } from '../domain/integrity';
import { normalizeCake, normalizeCakes } from '../domain/cake';
import { DietRules, PackSize, PantryItem, PlanEntry, PrepBatch, Profile, Recipe, RecipeVariant, Slot, Tolerance, WeekPlan, WeekState } from '../domain/types';
import type { PlanEvent } from '../domain/events';
import type { SportSession } from '../domain/sport';
import type { ExtraIntake } from '../domain/balance';
import { deletedEntry, isLive, mergeProduct, pruneDiary, restoredEntry, type DiaryEntry, type Product } from '../domain/diary';
import { registerOwn, type OwnAlt, type OwnFood } from '../domain/ownAlts';

/** DSGVO-Einwilligungen (Zeitpunkt der Zustimmung, Version des Textes) */
export interface Consents {
  privacy?: number;
  health?: number;
  version?: string;
  /** optionale Einwilligung: Familienfunktionen dürfen Planungsdaten teilen */
  familySharing?: number;
}
export const CONSENT_VERSION = '2026-12';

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
  /** persönliche Ereignisse (Geburtstag, Grillabend, …) */
  events: Record<string, PlanEvent>;
  /** Trainingseinheiten */
  sport: Record<string, SportSession>;
  /** zusätzlich Gegessenes je Woche (für den Ausgleich geplant ↔ gegessen) */
  extras: Record<string, ExtraIntake[]>;
  /** Ernährungstagebuch: Einträge nach ID */
  diary: Record<string, DiaryEntry>;
  /** persönlicher Produktkatalog: ein Eintrag pro Barcode */
  products: Record<string, Product>;
  /** eigene Zutaten (persönliche Lebensmittel) */
  ownFoods: Record<string, OwnFood>;
  /** eigene Zutatenalternativen: Ausgangszutat → Zutat */
  ownAlts: Record<string, OwnAlt>;
  consents: Consents;
  hydrated: boolean;

  upsertRecipe: (r: Recipe) => void;
  deleteRecipe: (id: string) => void;
  /** Rezeptdatenbank leeren (Pläne und Einkaufslisten werden bereinigt) */
  deleteAllRecipes: () => void;
  duplicateRecipe: (id: string) => string | undefined;
  toggleFavorite: (id: string) => void;
  addTag: (t: string) => void;
  renameTag: (from: string, to: string) => void;
  deleteTag: (t: string) => void;

  setProfile: (p: Partial<Profile>) => void;
  setRules: (r: Partial<DietRules>) => void;
  setTolerance: (key: string, t: Tolerance | undefined) => void;
  blockIngredient: (key: string, name: string) => void;
  unblockIngredient: (key: string) => void;
  /** Beispielprofil aus dem Ernährungsbriefing übernehmen */
  applyBriefProfile: () => void;

  ensureWeek: (weekStart: string) => void;
  proposeWeek: (weekStart: string) => void;
  acceptDraft: (weekStart: string) => void;
  discardDraft: (weekStart: string) => void;

  addEntry: (w: string, kind: PlanKind, day: number, slot: Slot, recipeId: string, servings?: number) => void;
  /** vollständigen Planeintrag hinzufügen (z. B. mit bestätigter Einkaufsauswahl) */
  addPlanEntry: (w: string, kind: PlanKind, e: PlanEntry) => void;
  /** Meal-Prep-Charge teilweise ändern (z. B. Einkaufsauswahl) */
  patchBatch: (w: string, kind: PlanKind, id: string, patch: Partial<PrepBatch>) => void;
  removeEntry: (w: string, kind: PlanKind, id: string) => void;
  moveEntry: (w: string, kind: PlanKind, id: string, day: number, slot: Slot) => void;
  copyEntry: (w: string, kind: PlanKind, id: string, day: number, slot: Slot) => void;
  swapEntry: (w: string, kind: PlanKind, id: string, recipeId: string) => void;
  setServings: (w: string, kind: PlanKind, id: string, servings: number) => void;
  /** Rezeptmenge: eigene Verzehrmenge in g (undefined = unbekannt, zählt nicht für die Ziele) */
  setEatGrams: (w: string, kind: PlanKind, id: string, grams: number | undefined) => void;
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
  /** Feld im Haken-Bereich setzen oder löschen (eigene Einkaufsartikel) */
  setChecked: (w: string, key: string, value?: string) => void;
  /** Planeintrag teilweise ändern (Personen, Portionen, Koch, gegessen, …) */
  patchEntry: (w: string, kind: PlanKind, id: string, patch: Partial<PlanEntry>) => void;
  /** Wochenplan-Metadaten (Abwesenheiten, Einkäufer, Personen) */
  patchWeek: (w: string, kind: PlanKind, patch: Partial<WeekPlan>) => void;
  /** Personalisierte Variante speichern (bleibt mit dem Basisrezept verknüpft) */
  saveVariant: (recipeId: string, v: RecipeVariant) => void;
  deleteVariant: (recipeId: string, variantId: string) => void;
  /** Rezept in laufenden und künftigen Wochenplänen durch eine Variante ersetzen – gibt die Anzahl zurück */
  replaceInPlans: (fromId: string, toId: string, fromWeek: string) => number;
  upsertEvent: (e: PlanEvent) => void;
  deleteEvent: (id: string) => void;
  upsertSport: (s: SportSession) => void;
  deleteSport: (id: string) => void;
  setExtras: (w: string, extras: ExtraIntake[]) => void;
  setConsents: (c: Partial<Consents>) => void;
  /** Tagebucheintrag anlegen oder ersetzen; gibt false zurück, wenn ein Eintrag mit fester ID schon existiert */
  addDiary: (e: DiaryEntry, opts?: { onlyNew?: boolean }) => boolean;
  updateDiary: (e: DiaryEntry) => void;
  /** Löschvermerk setzen; liefert den Eintrag vor dem Löschen (für „Rückgängig“) */
  removeDiary: (id: string) => DiaryEntry | undefined;
  /** gelöschten Eintrag unverändert wiederherstellen */
  restoreDiary: (e: DiaryEntry) => void;
  /** Produkt bestätigt übernehmen (ein Eintrag pro Barcode, manuelle Korrekturen haben Vorrang) */
  saveProduct: (p: Product) => Product;
  touchProduct: (id: string) => void;
  /** eigene Alternative dauerhaft merken (optional mit neuer eigener Zutat) */
  saveOwnAlt: (alt: OwnAlt, food?: OwnFood) => void;
  removeOwnAlt: (id: string) => void;
  resetAll: () => void;
}

/** Allgemeiner Startwert für neue Nutzer – bewusst neutral. */
export const defaultProfile: Profile = {
  sex: 'female',
  age: 32,
  weightKg: 65,
  heightCm: 170,
  condition: 'none',
  proteinFactor: 0.8,
  proteinTolerance: DEFAULT_TOLERANCE_G,
  activity: 1.4,
  vegGoalG: DEFAULT_VEG_G,
  fruitGoalG: DEFAULT_FRUIT_G,
  fiberGoalG: DEFAULT_FIBER_G,
  people: 1,
  mealShares: { ...DEFAULT_MEAL_SHARES },
  dietFilters: [],
  rules: defaultRules(),
  onboarded: false,
};

/**
 * Persönliches Ausgangsprofil aus dem Ernährungsbriefing – ein vorkonfiguriertes Beispiel,
 * nicht der Standard für alle Nutzer: weiblich, 185 cm, ca. 70 kg, Muskelaufbau bei Gewichtserhalt.
 */
export const BRIEF_PROFILE: Omit<Profile, 'onboarded' | 'dietFilters' | 'age' | 'name'> = {
  sex: 'female',
  weightKg: 70,
  heightCm: 185,
  condition: 'none',
  proteinFactor: 2.0,
  manualProteinTarget: undefined,
  proteinTolerance: 10,
  activity: 1.6,
  manualKcal: undefined,
  vegGoalG: 600,
  fruitGoalG: 250,
  fiberGoalG: 30,
  people: 1,
  mealShares: { breakfast: 35, lunch: 40, dinner: 40, snack: 25 },
  rules: {
    strictGluten: true,
    celiac: false,
    histamine: 'strict',
    noPork: true,
    preferPlantDairy: true,
    lowSugar: true,
    tolerances: {},
    blocked: [],
  },
};

/** Ergänzt fehlende Felder älterer Profile (Version 1). */
export function migrateProfile(old: Omit<Partial<Profile>, 'condition'> & { condition?: string }): Profile {
  const condition: Profile['condition'] =
    old.condition === 'pregnant2' || old.condition === 'pregnant3' ? 'pregnant' : ((old.condition as Profile['condition']) ?? 'none');
  const shares = old.mealShares ?? DEFAULT_MEAL_SHARES;
  const oldDefaultShares = shares.breakfast === 0.25 && shares.lunch === 0.3 && shares.dinner === 0.3 && shares.snack === 0.15;
  return {
    ...defaultProfile,
    ...(old as Partial<Profile>),
    condition,
    proteinFactor: old.proteinFactor ?? (old.age !== undefined && old.age >= 65 ? 1.0 : 0.8),
    mealShares: oldDefaultShares
      ? { ...DEFAULT_MEAL_SHARES }
      : Object.values(shares).reduce((a, b) => a + b, 0) <= 1.5
        ? { breakfast: Math.round(shares.breakfast * 100), lunch: Math.round(shares.lunch * 100), dinner: Math.round(shares.dinner * 100), snack: Math.round(shares.snack * 100) }
        : shares,
    rules: { ...defaultRules(), ...(old.rules ?? {}) },
  };
}

/** Die Rezeptdatenbank startet leer – es werden keine Beispiel- oder Demorezepte angelegt. */
const seedRecipes = (): Record<string, Recipe> => ({});

export const initialState = () => ({
  recipes: seedRecipes(),
  tags: [...DEFAULT_TAGS],
  profile: { ...defaultProfile },
  weeks: {} as Record<string, WeekState>,
  pantry: [] as PantryItem[],
  packs: {} as Record<string, PackSize | null>,
  checked: {} as Record<string, Record<string, string>>,
  regen: {} as Record<string, number>,
  events: {} as Record<string, PlanEvent>,
  sport: {} as Record<string, SportSession>,
  extras: {} as Record<string, ExtraIntake[]>,
  diary: {} as Record<string, DiaryEntry>,
  products: {} as Record<string, Product>,
  ownFoods: {} as Record<string, OwnFood>,
  ownAlts: {} as Record<string, OwnAlt>,
  consents: {} as Consents,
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
        ...initialState(),
        hydrated: false,

        upsertRecipe: (r) => set((s) => ({ recipes: { ...s.recipes, [r.id]: { ...normRecipeUnits(normalizePhotos(normalizeCake(r))), updatedAt: Date.now() } } })),
        replaceInPlans: (fromId, toId, fromWeek) => {
          let n = 0;
          const swap = (p?: WeekPlan): WeekPlan | undefined => {
            if (!p) return p;
            const entries = p.entries.map((e) => (e.recipeId === fromId ? (n++, { ...e, recipeId: toId }) : e));
            const batches = p.batches.map((b) => (b.recipeId === fromId ? { ...b, recipeId: toId } : b));
            return { ...p, entries, batches };
          };
          set((s) => ({
            weeks: Object.fromEntries(Object.entries(s.weeks).map(([w, ws]) => [w, w >= fromWeek ? { ...ws, draft: swap(ws.draft), accepted: swap(ws.accepted) } : ws])),
          }));
          return n;
        },
        deleteRecipe: (id) =>
          set((s) => {
            const { [id]: _, ...rest } = s.recipes;
            const pr = pruneOrphans(s.weeks, s.checked, rest);
            return { recipes: rest, weeks: pr.weeks, checked: pr.checked };
          }),
        deleteAllRecipes: () =>
          set((s) => {
            const pr = pruneOrphans(s.weeks, s.checked, {});
            return { recipes: {}, weeks: pr.weeks, checked: pr.checked };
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

        setProfile: (p) =>
          set((s) => {
            const next = { ...s.profile, ...p };
            // Geburtsdatum geändert → Alter sofort neu berechnen
            if ('birthDate' in p || 'age' in p) next.age = currentAge(next);
            return { profile: next };
          }),
        setRules: (r) => set((s) => ({ profile: { ...s.profile, rules: { ...s.profile.rules, ...r } } })),
        setTolerance: (key, t) =>
          set((s) => {
            const tolerances = { ...s.profile.rules.tolerances };
            if (t === undefined) delete tolerances[key];
            else tolerances[key] = t;
            return { profile: { ...s.profile, rules: { ...s.profile.rules, tolerances } } };
          }),
        blockIngredient: (key, name) =>
          set((s) =>
            s.profile.rules.blocked.some((b) => b.key === key)
              ? {}
              : { profile: { ...s.profile, rules: { ...s.profile.rules, blocked: [...s.profile.rules.blocked, { key, name }] } } },
          ),
        unblockIngredient: (key) =>
          set((s) => ({ profile: { ...s.profile, rules: { ...s.profile.rules, blocked: s.profile.rules.blocked.filter((b) => b.key !== key) } } })),
        applyBriefProfile: () =>
          set((s) => ({
            profile: {
              ...s.profile,
              ...BRIEF_PROFILE,
              rules: { ...BRIEF_PROFILE.rules, tolerances: s.profile.rules.tolerances, blocked: s.profile.rules.blocked },
            },
          })),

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
        addPlanEntry: (w, kind, e) => mutate(w, kind, (p) => ({ ...p, entries: [...p.entries, e] })),
        patchBatch: (w, kind, id, patch) => mutate(w, kind, (p) => ({ ...p, batches: p.batches.map((b) => (b.id === id ? { ...b, ...patch } : b)) })),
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
        setEatGrams: (w, kind, id, grams) => editEntry(w, kind, id, (e) => ({ ...e, eatGrams: grams && grams > 0 ? Math.round(grams) : undefined })),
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
        setChecked: (w, key, value) =>
          set((s) => {
            const cur = { ...(s.checked[w] ?? {}) };
            if (value === undefined) delete cur[key];
            else cur[key] = value;
            return { checked: { ...s.checked, [w]: cur } };
          }),
        toggleChecked: (w, key, sig) =>
          set((s) => {
            const cur = { ...(s.checked[w] ?? {}) };
            if (cur[key] === sig) delete cur[key];
            else cur[key] = sig;
            return { checked: { ...s.checked, [w]: cur } };
          }),
        patchEntry: (w, kind, id, patch) => editEntry(w, kind, id, (e) => ({ ...e, ...patch })),
        patchWeek: (w, kind, patch) => mutate(w, kind, (p) => ({ ...p, ...patch })),
        saveVariant: (recipeId, v) =>
          set((s) => {
            const r = s.recipes[recipeId];
            if (!r) return {};
            const variants = [...(r.variants ?? []).filter((x) => x.id !== v.id && x.personId !== v.personId), { ...v, updatedAt: Date.now() }];
            return { recipes: { ...s.recipes, [recipeId]: { ...r, variants, updatedAt: Date.now() } } };
          }),
        deleteVariant: (recipeId, variantId) =>
          set((s) => {
            const r = s.recipes[recipeId];
            if (!r) return {};
            return { recipes: { ...s.recipes, [recipeId]: { ...r, variants: (r.variants ?? []).filter((x) => x.id !== variantId) } } };
          }),
        upsertEvent: (e) => set((s) => ({ events: { ...s.events, [e.id]: { ...e, updatedAt: Date.now() } } })),
        deleteEvent: (id) =>
          set((s) => {
            const { [id]: _, ...rest } = s.events;
            return { events: rest };
          }),
        upsertSport: (x) => set((s) => ({ sport: { ...s.sport, [x.id]: { ...x, updatedAt: Date.now() } } })),
        deleteSport: (id) =>
          set((s) => {
            const { [id]: _, ...rest } = s.sport;
            return { sport: rest };
          }),
        setExtras: (w, extras) => set((s) => ({ extras: { ...s.extras, [w]: extras } })),
        setConsents: (c) => set((s) => ({ consents: { ...s.consents, ...c } })),
        addDiary: (e, opts) => {
          // ein gelöschter Planeintrag darf erneut als gegessen eingetragen werden
          if (opts?.onlyNew && isLive(get().diary[e.id])) return false;
          const cur = get().diary[e.id];
          const entry = cur ? { ...e, updatedAt: Math.max(e.updatedAt, cur.updatedAt + 1) } : e;
          set((s) => ({ diary: { ...pruneDiary(s.diary), [e.id]: entry } }));
          return true;
        },
        updateDiary: (e) => set((s) => ({ diary: { ...s.diary, [e.id]: e } })),
        removeDiary: (id) => {
          const e = get().diary[id];
          if (!isLive(e)) return undefined;
          set((s) => ({ diary: { ...pruneDiary(s.diary), [id]: deletedEntry(e) } }));
          return e;
        },
        restoreDiary: (e) => set((s) => ({ diary: { ...s.diary, [e.id]: restoredEntry(e) } })),
        saveProduct: (p) => {
          const merged = mergeProduct(get().products[p.id], p);
          set((s) => ({ products: { ...s.products, [p.id]: merged } }));
          return merged;
        },
        saveOwnAlt: (alt, food) => {
          const s0 = get();
          const ownFoods = food ? { ...s0.ownFoods, [food.id]: food } : s0.ownFoods;
          const ownAlts = { ...s0.ownAlts, [alt.id]: alt };
          registerOwn(ownFoods, ownAlts);
          set({ ownFoods, ownAlts });
        },
        removeOwnAlt: (id) =>
          set((s) => {
            const { [id]: _gone, ...rest } = s.ownAlts;
            return { ownAlts: rest };
          }),
        touchProduct: (id) => set((s) => (s.products[id] ? { products: { ...s.products, [id]: { ...s.products[id], lastUsedAt: Date.now() } } } : {})),
        resetAll: () => set({ ...initialState() }),
      };
    },
    {
      name: 'prepmeup-v1',
      version: 7,
      migrate: (persisted, version) => {
        const st = (persisted ?? {}) as Partial<AppState>;
        // Kuchen: fest 12 Stücke (auch bei bisher abweichender Portionszahl), Zutatenmengen bleiben
        if (version < 5 && st.recipes) st.recipes = normalizeCakes(st.recipes);
        // Fotos vorhanden, aber kein Titelbild gesetzt ⇒ erstes Foto als Titelbild (keine Fotos gehen verloren)
        if (version < 6 && st.recipes) st.recipes = Object.fromEntries(Object.entries(st.recipes).map(([k, r]) => [k, normalizePhotos(r)]));
        if (version < 4 && st.profile) {
          // Ziele mit Mehrfachauswahl: bisheriges Einzelziel übernehmen, Alter aus dem Geburtsdatum
          st.profile = { ...st.profile, ...withGoals(bodyGoalsOf(st.profile), lifeGoalsOf(st.profile)), age: currentAge(st.profile) };
        }
        if (version < 2 && st.profile) st.profile = migrateProfile(st.profile);
        // „nach Geschmack“ heißt jetzt „nach Gefühl“ – nie mit Zahl
        if (version < 7 && st.recipes) st.recipes = Object.fromEntries(Object.entries(st.recipes).map(([k, r]) => [k, normRecipeUnits(r)]));
        if (version < 3) {
          // Erweiterung 2026-12: Alle bisherigen Rezepte (inkl. Beispiel-, Demo- und Testrezepte) werden entfernt;
          // Wochenpläne, Meal-Prep-Chargen und Einkaufshaken werden bereinigt.
          st.recipes = {};
          const pr = pruneOrphans(st.weeks ?? {}, st.checked ?? {}, {});
          st.weeks = pr.weeks;
          st.checked = pr.checked;
          st.regen = {};
        }
        return { ...initialState(), ...st } as AppState;
      },
      storage: createJSONStorage(() => AsyncStorage),
      partialize: ({ recipes, tags, profile, weeks, pantry, packs, checked, regen, events, sport, extras, consents, diary, products, ownFoods, ownAlts }) => ({
        ownFoods,
        ownAlts,
        diary,
        products,
        recipes,
        tags,
        profile,
        weeks,
        pantry,
        packs,
        checked,
        regen,
        events,
        sport,
        extras,
        consents,
      }),
      onRehydrateStorage: () => (state) => {
        if (state) registerOwn(state.ownFoods ?? {}, state.ownAlts ?? {});
        useStore.setState({ hydrated: true });
      },
    },
  ),
);

/** Plan, der für Einkaufsliste & Übersicht gilt: übernommener Plan, sonst Entwurf. */
export const activePlan = (ws?: WeekState) => ws?.accepted ?? ws?.draft;
export const currentWeekStart = () => weekStartOf(new Date());

// Eigene Zutaten/Alternativen registrieren: nach dem Laden, nach eigenen Änderungen und nach dem Sync
useStore.subscribe((s, prev) => {
  if (s.ownFoods !== prev.ownFoods || s.ownAlts !== prev.ownAlts) registerOwn(s.ownFoods ?? {}, s.ownAlts ?? {});
});
