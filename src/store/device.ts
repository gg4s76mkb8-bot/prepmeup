/**
 * Geräteeinstellungen, die schon vor dem Login gelten – derzeit das Farbschema.
 *
 * Das Schema wird pro Gerät gespeichert (nicht pro Konto), damit Willkommens- und Login-Bildschirm
 * sofort im gewählten Design erscheinen. Nach dem Login entscheidet `resolveLoginTheme`, ob das
 * Profil oder die Auswahl auf dem Startbildschirm gilt; danach ist das Profil maßgeblich und
 * wird hierher gespiegelt (zuletzt genutztes Schema erscheint beim nächsten Login-Bildschirm).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { ThemeMode } from '../domain/types';

export const DEVICE_KEY = 'prepmeup-device';

export interface DeviceState {
  theme: ThemeMode;
  /** bewusst auf dem Start-/Login-Bildschirm gewählt und noch nicht ins Profil übernommen */
  pendingPick: boolean;
  /** Auswahl auf dem Start-/Login-Bildschirm (gilt sofort) */
  pickTheme: (t: ThemeMode) => void;
  /** Profilwert spiegeln, ohne ihn als bewusste Neuauswahl zu markieren */
  mirrorTheme: (t: ThemeMode) => void;
  clearPick: () => void;
}

export const useDevice = create<DeviceState>()(
  persist(
    (set) => ({
      theme: 'candy',
      pendingPick: false,
      pickTheme: (theme) => set({ theme, pendingPick: true }),
      mirrorTheme: (theme) => set((s) => (s.theme === theme ? s : { theme })),
      clearPick: () => set({ pendingPick: false }),
    }),
    {
      name: DEVICE_KEY,
      version: 1,
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (s) => ({ theme: s.theme, pendingPick: s.pendingPick }),
    },
  ),
);

export interface LoginThemeInput {
  deviceTheme: ThemeMode;
  pendingPick: boolean;
  profileTheme?: ThemeMode;
  /** Profil ist bereits eingerichtet (bestehendes Konto) */
  onboarded: boolean;
}

/**
 * Welches Schema gilt nach dem Login?
 * - Neuregistrierung (Profil noch nicht eingerichtet oder ohne Schema): Auswahl vom Startbildschirm.
 * - Bestehendes Konto: zuletzt im Profil gespeichertes Schema …
 * - … außer es wurde auf dem Login-Bildschirm bewusst neu gewählt.
 */
export function resolveLoginTheme(i: LoginThemeInput): { theme: ThemeMode; writeProfile: boolean } {
  if (i.pendingPick || !i.onboarded || !i.profileTheme) {
    return { theme: i.deviceTheme, writeProfile: i.profileTheme !== i.deviceTheme };
  }
  return { theme: i.profileTheme, writeProfile: false };
}
