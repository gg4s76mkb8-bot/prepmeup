import { cleanOcr } from '../ocr';

it('entfernt Statusleiste und Zeichenreste, behält Zutaten', () => {
  expect(cleanOcr('9:41 ull 5G\n< Zurück\n• •\n200 g  Mehl\n\n\n\n2 Eier\n|')).toBe('< Zurück\n200 g Mehl\n2 Eier');
});
