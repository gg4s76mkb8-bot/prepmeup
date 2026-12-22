import { Platform } from 'react-native';
import { useUi } from './uiStore';

/**
 * Web/PWA: Eine länger geöffnete App lädt neue Versionen nicht von selbst. Beim Zurückkehren in die
 * App (und spätestens alle 30 Minuten) wird geprüft, ob eine neue Version live ist; dann wird neu
 * geladen – nur wenn gerade kein Fenster (z. B. Bearbeiten) offen ist, damit nichts verloren geht.
 */
export function startWebUpdateCheck(): () => void {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return () => undefined;
  const bundle = () => [...document.scripts].map((s) => s.src.split('/').pop() ?? '').find((n) => /^(index|entry)-[0-9a-f]+\.js$/.test(n));
  const current = bundle();
  if (!current) return () => undefined;
  let busy = false;
  const check = async () => {
    if (busy || document.visibilityState !== 'visible' || useUi.getState().sheet) return;
    busy = true;
    try {
      const html = await (await fetch(location.href.split('#')[0], { cache: 'no-store' })).text();
      const m = html.match(/(?:index|entry)-[0-9a-f]+\.js/);
      if (m && m[0] !== current) location.reload();
    } catch {
      /* offline – später erneut */
    } finally {
      busy = false;
    }
  };
  const onVis = () => void check();
  document.addEventListener('visibilitychange', onVis);
  const t = setInterval(onVis, 30 * 60 * 1000);
  return () => {
    document.removeEventListener('visibilitychange', onVis);
    clearInterval(t);
  };
}
