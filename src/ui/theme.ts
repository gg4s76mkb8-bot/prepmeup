import { Platform } from 'react-native';

/** LA-Beach: türkis wie das Wasser, beige wie der Strand, zartes Rosa wie der Sonnenuntergang. */
export const C = {
  sand: '#FCF3E4', // heller Strandsand – Hintergrund
  sandDeep: '#F3E3C7',
  card: '#FFFCF6',
  coast: '#BFEFEA', // helles Lagunen-Türkis – Flächen
  coastStrong: '#86DDD5',
  sea: '#0A7C82', // tiefes Meer-Türkis – Hauptaktionen (weißer Text ≈ 5:1)
  navy: '#0B3A44', // dunkles Ozeanblau – Text
  navySoft: '#155866',
  muted: '#3D6470',
  line: '#EEDCC0',
  pink: '#CF316C', // Rosa-Akzent (weißer Text ≥ 4,5:1)
  pinkSoft: '#FFE0EA', // zartes Rosa – Flächen
  white: '#FFFFFF',
  warnBg: '#FFF1D6',
  warnInk: '#6B4A00',
};

export const R = { sm: 10, md: 16, lg: 22, pill: 999 };
export const S = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 };

export const F = {
  title: { fontSize: 30, lineHeight: 34, fontWeight: '800' as const, color: C.navy, letterSpacing: -0.4 },
  h2: { fontSize: 20, lineHeight: 26, fontWeight: '700' as const, color: C.navy },
  h3: { fontSize: 17, lineHeight: 22, fontWeight: '700' as const, color: C.navy },
  body: { fontSize: 16, lineHeight: 22, color: C.navy },
  small: { fontSize: 14, lineHeight: 19, color: C.muted },
  tiny: { fontSize: 13, lineHeight: 17, color: C.muted },
  num: { fontVariant: ['tabular-nums'] as ('tabular-nums')[] },
};

export const shadow = Platform.select({
  ios: { shadowColor: '#0A7C82', shadowOpacity: 0.08, shadowRadius: 12, shadowOffset: { width: 0, height: 4 } },
  android: { elevation: 2 },
  default: { boxShadow: '0 4px 16px rgba(10,124,130,0.10)' } as object,
});

export const TABLET_MIN = 768;
