import { cleanOcr, fixOcr } from '../ocr';

it('entfernt Statusleiste und Zeichenreste, behält Zutaten und einzelne Mengen', () => {
  expect(cleanOcr('9:41 ull 5G\n< Zurück\n• •\n200 g  Mehl\n\n\n\nÄpfel\n1\n2 Eier\n|')).toBe('Zurück\n200 g Mehl\nÄpfel\n1\n2 Eier');
});

it('korrigiert typische Lesefehler bei Mengen', () => {
  expect(fixOcr('Pfeffer %TL')).toBe('Pfeffer ½ TL');
  expect(fixOcr('259g')).toBe('25 g');
  expect(fixOcr('Weißer Balsamico 159')).toBe('Weißer Balsamico 15 g');
  expect(fixOcr('Honig 1TL')).toBe('Honig 1 TL');
  expect(fixOcr('250g')).toBe('250 g');
  expect(fixOcr('1 Stück, rot')).toBe('1 Stück, rot');
  expect(fixOcr('2%')).toBe('2½');
  expect(fixOcr('Eier 19')).toBe('Eier 19');
  expect(fixOcr('19g')).toBe('19 g');
  expect(fixOcr('250 9')).toBe('250 g');
  expect(fixOcr('300 q')).toBe('300 g');
  expect(fixOcr('Honig ATL')).toBe('Honig 1 TL');
  expect(fixOcr('Salz I TL')).toBe('Salz 1 TL');
  expect(fixOcr('ATLANTIK')).toBe('ATLANTIK');
  expect(fixOcr('A400 g Tomaten')).toBe('400 g Tomaten');
  expect(fixOcr('Quark 250 g')).toBe('Quark 250 g');
  expect(fixOcr('Weißer Balsamico 15 9')).toBe('Weißer Balsamico 15 g');
  expect(fixOcr('— 4APortionen +')).toBe('— 4 Portionen +');
});

test('Zeichensalat ohne Vokal fällt weg, echte Zutaten bleiben', () => {
  expect(cleanOcr('TTTN\nPfeffer\nBackpulver')).toBe('Pfeffer\nBackpulver');
});
