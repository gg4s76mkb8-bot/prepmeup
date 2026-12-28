import fs from 'fs';
import path from 'path';
import { mergeShots } from '../../ui/ocr';
import { draftFromText } from '../webImport';

// Texterkennung (Tesseract, wie in der App) von drei echten Bring!-Screenshots einer Vorlage:
// Beschreibung mit Fließtext-Zubereitung, Zutaten-Kacheln, „Das hast du vermutlich“, überlappendes Scrollen.
const parts: string[] = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/bring-ocr-fruehstueckstaschen.json'), 'utf8'));

describe('Bring!-Vorlage aus drei Screenshots', () => {
  const d = draftFromText(mergeShots(parts));

  it('Portionen und Titel', () => {
    expect(d.servings).toBe(4);
    expect(d.title).toMatch(/^Protein Frühstückstasche/);
  });

  it('alle 10 Zutaten mit Mengen, ohne Dubletten aus der Überlappung', () => {
    expect(d.ingredients.map((i) => [i.amount, i.amount === undefined ? undefined : i.unit, i.note ? `${i.name} (${i.note})` : i.name, i.foodId])).toEqual([
      [100, 'g', 'Mehl', 'weizenmehl'],
      [100, 'g', 'Magerquark', 'magerquark'],
      [4, 'Stück', 'Eier', 'ei'],
      [90, 'g', 'Schinkenwürfel (veggie)', 'veggie_schinken'],
      [60, 'g', 'Gauda gerieben (Light)', 'gouda'],
      [50, 'g', 'Neutrales Proteinpulver (vegan)', 'proteinpulver'],
      [10, 'g', 'Backpulver', 'backpulver'],
      [1, 'Prise', 'Salz', 'gewuerz'],
      [1, 'Schuss', 'Wasser', 'wasser'],
      [undefined, undefined, 'Petersilie oder Schnittlauch', 'petersilie'],
    ]);
  });

  it('Zubereitung aus dem Fließtext, ohne Nährwertangaben und Bedienelemente', () => {
    expect(d.steps).toHaveLength(5);
    expect(d.steps[0]).toMatch(/^Den Schinken in einer Pfanne anbraten/);
    expect(d.steps[2]).toBe('Die Kugeln sehr platt und dünn ausrollen, damit wir viel Platz für die Füllung haben.');
    expect(d.steps[4]).toMatch(/mit Deckel ausbraten\.$/);
    expect(d.steps.join(' ')).not.toMatch(/kcal|Website|Artikel|Liste/);
  });
});

describe('pflanzliche Varianten', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { porkOf, histamineDefault } = require('../rules');
  it('„Schinkenwürfel (veggie)“ ist kein Schweinefleisch und nicht sicher histaminhaltig', () => {
    const v = { name: 'Schinkenwürfel (veggie)', foodId: 'veggie_schinken' };
    expect(porkOf(v)).toBe('no');
    expect(histamineDefault(v)).toBe('unclear');
    const m = { name: 'Schinkenwürfel', foodId: 'speck' };
    expect(porkOf(m)).toBe('yes');
    expect(histamineDefault(m)).toBe('no');
    expect(porkOf({ name: 'Vegane Salami' })).toBe('no');
  });
});

describe('Erkennungsfehler in der Überschrift', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { parseCaption } = require('../instagram');
  it('„Das hast du veruuilich“ ist eine Überschrift, keine Zutat', () => {
    const d = parseCaption('Test\nZutaten\nMehl\n100 g\nDas hast du veruuilich\nSalz\n1 Prise');
    expect(d.ingredients.map((i: { name: string }) => i.name)).not.toContain('Das hast du veruuilich');
  });
});
