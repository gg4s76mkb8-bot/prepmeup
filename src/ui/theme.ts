import { Platform } from 'react-native';

/**
 * Prepmeup Brand-Design – verbindliche Markenfarben (zentral als Design-Tokens):
 *   Soft Linen  #ECE1DB  Hintergründe, ruhige Flächen und Karten        (~60 %)
 *   Harbor Navy #214669  Primärfarbe, Navigation, Überschriften, Buttons (~30 %)
 *   Candy Pink  #F275A6  Akzente, aktive Zustände und Highlights        (~10 %)
 *
 * Kontraste (WCAG 2.1):
 *   Weiß auf Harbor Navy           9,8 : 1  (AA/AAA)
 *   Harbor Navy auf Soft Linen      7,6 : 1  (AA/AAA)
 *   Ink (#13263A) auf Candy Pink    6,0 : 1  (AA) – auf Pink nie weiße Schrift (nur 2,7 : 1)
 *   Muted (#4A5D70) auf Soft Linen  5,3 : 1  (AA)
 * Status wird nie nur über Farbe vermittelt (immer Text und/oder Symbol).
 */
export const BRAND = {
  softLinen: '#ECE1DB',
  harborNavy: '#214669',
  candyPink: '#F275A6',
} as const;

/** Semantische Tokens – alle aus den drei Markenfarben abgeleitet (Tönungen/Schattierungen, Weiß). */
export const T: { background: string; primary: string; accent: string; onPrimary: string; onAccent: string; ink: string } = {
  background: BRAND.softLinen,
  primary: BRAND.harborNavy,
  accent: BRAND.candyPink,
  onPrimary: '#FFFFFF',
  /** dunkle Schrift auf Pink */
  onAccent: '#13263A',
  ink: '#13263A',
};

export const C: Record<
  | 'sand' | 'sandDeep' | 'card' | 'line' | 'sea' | 'navy' | 'navySoft' | 'coast' | 'coastStrong' | 'muted' | 'ink'
  | 'pink' | 'pinkSoft' | 'pinkDeep' | 'mark' | 'white' | 'warnBg' | 'warnInk' | 'placeholder' | 'sage',
  string
> = {
  // Flächen (Soft Linen)
  sand: BRAND.softLinen, // App-Hintergrund
  sandDeep: '#E1D2C9', // dunklere Leinen-Tönung: Spuren, Trenner
  card: '#FBF8F6', // helle Leinen-Tönung: Karten
  line: '#D8C8BE',
  // Harbor Navy
  sea: BRAND.harborNavy, // Hauptaktionen, aktive Navigation (weiße Schrift)
  navy: BRAND.harborNavy, // Überschriften und Text
  navySoft: '#2F5A80',
  coast: '#DDE4EC', // zarte Navy-Tönung: sekundäre Buttons, Info-Flächen
  coastStrong: '#B8C6D5',
  muted: '#4A5D70',
  ink: T.ink,
  // Candy Pink
  pink: BRAND.candyPink, // Akzente, aktive Zustände – Schrift darauf: C.ink
  pinkSoft: '#FCE3ED', // zarte Pink-Tönung: Highlights, Hinweise
  pinkDeep: '#E35A92',
  // dunkler Akzent für die Wortmarke („me“) – auf Soft Linen gut lesbar
  mark: '#B23A6E',
  white: '#FFFFFF',
  // Hinweise: Pink-Tönung + dunkle Schrift + Symbol (nicht nur Farbe)
  warnBg: '#FCE3ED',
  warnInk: T.ink,
  placeholder: '#6B7C8D',
  // ruhiges Salbeigrün: nur für Fortschritt/Status (Gemüse, Tag geplant) – nie als Textfarbe
  sage: '#8DA47E',
};

/**
 * Zwei Designmodi – unabhängig vom Geschlecht frei wählbar, je Konto gespeichert:
 *   Candy Pink Edition: Soft Linen, Harbor Navy, Candy Pink #F275A6
 *   Harbor Blue Edition: Soft Linen, Harbor Navy, Ocean Blue #5B91BF
 * Kontraste: Ink (#13263A) auf Ocean Blue 4,6 : 1 (AA) – Schrift auf dem Akzent ist immer Ink,
 * nie Weiß (3,3 : 1) und nie Navy (2,9 : 1).
 */
export type ThemeId = 'candy' | 'harbor';
export const THEMES: Record<ThemeId, { name: string; text: string; accent: string; accentSoft: string; accentDeep: string; mark: string }> = {
  candy: { name: 'Candy Pink Edition', text: 'Soft Linen, Harbor Navy und Candy Pink', accent: BRAND.candyPink, accentSoft: '#FCE3ED', accentDeep: '#E35A92', mark: '#B23A6E' },
  harbor: { name: 'Harbor Blue Edition', text: 'Soft Linen, Harbor Navy und Ocean Blue', accent: '#5B91BF', accentSoft: '#DCE9F4', accentDeep: '#3F78A8', mark: '#2F6A9E' },
};
export const OCEAN_BLUE = THEMES.harbor.accent;

let currentTheme: ThemeId = 'candy';
export const themeId = () => currentTheme;

/** Akzentfarbe zentral umschalten (Tokens werden in place aktualisiert, die App wird neu gezeichnet). */
export function applyTheme(id: ThemeId | undefined) {
  const t = THEMES[id ?? 'candy'] ?? THEMES.candy;
  currentTheme = id ?? 'candy';
  T.accent = t.accent;
  C.pink = t.accent;
  C.pinkSoft = t.accentSoft;
  C.pinkDeep = t.accentDeep;
  C.mark = t.mark;
  C.warnBg = t.accentSoft;
}

/** Plus Jakarta Sans – moderne, sportliche Grotesk. Familien je Schnitt (kein fontWeight nötig). */
export const FONT = {
  400: 'PlusJakartaSans_400Regular',
  500: 'PlusJakartaSans_500Medium',
  600: 'PlusJakartaSans_600SemiBold',
  700: 'PlusJakartaSans_700Bold',
  800: 'PlusJakartaSans_800ExtraBold',
} as const;

export const R = { sm: 12, md: 18, lg: 26, pill: 999 };
export const S = { xs: 4, sm: 8, md: 12, lg: 18, xl: 26, xxl: 36 };

export const F = {
  title: { fontSize: 30, lineHeight: 36, fontFamily: FONT[800], color: C.navy, letterSpacing: -0.6 },
  h2: { fontSize: 20, lineHeight: 26, fontFamily: FONT[700], color: C.navy, letterSpacing: -0.2 },
  h3: { fontSize: 17, lineHeight: 22, fontFamily: FONT[700], color: C.navy },
  body: { fontSize: 16, lineHeight: 23, fontFamily: FONT[400], color: C.navy },
  small: { fontSize: 14, lineHeight: 20, fontFamily: FONT[500], color: C.muted },
  tiny: { fontSize: 13, lineHeight: 18, fontFamily: FONT[500], color: C.muted },
  eyebrow: { fontSize: 12, lineHeight: 16, fontFamily: FONT[700], color: C.muted, letterSpacing: 1.2, textTransform: 'uppercase' as const },
  num: { fontVariant: ['tabular-nums'] as 'tabular-nums'[] },
};

export const shadow = Platform.select({
  ios: { shadowColor: BRAND.harborNavy, shadowOpacity: 0.08, shadowRadius: 16, shadowOffset: { width: 0, height: 6 } },
  android: { elevation: 2 },
  default: { boxShadow: '0 6px 22px rgba(33,70,105,0.10)' } as object,
});

export const TABLET_MIN = 768;
