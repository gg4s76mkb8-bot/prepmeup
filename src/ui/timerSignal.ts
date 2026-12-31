/**
 * Signal bei abgelaufenem Koch-/Backtimer: kurzer Dreiklang (Web Audio) und Vibration.
 * Der Ton braucht im Browser eine vorherige Berührung – `primeTimerSound()` wird beim Starten eines Timers aufgerufen.
 */
import { Platform, Vibration } from 'react-native';
import * as Haptics from 'expo-haptics';

type Ctx = { currentTime: number; destination: unknown; resume: () => Promise<void>; createOscillator: () => Osc; createGain: () => Gain };
type Osc = { frequency: { value: number }; connect: (n: unknown) => void; start: (t: number) => void; stop: (t: number) => void };
type Gain = { gain: { setValueAtTime: (v: number, t: number) => void; exponentialRampToValueAtTime: (v: number, t: number) => void }; connect: (n: unknown) => void };

let ctx: Ctx | undefined;

export function primeTimerSound() {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return;
  try {
    const A = (window as unknown as { AudioContext?: new () => Ctx; webkitAudioContext?: new () => Ctx }).AudioContext ?? (window as unknown as { webkitAudioContext?: new () => Ctx }).webkitAudioContext;
    if (!ctx && A) ctx = new A();
    void ctx?.resume();
  } catch {
    ctx = undefined;
  }
}

export function timerSignal() {
  if (Platform.OS === 'web') {
    try {
      primeTimerSound();
      if (ctx) {
        const t0 = ctx.currentTime;
        [0, 0.35, 0.7, 1.4, 1.75, 2.1].forEach((d, k) => {
          const o = ctx!.createOscillator();
          const g = ctx!.createGain();
          o.frequency.value = k % 3 === 2 ? 1046 : 880;
          g.gain.setValueAtTime(0.0001, t0 + d);
          g.gain.exponentialRampToValueAtTime(0.35, t0 + d + 0.02);
          g.gain.exponentialRampToValueAtTime(0.0001, t0 + d + 0.28);
          o.connect(g);
          g.connect(ctx!.destination);
          o.start(t0 + d);
          o.stop(t0 + d + 0.3);
        });
      }
    } catch {
      // Ton nicht verfügbar – die Anzeige bleibt
    }
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) (navigator as Navigator).vibrate?.([400, 200, 400, 200, 400]);
    return;
  }
  Vibration.vibrate([0, 500, 250, 500, 250, 500]);
  void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
}
