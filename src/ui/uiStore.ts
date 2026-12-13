import { Share, Platform } from 'react-native';
import { create } from 'zustand';
import { currentWeekStart, PlanKind } from '../store/store';
import { Slot } from '../domain/types';
import { dayIndexToday } from '../domain/dates';
import { RecipeDraft } from '../domain/instagram';

export type Tab = 'woche' | 'rezepte' | 'einkauf' | 'profil';

export type Route = { name: 'recipe'; id: string; servings?: number };

export type SheetState =
  | { type: 'picker'; day: number; slot: Slot; mode: 'add' | 'swap'; entryId?: string }
  | { type: 'entry'; entryId: string }
  | { type: 'batch'; batchId?: string; recipeId?: string }
  | { type: 'editor'; recipeId?: string; draft?: RecipeDraft }
  | { type: 'import'; initialText?: string }
  | { type: 'share'; title: string; text: string };

interface UiState {
  tab: Tab;
  stacks: Record<Tab, Route[]>;
  sheet: SheetState | null;
  week: string;
  day: number;
  view: PlanKind;
  selectedRecipe?: string;
  toast?: string;
  setTab: (t: Tab) => void;
  push: (r: Route) => void;
  pop: () => boolean;
  open: (s: SheetState) => void;
  close: () => void;
  setWeek: (w: string) => void;
  setDay: (d: number) => void;
  setView: (v: PlanKind) => void;
  selectRecipe: (id?: string) => void;
  showToast: (t: string) => void;
}

export const useUi = create<UiState>((set, get) => ({
  tab: 'woche',
  stacks: { woche: [], rezepte: [], einkauf: [], profil: [] },
  sheet: null,
  week: currentWeekStart(),
  day: dayIndexToday(),
  view: 'draft',
  setTab: (tab) => set({ tab }),
  push: (r) => set((s) => ({ stacks: { ...s.stacks, [s.tab]: [...s.stacks[s.tab], r] } })),
  pop: () => {
    const s = get();
    if (s.sheet) {
      set({ sheet: null });
      return true;
    }
    if (s.stacks[s.tab].length) {
      set({ stacks: { ...s.stacks, [s.tab]: s.stacks[s.tab].slice(0, -1) } });
      return true;
    }
    if (s.tab !== 'woche') {
      set({ tab: 'woche' });
      return true;
    }
    return false;
  },
  open: (sheet) => set({ sheet }),
  close: () => set({ sheet: null }),
  setWeek: (week) => set({ week }),
  setDay: (day) => set({ day }),
  setView: (view) => set({ view }),
  selectRecipe: (selectedRecipe) => set({ selectedRecipe }),
  showToast: (toast) => {
    set({ toast });
    setTimeout(() => {
      if (get().toast === toast) set({ toast: undefined });
    }, 2600);
  },
}));

/** Systemweites Teilen-Menü; im Browser ohne Web-Share-API eine Textvorschau mit Kopieren. */
export async function shareText(title: string, text: string) {
  try {
    if (Platform.OS === 'web' && !(globalThis.navigator as any)?.share) throw new Error('no web share');
    await Share.share({ message: text, title });
  } catch {
    useUi.getState().open({ type: 'share', title, text });
  }
}
