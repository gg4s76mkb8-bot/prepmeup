/**
 * Dynamisches App-Icon für die Web-App (PWA auf iPhone, iPad und Android).
 *
 * Das Icon folgt dem aktiven Farbschema: vor dem Login die Auswahl auf dem Start-/Login-Bildschirm
 * (Gerätespeicher), danach die Design-Einstellung im Profil. Umgeschaltet werden Manifest,
 * Apple-Touch-Icon und Favicon; „Zum Home-Bildschirm hinzufügen“ übernimmt dann das passende Icon.
 *
 * Grenzen der Betriebssysteme: Ein bereits installiertes Icon ändern iOS/iPadOS nie nachträglich;
 * Chrome auf Android übernimmt Manifeständerungen nur gelegentlich. Dann hilft erneutes Hinzufügen.
 */
import { Platform } from 'react-native';
import type { ThemeMode } from '../domain/types';

export const ICON_FILES: Record<ThemeMode, { manifest: string; apple: string; favicon: string }> = {
  candy: { manifest: 'manifest.json', apple: 'apple-touch-icon.png', favicon: 'favicon.png' },
  harbor: { manifest: 'manifest-harbor.json', apple: 'apple-touch-icon-harbor.png', favicon: 'favicon-harbor.png' },
};

/** Schema, mit dem die App auf dem Home-Bildschirm liegt (beim ersten Start als App gemerkt). */
const INSTALLED_KEY = 'prepmeup-installed-icon';

const web = () => Platform.OS === 'web' && typeof document !== 'undefined';

function setHref(id: string, href: string) {
  const el = document.getElementById(id) as HTMLLinkElement | null;
  if (el && el.getAttribute('href') !== href) el.setAttribute('href', href);
}

/** Icons und Manifest des aktiven Farbschemas in den Seitenkopf schreiben. */
export function syncWebIcons(theme: ThemeMode) {
  if (!web()) return;
  const f = ICON_FILES[theme] ?? ICON_FILES.candy;
  setHref('pm-manifest', f.manifest);
  setHref('pm-apple-icon', f.apple);
  setHref('pm-favicon', f.favicon);
  // als installierte App gestartet: Icon-Schema einmalig merken
  if (isStandalone()) {
    try {
      if (!localStorage.getItem(INSTALLED_KEY)) localStorage.setItem(INSTALLED_KEY, theme);
    } catch {
      /* Speicher nicht verfügbar */
    }
  }
}

/** Läuft die Web-App als installierte App vom Home-Bildschirm? */
export function isStandalone(): boolean {
  if (!web()) return false;
  const nav = navigator as Navigator & { standalone?: boolean };
  return nav.standalone === true || (typeof matchMedia === 'function' && matchMedia('(display-mode: standalone)').matches);
}

/** Schema des installierten Home-Bildschirm-Icons (nur in der installierten Web-App bekannt). */
export function installedIconTheme(): ThemeMode | undefined {
  if (!isStandalone()) return undefined;
  try {
    const v = localStorage.getItem(INSTALLED_KEY);
    return v === 'candy' || v === 'harbor' ? v : undefined;
  } catch {
    return undefined;
  }
}

export const isIOS = () => web() && (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
