/**
 * Bildschirm während des Kochens aktiv halten – nur solange der Kochmodus offen ist.
 *
 * - Web/PWA: Screen Wake Lock API (`navigator.wakeLock.request('screen')`). Der Browser gibt die Sperre bei einem
 *   App-/Tab-Wechsel selbst frei; beim Zurückkehren wird sie erneut angefordert.
 *   Unterstützt: Chrome/Edge/Android, Safari ab iOS/iPadOS 16.4 (als Web-App auf dem Home-Bildschirm ab 18.4).
 * - iPhone/iPad/Android-App: expo-keep-awake (idleTimerDisabled bzw. FLAG_KEEP_SCREEN_ON).
 * Beim Verlassen wird die Sperre freigegeben; die normale Bildschirmsperre bleibt sonst unberührt.
 */
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';

export type AwakeState = 'pending' | 'on' | 'unsupported' | 'failed';

interface Sentinel {
  released: boolean;
  release: () => Promise<void>;
  addEventListener?: (t: 'release', f: () => void) => void;
}

const TAG = 'prepmeup-cooking';

export function useScreenAwake(active: boolean): AwakeState {
  const [state, setState] = useState<AwakeState>('pending');
  useEffect(() => {
    if (!active) return;
    if (Platform.OS !== 'web') {
      let on = true;
      activateKeepAwakeAsync(TAG)
        .then(() => on && setState('on'))
        .catch(() => on && setState('failed'));
      return () => {
        on = false;
        void deactivateKeepAwake(TAG).catch(() => undefined);
      };
    }
    const nav = typeof navigator !== 'undefined' ? (navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<Sentinel> } }) : undefined;
    if (!nav?.wakeLock) {
      setState('unsupported');
      return;
    }
    let sentinel: Sentinel | undefined;
    let closed = false;
    const acquire = async () => {
      if (closed || document.visibilityState !== 'visible' || (sentinel && !sentinel.released)) return;
      try {
        const s = await nav.wakeLock!.request('screen');
        if (closed) {
          void s.release();
          return;
        }
        sentinel = s;
        setState('on');
      } catch {
        // z. B. Energiesparmodus, fehlende Berechtigung oder ältere iOS-Web-App
        setState('failed');
      }
    };
    // nach App-/Tab-Wechsel erneut anfordern
    const onVisible = () => {
      if (document.visibilityState === 'visible') void acquire();
    };
    document.addEventListener('visibilitychange', onVisible);
    void acquire();
    return () => {
      closed = true;
      document.removeEventListener('visibilitychange', onVisible);
      if (sentinel && !sentinel.released) void sentinel.release().catch(() => undefined);
    };
  }, [active]);
  return state;
}
