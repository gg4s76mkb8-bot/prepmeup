import { parseMealText } from '../mealImport';
import { mealNutrition } from '../mealPhoto';

const EXAMPLE = `Lachsfilet | 150 | gegart | gebraten | sicher
Kartoffeln | 200 | gegart | gekocht | sicher
Brokkoli | 180 | gegart | gedünstet | wahrscheinlich
Olivenöl (nicht sichtbar) | 10 | roh | – | unsicher`;

describe('ChatGPT-Antwort importieren', () => {
  it('Beispiel: vier Zeilen, Felder, Tabellenzuordnung, nicht sichtbares Öl nur als Vorschlag', () => {
    const r = parseMealText(EXAMPLE);
    expect(r.items.map((i) => [i.name, i.grams, i.cooked, i.preparation, i.confidence, i.foodId])).toEqual([
      ['Lachsfilet', 150, true, 'gebraten', 'hoch', 'lachs'],
      ['Kartoffeln', 200, true, 'gekocht', 'hoch', 'kartoffelpueree'],
      ['Brokkoli', 180, true, 'gedünstet', 'mittel', 'brokkoli'],
      ['Olivenöl', 10, false, undefined, 'niedrig', 'olivenoel'],
    ]);
    expect(r.items[3].pending).toBe(true);
    expect(r.items[3].visible).toBe(false);
    const n = mealNutrition(r.items);
    expect(n.values.veg).toBe(180);
    const confirmed = mealNutrition(r.items.map((i) => ({ ...i, pending: undefined })));
    expect(confirmed.values.fat! - n.values.fat!).toBeCloseTo(10, 0); // Öl erst nach Bestätigung
  });

  it('roh oder gegart: gekochter Reis ≠ roher Reis', () => {
    const cooked = parseMealText('Reis | 150 | gegart | gekocht | sicher').items[0];
    const raw = parseMealText('Reis | 150 | roh | – | sicher').items[0];
    expect(cooked.foodId).toBe('reis_gekocht');
    expect(raw.foodId).toBe('reis');
    expect(mealNutrition([raw]).values.kcal!).toBeGreaterThan(mealNutrition([cooked]).values.kcal! * 2);
  });

  it('Markdown-Tabelle im Codeblock, Kopfzeile, Leerzeichen, Komma-Dezimalzahlen, Spannen', () => {
    const r = parseMealText(['```', '| Lebensmittel | Menge in g | gegart oder roh | Zubereitung | Sicherheit |', '|---|---|---|---|---|', '|  Hähnchenbrust  |  ca. 120,5 g | gegart | gegrillt | sicher |', '| Vollkornnudeln | 180–220 | gegart | gekocht | wahrscheinlich |', '```'].join('\n'));
    expect(r.items.map((i) => [i.name, i.grams])).toEqual([
      ['Hähnchenbrust', 121],
      ['Vollkornnudeln', 200],
    ]);
  });

  it('Aufzählungszeichen und freie Form', () => {
    const r = parseMealText('- **Lachsfilet** | 150 | gegart | gebraten | sicher\n• Lachsfilet, gebraten – ca. 140 g (sicher)\n1. 80 g Feldsalat, roh');
    expect(r.items.map((i) => [i.name, i.grams, i.cooked])).toEqual([
      ['Lachsfilet', 150, true],
      ['Lachsfilet', 140, true],
      ['Feldsalat', 80, false],
    ]);
  });

  it('Rückfragen werden Fragen, keine Lebensmittel; Einleitungssätze ohne Menge werden ignoriert', () => {
    const r = parseMealText(`Hier ist die Analyse deiner Mahlzeit:\n${EXAMPLE}\n\nWurde der Lachs mit Öl gebraten?\nRückfrage: Gab es eine Sauce?`);
    expect(r.items).toHaveLength(4);
    expect(r.questions).toEqual(['Wurde der Lachs mit Öl gebraten?', 'Gab es eine Sauce?']);
  });

  it('unbekannte Lebensmittel: ohne Zuordnung, Nährwerte nicht erfunden', () => {
    const r = parseMealText('Fantasiegericht Xyz | 250 | gegart | gebacken | unsicher');
    expect(r.items[0].foodId).toBeUndefined();
    expect(r.items[0].pending).toBeUndefined();
    const n = mealNutrition(r.items);
    expect(n.values.kcal).toBeUndefined();
    expect(n.missing).toEqual(['Fantasiegericht Xyz']);
  });

  it('leer, fehlerhaft, „Keine Mahlzeit erkannt“, fehlende Menge', () => {
    expect(parseMealText('')).toMatchObject({ items: [], noMeal: false });
    expect(parseMealText('Tut mir leid, das kann ich nicht beurteilen.')).toMatchObject({ items: [], noMeal: false });
    expect(parseMealText('Keine Mahlzeit erkannt')).toMatchObject({ items: [], noMeal: true });
    expect(parseMealText('Brokkoli | ? | gegart | gedünstet | unsicher')).toMatchObject({ items: [], skipped: ['Brokkoli'] });
  });
});
