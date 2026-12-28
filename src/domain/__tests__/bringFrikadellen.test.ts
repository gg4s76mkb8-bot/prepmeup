import fs from 'fs';
import path from 'path';
import { cleanOcr, cleanOcrLines, isGibberish, mergeShots } from '../../ui/ocr';
import { structureScreenshotText } from '../recipeText';
import { draftFromText } from '../webImport';
import { fmtAmount, fmtIngredientLine, midAmount, parseQty, qtyText } from '../units';
import { parseIngredientLine } from '../instagram';
import { recipeNutrition } from '../nutrition';

// Texterkennung (Tesseract wie in der App, mit Sicherheitswerten je Wort) von zwei Bring!-Screenshots:
// Rezeptfoto + Fließtext-Beschreibung + Bedienelemente, danach Zutaten-Kacheln mit „Das hast du vermutlich“.
const shots: { raw: string; lines: { text: string; conf: number; words: { text: string; conf: number }[] }[] }[] = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'fixtures/bring-ocr-frikadellen.json'), 'utf8'),
);

// So sah der erkannte Text bisher in der App aus (Fehlerbild): Zeichensalat aus dem Foto, Bedienelemente, Kacheln
const OLD_RESULT = `er 77 Sr BEER
RN N (4 EIER ie. hr“ un 9 A v RER
Ne Z/ % BEER 5
Frikadellen
500 g Hackfleisch (Rind) 1Ei1 Zwiebel 1
Koblauchzehe
1 Esslöffel Senf Salz, Pfeffer, Paprika
Paniermehl 2–3
EL (so dass die Masse gut zusammenhält)
Alles
vermengen und Frikadellen formen Die
Frikadellen
nochmal in Paniermehl wenden ( backt
sich besser)
Dann von beiden Seiten gut anbraten
und dann so 20
bis 25 Minuten bei etwas weniger Hitze
brutzeln...
«9 Öffne Website )
4 Portionen C) &)
Ausgewählte Liste Wocheneinkauf v
| 5 Artikel hinzufügen |

Hackfleisch
SUREV Rindt 500 g
1
W) Zwiebeln
1
Senf
1EL
Knoblauch
1 Zehe
Das hast du vermutlich
Salz
Pfeffer`;

const EXPECTED_INGREDIENTS = [
  '500 g Hackfleisch (Rind)',
  '1 Ei',
  '1 Zwiebel',
  '1 Zehe Knoblauch',
  '1 EL Senf',
  'Salz nach Gefühl',
  'Pfeffer nach Gefühl',
  'Paprika (Gewürz) nach Gefühl',
  '2–3 EL Paniermehl (so dass die Masse gut zusammenhält)',
];
const EXPECTED_STEPS = [
  'Alles vermengen und Frikadellen formen.',
  'Die Frikadellen nochmal in Paniermehl wenden (backt sich besser).',
  'Dann von beiden Seiten gut anbraten und dann so 20 bis 25 Minuten bei etwas weniger Hitze brutzeln…',
];
const section = (text: string, head: string) => {
  const ls = text.split('\n');
  const i = ls.indexOf(head);
  const out: string[] = [];
  for (let k = i + 1; k < ls.length && ls[k].trim(); k++) out.push(ls[k]);
  return out;
};

describe('Bring!-Screenshots „Frikadellen“: Bereinigung vor der Vorschau', () => {
  const parts = shots.map((s) => cleanOcrLines(s.lines));

  it('kein Zeichensalat aus dem Foto, keine Bedienelemente, Portionen bleiben', () => {
    expect(parts[0].split('\n')[0]).toBe('Frikadellen');
    expect(parts[0]).toContain('4 Portionen');
    const all = parts.join('\n');
    expect(all).not.toMatch(/Öffne Website|Ausgewählte Liste|Artikel hinzufügen|Wocheneinkauf|SULEV|GC\)|\bIo\b/);
  });

  it('unsicher gelesene, aber echte Inhalte bleiben erhalten', () => {
    const L = (text: string, conf: number, ws: [string, number][]) => ({ text, conf, words: ws.map(([t, c]) => ({ text: t, conf: c })) });
    expect(
      cleanOcrLines([
        L('Spaghetti', 33, [['Spaghetti', 33]]),
        L('200 g', 90, [['200', 92], ['g', 88]]),
        L('400 9', 68, [['400', 90], ['9', 51]]),
        L('A Portionen () ©)', 78, [['A', 80], ['Portionen', 90], ['()', 52], ['©)', 70]]),
        L('Das hast. du vermutlich', 52, [['Das', 26], ['hast.', 26], ['du', 64], ['vermutlich', 90]]),
        L('EHER EINEN', 0, [['EHER', 0], ['EINEN', 0]]),
      ]),
    ).toBe('Spaghetti\n200 g\n400 g\n4 Portionen\nDas hast du vermutlich');
  });

  it('Zeichensalat-Erkennung', () => {
    for (const l of ['er 77 Sr BEER', 'RN N (4 EIER ie. hr“ un 9 A v RER', 'Ne Z/ % BEER 5', 'ENTER SE EEE RE']) expect(isGibberish(l)).toBe(true);
    for (const l of ['Frikadellen', '500 g Hackfleisch (Rind)', '1 EL Öl', 'Salz, Pfeffer, Paprika', 'ZUTATEN', '4 Portionen', '200 g', '1 Zehe']) expect(isGibberish(l)).toBe(false);
  });

  it.each([
    ['Erkennung mit Sicherheitswerten', () => mergeShots(parts)],
    ['bisheriger Rohtext (nur Text)', () => cleanOcr(OLD_RESULT)],
  ])('%s ⇒ gegliederter Rezepttext', (_n, get) => {
    const st = structureScreenshotText(get());
    expect(st.changed).toBe(true);
    expect(st.text.split('\n').slice(0, 2)).toEqual(['Frikadellen', '4 Portionen']);
    expect(section(st.text, 'Zutaten')).toEqual(EXPECTED_INGREDIENTS);
    expect(section(st.text, 'Zubereitung')).toEqual(EXPECTED_STEPS.map((s, i) => `${i + 1}. ${s}`));
  });
});

