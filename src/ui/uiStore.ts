import { Share, Platform } from 'react-native';
import { create } from 'zustand';
import { currentWeekStart, PlanKind } from '../store/store';
import { Slot } from '../domain/types';
import { dayIndexToday } from '../domain/dates';
import { RecipeDraft } from '../domain/instagram';

export type Tab = 'heute' | 'woche' | 'rezepte' | 'einkauf' | 'familie' | 'profil';

export type Route =
  | { name: 'recipe'; id: string; servings?: number }
  | { name: 'calendar' }
  | { name: 'events' }
  | { name: 'sport' }
  | { name: 'prep' }
  | { name: 'privacy' }
  | { name: 'about' }
  | { name: 'family' };

export type SheetState =
  | { type: 'picker'; day: number; slot: Slot; mode: 'add' | 'swap'; entryId?: string }
  | { type: 'entry'; entryId: string }
  | { type: 'batch'; batchId?: string; recipeId?: string }
  | { type: 'editor'; recipeId?: string; draft?: RecipeDraft }
  | { type: 'import'; initialText?: string }
  | { type: 'share'; title: string; text: string; hint?: string }
  | { type: 'print' }
  | { type: 'event'; eventId?: string; scope: 'me' | 'family'; date?: string }
  | { type: 'sport'; sessionId?: string }
  | { type: 'child'; memberId?: string }
  | { type: 'invite' }
  | { type: 'member'; memberId: string }
  | { type: 'generator'; templates?: string[]; scope?: 'me' | 'family' }
  | { type: 'adapt'; recipeId: string; slot?: Slot }
  | { type: 'profileEdit' }
  | { type: 'lunchbox'; memberId: string }
  | { type: 'deleteAccount' };

interface UiState {
  tab: Tab;
  stacks: Record<Tab, Route[]>;
  sheet: SheetState | null;
  week: string;
  day: number;
  view: PlanKind;
  /** Dashboard/Einkauf: persönliche oder Familienansicht */
  scope: 'me' | 'family';
  /** Wochenplanung: für wen wird geplant */
  audience: 'me' | 'couple' | 'family' | 'custom';
  custom: string[];
  setAudience: (a: 'me' | 'couple' | 'family' | 'custom', custom?: string[]) => void;
  setScope: (s: 'me' | 'family') => void;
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
  tab: 'heute',
  stacks: { heute: [], woche: [], rezepte: [], einkauf: [], familie: [], profil: [] },
  sheet: null,
  week: currentWeekStart(),
  day: dayIndexToday(),
  view: 'draft',
  scope: 'me',
  audience: 'me',
  custom: [],
  setAudience: (audience, custom) => set((s) => ({ audience, custom: custom ?? s.custom })),
  setScope: (scope) => set({ scope }),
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
    if (s.tab !== 'heute') {
      set({ tab: 'heute' });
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

/**
 * Druckt ein HTML-Dokument (DIN A4). Web: über einen unsichtbaren Rahmen mit dem Druckdialog
 * des Browsers (dort auch „Als PDF sichern“); iOS/Android: über den System-Druckdialog.
 */
export async function printDocument(html: string): Promise<boolean> {
  if (Platform.OS === 'web') {
    const doc = (globalThis as any).document;
    if (!doc) return false;
    const frame = doc.createElement('iframe');
    frame.setAttribute('title', 'Druckansicht');
    frame.setAttribute('aria-hidden', 'true');
    Object.assign(frame.style, { position: 'fixed', right: '0', bottom: '0', width: '0', height: '0', border: '0' });
    doc.body.appendChild(frame);
    const w = frame.contentWindow;
    w.document.open();
    w.document.write(html);
    w.document.close();
    (globalThis as any).__prepmeupLastPrint = html;
    setTimeout(() => {
      try {
        w.focus();
        w.print();
      } finally {
        setTimeout(() => frame.remove(), 1000);
      }
    }, 250);
    return true;
  }
  try {
    const Print = await import('expo-print');
    await Print.printAsync({ html });
    return true;
  } catch {
    return false;
  }
}

/** Sicherheitsabfrage für folgenreiche Aktionen (Web: Browserdialog, iOS/Android: Systemdialog). */
export function confirmAction(title: string, message: string, ok = 'Bestätigen'): Promise<boolean> {
  if (Platform.OS === 'web') {
    const w = globalThis as { confirm?: (m: string) => boolean };
    return Promise.resolve(w.confirm ? w.confirm(`${title}\n\n${message}`) : true);
  }
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { Alert } = require('react-native') as typeof import('react-native');
  return new Promise((res) =>
    Alert.alert(title, message, [
      { text: 'Abbrechen', style: 'cancel', onPress: () => res(false) },
      { text: ok, style: 'destructive', onPress: () => res(true) },
    ]),
  );
}

/** Text als Datei herunterladen (Web) bzw. über das Teilen-Menü weitergeben (iOS/Android). */
export async function saveTextFile(filename: string, text: string, mime = 'application/json') {
  if (Platform.OS === 'web') {
    const g = globalThis as any;
    const blob = new g.Blob([text], { type: mime });
    const url = g.URL.createObjectURL(blob);
    const a = g.document.createElement('a');
    a.href = url;
    a.download = filename;
    g.document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      a.remove();
      g.URL.revokeObjectURL(url);
    }, 500);
    return;
  }
  await shareText(filename, text);
}
