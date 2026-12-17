import { applyTheme, C, T, THEMES, themeId } from '../theme';

const lum = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

describe('Design-Modi', () => {
  afterAll(() => applyTheme('candy'));

  test('Candy Pink Edition: #ECE1DB, #214669, #F275A6', () => {
    applyTheme('candy');
    expect(themeId()).toBe('candy');
    expect(C.pink.toUpperCase()).toBe('#F275A6');
    expect(C.navy.toUpperCase()).toBe('#214669');
    expect(T.background.toUpperCase()).toBe('#ECE1DB');
  });

  test('Harbor Blue Edition: Ocean Blue #5B91BF als Akzent', () => {
    applyTheme('harbor');
    expect(themeId()).toBe('harbor');
    expect(C.pink.toUpperCase()).toBe('#5B91BF');
    expect(C.navy.toUpperCase()).toBe('#214669');
    expect(T.background.toUpperCase()).toBe('#ECE1DB');
  });

  test('Ausreichender Kontrast: Text auf Akzent und Navy auf Hintergrund (WCAG AA ≥ 4,5:1)', () => {
    for (const t of Object.values(THEMES)) expect(contrast(T.onAccent, t.accent)).toBeGreaterThanOrEqual(4.5);
    expect(contrast('#214669', '#ECE1DB')).toBeGreaterThanOrEqual(4.5);
  });
});
