import { guessLine, lineScore } from '../lineKind';
import { parseCaption } from '../instagram';
import { parseRecipeHtml } from '../webImport';

describe('Zutat oder Zubereitungsschritt', () => {
  it.each([
    '500 g Hackfleisch (Rind)',
    '1 Zwiebel, fein gewürfelt',
    '1 EL Senf',
    'Salz nach Gefühl',
    'Pfeffer',
    'Öl zum Braten',
    '2 Eier',
    '200 g Feta, zerbröselt',
  ])('„%s“ ist eine Zutat', (line) => {
    expect(lineScore(line)).toBeLessThan(0);
    expect(guessLine(line).kind).toBe('ingredient');
  });

  it.each([
    '2 EL Olivenöl in einer Pfanne erhitzen.',
    'Alle Zutaten in einer Schüssel miteinander vermengen.',
    'Aus der Masse kleine Frikadellen formen.',
    'Den Backofen auf 180 °C vorheizen.',
    '200 ml Sahne dazugeben und 5 Minuten köcheln lassen.',
  ])('„%s“ ist ein Schritt – auch mit Mengenangabe', (line) => {
    expect(lineScore(line)).toBeGreaterThan(0);
    expect(guessLine(line).kind).toBe('step');
  });

  it('kurze Handlung im Zutatenbereich bleibt unklar statt geraten', () => {
    const g = guessLine('Zwiebel würfeln', { section: 'ing' });
    expect(g.unsure).toBe(true);
    expect(guessLine('Zwiebel würfeln', { section: 'steps' }).kind).toBe('step');
  });
});

describe('parseCaption – Kontext aus Überschriften, Sätzen und Nachbarzeilen', () => {
  const TEXT = [
    'Frikadellen',
    '4 Portionen',
    '30 Min.',
    'Zutaten',
    '500 g Hackfleisch (Rind)',
    '1Ei',
    '1 Zwiebel, fein gewürfelt',
    '1 EL Senf',
    'Petersilie',
    'Salz nach Gefühl',
    'Zwiebel würfeln',
    'Alle Zutaten in einer Schüssel miteinander vermengen.',
    'Aus der Masse kleine Frikadellen formen.',
    '2 EL Olivenöl in einer Pfanne erhitzen.',
    'Die Frikadellen von beiden Seiten goldbraun',
    'anbraten.',
    'Tipp: Schmeckt auch kalt.',
  ].join('\n');
  const d = parseCaption(TEXT);
  const names = d.ingredients.map((i) => i.name);

  it('Titel, Portionen, Zeit', () => {
    expect(d.title).toBe('Frikadellen');
    expect(d.servings).toBe(4);
    expect(names.some((n) => /Min/.test(n))).toBe(false);
  });

  it('Zutaten ohne Handlungssätze', () => {
    expect(names).toHaveLength(6);
    expect(names.some((n) => n.startsWith('Zwiebel, fein gewürfelt'))).toBe(true);
    expect(names.some((n) => /erhitzen|vermengen|formen|anbraten/.test(n))).toBe(false);
    const ei = d.ingredients.find((i) => i.name === 'Ei');
    expect(ei?.amount).toBe(1);
  });

  it('Schritte inklusive Sätzen mit Mengen; umbrochene Zeile zusammengeführt', () => {
    expect(d.steps).toContain('2 EL Olivenöl in einer Pfanne erhitzen.');
    expect(d.steps).toContain('Die Frikadellen von beiden Seiten goldbraun anbraten.');
    expect(d.steps).toHaveLength(4);
  });

  it('unklare Zeile wird nicht geraten, Tipp als sonstige Information', () => {
    expect(d.unclear?.map((u) => u.text)).toEqual(['Zwiebel würfeln']);
    expect(d.notes).toEqual(['Tipp: Schmeckt auch kalt.']);
  });

  it('kein Text geht verloren', () => {
    const all = [...d.ingredients.map((i) => i.raw), ...d.steps, ...(d.unclear ?? []).map((u) => u.text), ...(d.notes ?? [])].join(' ');
    for (const w of ['Hackfleisch', 'Senf', 'Petersilie', 'Zwiebel würfeln', 'vermengen', 'formen', 'Olivenöl', 'goldbraun', 'kalt']) expect(all).toContain(w);
  });

  it('ohne Überschrift „Zubereitung“: Handlungssatz beendet die Zutatenliste', () => {
    const p = parseCaption('Rührei\nZutaten:\n3 Eier\n1 EL Butter\nDie Butter in einer Pfanne schmelzen.\nEier verquirlen und in die Pfanne geben.');
    expect(p.ingredients.map((i) => i.name)).toEqual(['Eier', 'Butter']);
    expect(p.steps).toHaveLength(2);
  });
});

describe('Web-Import: Schritte in der Zutatenliste', () => {
  it('Handlungssatz aus recipeIngredient wird Schritt', () => {
    const ld = {
      '@type': 'Recipe',
      name: 'Pasta',
      recipeYield: '2',
      recipeIngredient: ['200 g Spaghetti', '1 Dose Tomaten', 'Die Spaghetti in reichlich Salzwasser bissfest kochen.'],
      recipeInstructions: [{ '@type': 'HowToStep', text: 'Mit Tomatensauce servieren.' }],
    };
    const d = parseRecipeHtml(`<script type="application/ld+json">${JSON.stringify(ld)}</script>`, 'https://example.org/pasta');
    expect(d.ingredients.map((i) => i.name)).toEqual(['Spaghetti', 'Tomaten']);
    expect(d.steps[0]).toBe('Die Spaghetti in reichlich Salzwasser bissfest kochen.');
    expect(d.steps).toHaveLength(2);
  });
});