describe('Bring!-Screenshots „Frikadellen“: strukturiertes Rezept', () => {
  const d = draftFromText(structureScreenshotText(mergeShots(shots.map((s) => cleanOcrLines(s.lines)))).text);
  const by = (n: string) => d.ingredients.find((i) => i.name.startsWith(n))!;

  it('Titel, 4 Portionen; die 20–25 Minuten sind keine Gesamtzeit', () => {
    expect(d.title).toBe('Frikadellen');
    expect(d.servings).toBe(4);
    expect(d.minutes).toBeUndefined();
  });

  it('jede Zutat genau einmal – auch aus „Das hast du vermutlich“', () => {
    expect(d.ingredients.map((i) => (i.note ? `${i.name} (${i.note})` : i.name))).toEqual(['Hackfleisch (Rind)', 'Ei', 'Zwiebel', 'Knoblauch', 'Senf', 'Salz', 'Pfeffer', 'Paprika (Gewürz)', 'Paniermehl (so dass die Masse gut zusammenhält)']);
    expect(by('Hackfleisch')).toMatchObject({ amount: 500, unit: 'g', foodId: 'rinderhack' });
    expect(by('Ei')).toMatchObject({ amount: 1, unit: 'Stück', foodId: 'ei' });
    expect(by('Zwiebel')).toMatchObject({ amount: 1, unit: 'Stück', foodId: 'zwiebel' });
    expect(by('Knoblauch')).toMatchObject({ amount: 1, unit: 'Zehe', foodId: 'knoblauch' });
    expect(by('Senf')).toMatchObject({ amount: 1, unit: 'EL' });
  });

  it('Gewürze „nach Gefühl“, Paprika als Gewürz', () => {
    for (const n of ['Salz', 'Pfeffer', 'Paprika']) expect(by(n)).toMatchObject({ unit: 'nach Gefühl', amount: undefined, foodId: 'gewuerz' });
  });

  it('Mengenspanne „2–3 EL“ bleibt erhalten', () => {
    const p = by('Paniermehl');
    expect(p.amount).toBe(3);
    expect(p.rangeMin).toBeCloseTo(2 / 3);
    expect(fmtAmount(p.amount, p.unit, p.rangeMin)).toBe('2–3 EL');
    expect(p.issues).toEqual([]);
  });

  it('Zubereitung vollständig und getrennt, keine Schritte als Zutat', () => {
    expect(d.steps).toEqual(EXPECTED_STEPS);
    expect(d.unclear).toBeUndefined();
  });

  it('nur echte Lücken werden markiert', () => {
    expect(d.ingredients.filter((i) => i.issues.length).map((i) => i.name)).toEqual([]);
  });

  it('Nährwerte ohne Doppelzählung (Hackfleisch genau einmal)', () => {
    const r = { id: 'x', title: d.title, servings: 4, steps: d.steps, ingredients: d.ingredients, tags: [], favorite: false, createdAt: 0, updatedAt: 0 };
    const n = recipeNutrition(r as never);
    // 500 g Rinderhack ≈ 100 g Protein, + Ei ≈ 7 g … klar unter dem Doppelten
    expect(n.total.protein).toBeGreaterThan(95);
    expect(n.total.protein).toBeLessThan(150);
  });
});

