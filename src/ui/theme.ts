import { Platform } from 'react-native';

export const C = {
  sand: '#F4ECDF', // warmes Sandbeige – Hintergrund
  sandDeep: '#EADFCC',
  card: '#FFFCF7',
  coast: '#DCEBF2', // helles Küstenblau – Flächen
  coastStrong: '#BBD7E5',
  navy: '#15314B', // dunkles Blau – Text & Hauptaktionen
  navySoft: '#2C4A66',
  muted: '#4B5F73',
  line: '#E2D5C1',
  pink: '#C72C66', // pinker Akzent (weißer Text erreicht ≥ 4,5:1)
  pinkSoft: '#FADCE7',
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
  ios: { shadowColor: '#15314B', shadowOpacity: 0.08, shadowRadius: 12, shadowOffset: { width: 0, height: 4 } },
  android: { elevation: 2 },
  default: { boxShadow: '0 4px 16px rgba(21,49,75,0.08)' } as object,
});

export const TABLET_MIN = 768;
