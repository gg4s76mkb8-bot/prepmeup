import { Share, Platform } from 'react-native';
import { create } from 'zustand';
import { currentWeekStart, PlanKind } from '../store/store';
import { PlanEntry, Slot } from '../domain/types';
import { dayIndexToday } from '../domain/dates';
import { RecipeDraft } from '../domain/instagram';

export type Tab = 'heute' | 'woche' | 'rezepte' | 'einkauf' | 'familie' | 'profil';

export interface RecipeQuery {
  q: string;
  tags: string[];
  fav: boolean;
  fit: boolean;
  /** Kategorie im Raster (Alle, Frühstück … Dips) */
  cat?: import('../domain/recipeFilter').RecipeCat;
  /** Filtermenü: Ernährung, Ziele, Alltag */
  filters?: import('../domain/recipeFilter').FilterId[];
  /** Filtermenü: besondere Anlässe */
  occ?: string[];
  sort?: import('../domain/recipeFilter').SortId;
  /** Ansicht: alle Rezepte oder Unterseite „Genussmomente“ */
  view?: 'all' | 'moments';
  /** Genussmomente: gewählter Anlass und Rezeptarten aus dem Filter (kombinierbar) */
  mOcc?: string;
  mTypes?: string[];
}

export type Route =
  | { name: 'recipe'; id: string; servings?: number }
  | { name: 'calendar' }
  | { name: 'events' }
  | { name: 'sport' }
  | { name: 'prep' }
  | { name: 'privacy' }
  | { name: 'about' }
  | { name: 'planning' }
  | { name: 'help' }
  | { name: 'family' };

/** Tag und Mahlzeit, in die ein neu angelegtes Rezept direkt eingeplant wird */
export interface PlanTarget {
  day: number;
  slot: Slot;
}

export type SheetState =
  | { type: 'picker'; day: number; slot: Slot; mode: 'add' | 'swap'; entryId?: string }
  | { type: 'entry'; entryId: string }
  | { type: 'batch'; batchId?: string; recipeId?: string }
  | { type: 'editor'; recipeId?: string; draft?: RecipeDraft; /** aus einer offenen Mahlzeit: nach dem Speichern dort einplanen */ planFor?: PlanTarget; /** neues Rezept direkt für die Genussmomente */ moments?: boolean }
  | { type: 'import'; planFor?: PlanTarget; initialText?: string; /** Einstieg aus dem Plus-Menü */ start?: 'link' | 'instagram' | 'bring' | 'shots' | 'text' }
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
  | { type: 'deleteAccount' }
  /** Einkaufsauswahl: beim Einplanen (plan), nachträglich (edit) oder für die ganze Woche (week) */
  | { type: 'shopChoice'; mode: 'plan'; week: string; scope: 'me' | 'family'; kind: PlanKind; entry: PlanEntry; commit: (e: PlanEntry) => void; confirmLabel?: string }
  /** Zutaten direkt zur Einkaufsliste (ohne Wochenplan); itemId: bestehenden Einkauf bearbeiten */
  | { type: 'shopChoice'; mode: 'recipe'; recipeId: string; scope: 'me' | 'family'; itemId?: string }
  /** Rezept aus der Rezeptansicht einplanen: Datum, Mahlzeit, Menge → Einkaufsauswahl */
  | { type: 'planRecipe'; recipeId: string }
  | { type: 'shopChoice'; mode: 'edit'; week: string; scope: 'me' | 'family'; kind: PlanKind; entryId: string }
  | { type: 'shopChoice'; mode: 'week'; week: string; scope: 'me' | 'family'; kind: PlanKind };

/** Geführter Kochmodus: Rezept mit der gewählten Menge und den gewählten Zutatenalternativen */
export interface CookLaunch {
  recipeId: string;
  servings: number;
  /** Rezeptmenge (Salat, Dip): 1 = Original, 2 = doppelt */
  factor?: number;
  /** Vorschau-Alternativen (Familienrezepte); eigene Rezepte enthalten gewählte Alternativen bereits */
  picks?: { ingredientId: string; opt: import('../domain/alternatives').AltOption }[];
  /** true: von vorne beginnen, sonst gespeicherten Fortschritt fortsetzen */
  fresh?: boolean;
}

interface UiState {
  /** Kochmodus im Vollbild (ohne Navigation) */
  cook?: CookLaunch;
  startCooking: (c: CookLaunch) => void;
  stopCooking: () => void;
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
  /** Rezeptbuch: Suche, Filter und Scrollposition bleiben beim Öffnen eines Rezepts erhalten */
  recipeQuery: RecipeQuery;
  setRecipeQuery: (q: Partial<RecipeQuery>) => void;
  recipeScroll: number;
  /** Rezept im Rezeptbuch als eigene Detailseite öffnen (nur wenn das Rezeptbuch aktiv ist oder force) */
  openRecipe: (id: string, opts?: { force?: boolean; replace?: boolean }) => void;
  toast?: string;
  /** optionale Aktion am Hinweis, z. B. „Rückgängig“ */
  toastAction?: { label: string; run: () => void };
  setTab: (t: Tab) => void;
  push: (r: Route) => void;
  pop: () => boolean;
  open: (s: SheetState) => void;
  close: () => void;
  setWeek: (w: string) => void;
  setDay: (d: number) => void;
  setView: (v: PlanKind) => void;
  selectRecipe: (id?: string) => void;
  showToast: (t: string, action?: { label: string; run: () => void }) => void;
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
  recipeQuery: { q: '', tags: [], fav: false, fit: false },
  startCooking: (cook) => set({ cook, sheet: null }),
  stopCooking: () => set({ cook: undefined }),
  setRecipeQuery: (p) => set((s) => ({ recipeQuery: { ...s.recipeQuery, ...p } })),
  recipeScroll: 0,
  openRecipe: (id, opts) => {
    const s = get();
    if (!opts?.force && s.tab !== 'rezepte') return;
    const route: Route = { name: 'recipe', id };
    const cur = s.stacks.rezepte;
    const top = cur[cur.length - 1];
    if (top?.name === 'recipe' && top.id === id) return set({ tab: 'rezepte' });
    set({ tab: 'rezepte', stacks: { ...s.stacks, rezepte: opts?.replace || opts?.force ? [route] : [...cur, route] } });
  },
  setAudience: (audience, custom) => set((s) => ({ audience, custom: custom ?? s.custom })),
  setScope: (scope) => set({ scope }),
  // Beim Öffnen des Rezeptbuchs ist kein Rezept vorausgewählt
  setTab: (tab) => set((s) => (tab === 'rezepte' && s.tab !== 'rezepte' ? { tab, stacks: { ...s.stacks, rezepte: [] }, recipeScroll: 0 } : { tab })),
  push: (r) => set((s) => ({ stacks: { ...s.stacks, [s.tab]: [...s.stacks[s.tab], r] } })),
  pop: () => {
    const s = get();
    // Zurück-Geste im Kochmodus: Kochmodus schließen (Fortschritt bleibt gespeichert)
    if (s.cook) {
      set({ cook: undefined });
      return true;
    }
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
  showToast: (toast, action) => {
    const token = { label: action?.label ?? '', run: action?.run ?? (() => undefined) };
    set({ toast, toastAction: action ? token : undefined });
    // mit Aktion etwas länger sichtbar, damit „Rückgängig“ erreichbar bleibt
    setTimeout(() => {
      if (get().toast === toast && (!action || get().toastAction === token)) set({ toast: undefined, toastAction: undefined });
    }, action ? 6000 : 2600);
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