describe('Zusammenführen: Abgleich statt Aneinanderhängen', () => {
  it('abweichende Menge ⇒ gezielter Prüfhinweis statt Addition', () => {
    const st = structureScreenshotText('Rührei\nFür 2 Personen\n3 Eier 1 EL Butter Salz Alles verquirlen und in der Pfanne stocken lassen\n2 Portionen\nEier\n4\nButter\n1 EL');
    expect(section(st.text, 'Zutaten')[0]).toBe('3 Eier (andere Menge in der Zutatenübersicht: 4)');
    const d = draftFromText(st.text);
    const ei = d.ingredients.find((i) => i.name === 'Eier')!;
    expect(ei.amount).toBe(3);
    expect(ei.issues).toEqual(['Unterschiedliche Mengen erkannt: 3 Stück oder 4 – bitte prüfen']);
    expect(d.ingredients.filter((i) => i.name === 'Butter')).toHaveLength(1);
  });

  it('Zutat nur in der Übersicht (z. B. „Das hast du vermutlich“) wird ergänzt, Plural/Schreibfehler erkannt', () => {
    const st = structureScreenshotText('Linsensuppe\n200 g rote Linsen 2 Karotten Alles in einem Topf weich kochen und pürieren\n2 Portionen\nLinsen\n200 g\nKarrotte\n2\nDas hast du vermutlich\nOlivenöl');
    expect(section(st.text, 'Zutaten')).toEqual(['200 g rote Linsen', '2 Karotten', 'Olivenöl']);
  });

  it('nur Zutatenübersicht (ohne Beschreibung): Menge und Zusatz zusammengeführt', () => {
    const st = structureScreenshotText('Burger\nPatties aus Hackfleisch mit Brötchen und Salat belegen\nund kurz grillen.\n2 Portionen\nHackfleisch\nRindt 500g\nBrötchen\n2');
    expect(section(st.text, 'Zutaten')).toEqual(['500 g Hackfleisch (Rind)', '2 Brötchen']);
  });

  it('getrennte Mengen für Teig und Füllung innerhalb der Beschreibung bleiben erhalten', () => {
    const st = structureScreenshotText('Kuchen\n200 g Mehl 100 g Zucker 50 g Mehl 2 Eier\nAlles verrühren und 30 Minuten backen');
    expect(section(st.text, 'Zutaten')).toEqual(['200 g Mehl', '100 g Zucker', '50 g Mehl', '2 Eier']);
  });

  it('bereits gegliederte Texte bleiben unverändert', () => {
    const t = 'Pancakes\nZutaten:\n100 g Mehl\n1 Ei\nZubereitung:\n1. Alles verrühren.';
    expect(structureScreenshotText(t)).toEqual({ text: t, changed: false });
    const f: string[] = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/bring-ocr-fruehstueckstaschen.json'), 'utf8'));
    expect(structureScreenshotText(mergeShots(f)).changed).toBe(false);
  });

  it('Bedienelemente einzeln: Website-Button, Listenauswahl, Listenname, Artikel-Button', () => {
    expect(cleanOcr('Frikadellen\n«9° Öffne Website üb)\n4 Portionen GC) &)\nAusgewählte Liste\nWocheneinkauf\n5 Artikel hinzufügen\n20:21')).toBe('Frikadellen\n4 Portionen');
  });
});

describe('Mengenspannen', () => {
  it('Eingabe, Anzeige und Skalierung', () => {
    expect(parseQty('2–3')).toEqual({ amount: 3, rangeMin: 2 / 3 });
    expect(parseQty('2-3')).toEqual({ amount: 3, rangeMin: 2 / 3 });
    expect(parseQty('1,5')).toEqual({ amount: 1.5 });
    expect(parseQty('3-2').amount).toBeUndefined();
    expect(qtyText(3, 'EL', 2 / 3)).toBe('2–3');
    // doppelte Portionen: 4–6 EL
    expect(fmtAmount(6, 'EL', 2 / 3)).toBe('4–6 EL');
    expect(fmtIngredientLine({ name: 'Paniermehl', amount: 3, unit: 'EL', rangeMin: 2 / 3 })).toBe('2–3 EL Paniermehl');
    expect(midAmount(3, 2 / 3)).toBeCloseTo(2.5);
  });
  it('„X 2–3 EL“ und „2 bis 3 EL X“ werden als Spanne erkannt', () => {
    for (const l of ['Paniermehl 2–3 EL', '2 bis 3 EL Paniermehl', '2-3 EL Paniermehl']) {
      const i = parseIngredientLine(l);
      expect([i.name, i.amount, i.unit, i.issues]).toEqual(['Paniermehl', 3, 'EL', []]);
      expect(i.rangeMin).toBeCloseTo(2 / 3);
    }
  });
});
