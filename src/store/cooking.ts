/**
 * Kochfortschritt („Jetzt kochen“): aktueller Schritt, erledigte Schritte und Timer je Rezept.
 * Bleibt auf diesem Gerät gespeichert (auch nach App-Wechsel oder Neustart), wird aber nicht synchronisiert –
 * gekocht wird in der eigenen Küche.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { CookSession, CookTimer, SESSION_MS, gotoStep } from '../domain/cooking';

interface CookingState {
  sessions: Record<string, CookSession>;
  /** neuen Kochvorgang beginnen (ersetzt einen alten Fortschritt dieses Rezepts) */
  begin: (s: Omit<CookSession, 'startedAt' | 'updatedAt' | 'step' | 'done' | 'timers'>) => void;
  goto: (recipeId: string, step: number) => void;
  setTimers: (recipeId: string, f: (t: CookTimer[]) => CookTimer[]) => void;
  /** Fortschritt verwerfen (fertig gekocht oder „Von vorne beginnen“) */
  clear: (recipeId: string) => void;
}

export const useCooking = create<CookingState>()(
  persist(
    (set, get) => ({
      sessions: {},
      begin: (s) => {
        const now = Date.now();
        // alte Fortschritte anderer Rezepte aufräumen
        const kept = Object.fromEntries(Object.entries(get().sessions).filter(([, x]) => now - x.updatedAt < SESSION_MS));
        set({ sessions: { ...kept, [s.recipeId]: { ...s, step: 0, done: [], timers: [], startedAt: now, updatedAt: now } } });
      },
      goto: (id, step) => {
        const cur = get().sessions[id];
        if (cur) set({ sessions: { ...get().sessions, [id]: gotoStep(cur, step, Date.now()) } });
      },
      setTimers: (id, f) => {
        const cur = get().sessions[id];
        if (cur) set({ sessions: { ...get().sessions, [id]: { ...cur, timers: f(cur.timers), updatedAt: Date.now() } } });
      },
      clear: (id) => {
        const next = { ...get().sessions };
        delete next[id];
        set({ sessions: next });
      },
    }),
    { name: 'prepmeup-cooking', storage: createJSONStorage(() => AsyncStorage), version: 1 },
  ),
);
