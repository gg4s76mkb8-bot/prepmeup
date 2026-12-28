import { cleanOcr, cleanOcrLines, mergeShots, OcrLine, pageQuality } from '../ocrText';
import { extractExtras, FROM_TEXT_ISSUE, ingredientsFromSteps, scanLevel, scanToDraft, ScanPage, UNSURE_ISSUE } from '../recipeScan';
import { fixUmlauts } from '../umlauts';
import { parseIngredientLine } from '../instagram';

/**
 * Abnahmefälle „Rezepte aus Fotos und Screenshots“ – bereinigte, neutrale Texte, wie sie die Texterkennung
 * liefert (keine echten Fotos, keine persönlichen Daten).
 */
const page = (raw: string, quality?: ScanPage['quality'], unsure?: string[]): ScanPage => ({ text: cleanOcr(raw), raw, quality, unsure });
const good = { conf: 88, lines: 20, dropped: 1, letters: 600 };
const ing = (r: ReturnType<typeof scanToDraft>, name: string) => r.draft.ingredients.find((i) => i.name.toLowerCase().includes(name.toLowerCase()));

describe('Gedrucktes Kochbuch (zweispaltig, Zeiten, Temperatur, Serviervorschlag)', () => {
  const raw = `Apfel-Zimt-Muffins
Für 12 Stück
Zubereitungszeit: 20 Min. | Backzeit: 25 Min.
Zutaten
2 Äpfel
250gMehl
2 TL Backpulver
1 TL Zimt
100 g Zucker
2Eier
125 ml Milch
80 ml Ol
Zubereitung
1. Den Backofen auf 180 °C (Umluft 160 °C) vorheizen.
2. Äpfel schälen und in kleine Wurfel schneiden.
3. Mehl, Backpulver, Zimt und Zucker mischen. Eier, Milch und Öl
verrühren und unter die Mehlmischung rühren.
4. Teig in die Mulden füllen und 25 Minuten backen.
Serviervorschlag: Mit Puderzucker bestäubt servieren.
42`;
  const r = scanToDraft([page(raw, good)]);

  it('Titel, Portionen, Zeiten, Temperatur und Präsentation', () => {
    expect(r.draft.title).toBe('Apfel-Zimt-Muffins');
    expect(r.draft.servings).toBe(12);
    expect(r.draft.minutes).toBe(20);
    expect(r.extras.bakeTime).toBe('25 Min.');
    expect(r.extras.temperature).toBe('180 °C, 160 °C Umluft');
    expect(r.extras.presentation).toBe('Mit Puderzucker bestäubt servieren.');
    expect(r.level).toBe('good');
  });

  it('Zutaten mit Mengen und Einheiten – zusammengeschriebene Angaben getrennt, Umlaute korrigiert', () => {
    expect(r.draft.ingredients.map((i) => [i.amount, i.unit, i.name])).toEqual([
      [2, 'Stück', 'Äpfel'],
      [250, 'g', 'Mehl'],
      [2, 'TL', 'Backpulver'],
      [1, 'TL', 'Zimt'],
      [100, 'g', 'Zucker'],
      [2, 'Stück', 'Eier'],
      [125, 'ml', 'Milch'],
      [80, 'ml', 'Öl'],
    ]);
  });

  it('Schritte getrennt von Zutaten, umbrochene Sätze zusammengeführt, Serviervorschlag kein Schritt', () => {
    expect(r.draft.steps).toHaveLength(4);
    expect(r.draft.steps[1]).toBe('Äpfel schälen und in kleine Würfel schneiden.');
    expect(r.draft.steps[2]).toMatch(/Öl verrühren und unter die Mehlmischung rühren\.$/);
    expect(r.draft.steps.join(' ')).not.toMatch(/Puderzucker/);
    // Seitenzahl ist kein Inhalt
    expect(r.text).not.toMatch(/^42$/m);
  });
});

describe('Handschrift (unsicher gelesen)', () => {
  const raw = `Omas Linsensuppe
250 g Linsen
2 Mohren
1 Zwiebel
2Knoblauchzehen
1 l Gemusebrühe
Salz nach Gefühl
Linsen waschen. Gemüse
klein schneiden und mit
der Brühe 30 Min kochen.`;
  const r = scanToDraft([page(raw, { conf: 54, lines: 14, dropped: 4, letters: 160 }, ['Mohren', 'Linsensuppe'])]);

  it('„2Knoblauchzehen“ ⇒ 2 Zehen Knoblauch, „Salz nach Gefühl“ ohne Zahl, Umlaute', () => {
    expect(ing(r, 'Knoblauch')).toMatchObject({ amount: 2, unit: 'Zehe', name: 'Knoblauch' });
    expect(ing(r, 'Salz')).toMatchObject({ unit: 'nach Gefühl', amount: undefined });
    expect(ing(r, 'Möhren')).toMatchObject({ amount: 2 });
    expect(ing(r, 'Gemüsebrühe')).toMatchObject({ amount: 1, unit: 'l' });
  });

  it('Unsicheres wird markiert, gezielter Hinweis statt Zeichensalat', () => {
    expect(r.level).toBe('weak');
    expect(r.hint).toMatch(/schwer lesbar/);
    expect(ing(r, 'Möhren')!.issues).toContain(UNSURE_ISSUE);
    expect(ing(r, 'Zwiebel')!.issues).not.toContain(UNSURE_ISSUE);
    expect(r.titleUnsure).toBe(true);
  });

  it('Schritte aus umbrochenem Fließtext', () => {
    expect(r.draft.steps.join(' ')).toMatch(/Gemüse klein schneiden und mit der Brühe 30 Min kochen/);
    expect(r.draft.ingredients.some((i) => /schneiden|waschen/.test(i.name))).toBe(false);
  });
});

describe('Digitaler Screenshot (Instagram/Pinterest) mit Bedienelementen', () => {
  const raw = `13:13 LTE 80 %
< Zurück
foodblog.beispiel
Cremige One-Pot-Pasta
Gefällt 1.234 Mal
Zutaten für 2 Portionen:
200 g Spaghetti
1 Zwiebel
400 ml Gemüsebrühe
100 g Frischkäse
#pasta #onepot
Zubereitung:
Zwiebel würfeln und in einem Topf anbraten.
Spaghetti und Brühe zugeben und 10 Minuten köcheln.
Frischkäse unterrühren.
... mehr anzeigen`;
  const r = scanToDraft([page(raw, good)]);
  it('keine Bedienreste, saubere Zuordnung', () => {
    expect(r.draft.servings).toBe(2);
    expect(r.draft.ingredients.map((i) => i.name)).toEqual(['Spaghetti', 'Zwiebel', 'Gemüsebrühe', 'Frischkäse']);
    expect(r.draft.steps).toHaveLength(3);
    expect(r.text).not.toMatch(/13:13|#pasta/);
  });
});

describe('Mehrere Screenshots eines Rezepts (Überlappung beim Scrollen)', () => {
  const a = `Gemüse-Curry
4 Portionen
Zutaten
1 Süßkartoffel
1 Dose Kichererbsen
400 ml Kokosmilch
2 EL Currypaste`;
  const b = `400 ml Kokosmilch
2 EL Currypaste
1 Bund Koriander
Zubereitung
1. Süßkartoffel würfeln und mit der Currypaste anrösten.
2. Kokosmilch und Kichererbsen zugeben, 20 Minuten köcheln.
3. Mit Koriander servieren.`;
  const r = scanToDraft([page(a, good), page(b, good)]);
  it('jede Zutat genau einmal, Schritte vollständig', () => {
    expect(r.draft.ingredients.map((i) => i.name)).toEqual(['Süßkartoffel', 'Kichererbsen', 'Kokosmilch', 'Currypaste', 'Koriander']);
    expect(r.draft.steps).toHaveLength(3);
    expect(r.raw.split('— — —')).toHaveLength(2);
  });
});

describe('Foto mit überlagertem Text (Bildinhalte werden kein Text)', () => {
  const lines: OcrLine[] = [
    { text: 'EINFACHE ZUCCHINI-PUFFER', conf: 86, words: [{ text: 'EINFACHE', conf: 85 }, { text: 'ZUCCHINI-PUFFER', conf: 87 }] },
    { text: 'er 77 Sr BEER', conf: 21, words: ['er', '77', 'Sr', 'BEER'].map((t) => ({ text: t, conf: 20 })) },
    { text: '2 Zucchini', conf: 90, words: [{ text: '2', conf: 92 }, { text: 'Zucchini', conf: 89 }] },
    { text: '1 Ei', conf: 91, words: [{ text: '1', conf: 92 }, { text: 'Ei', conf: 90 }] },
    { text: '4 EL Mehl', conf: 90, words: ['4', 'EL', 'Mehl'].map((t) => ({ text: t, conf: 90 })) },
    { text: 'RN N (4 EIER ie. hr', conf: 30, words: ['RN', 'N', '(4', 'EIER', 'ie.', 'hr'].map((t) => ({ text: t, conf: 28 })) },
    { text: 'Zucchini raspeln, ausdrücken und mit Ei und Mehl verrühren.', conf: 88, words: 'Zucchini raspeln, ausdrücken und mit Ei und Mehl verrühren.'.split(' ').map((t) => ({ text: t, conf: 88 })) },
    { text: 'In Öl goldbraun braten.', conf: 87, words: 'In Öl goldbraun braten.'.split(' ').map((t) => ({ text: t, conf: 87 })) },
  ];
  const text = cleanOcrLines(lines);
  const r = scanToDraft([{ text, raw: lines.map((l) => l.text).join('\n'), quality: pageQuality(lines, text) }]);
  it('Zeichensalat aus dem Foto fällt weg', () => {
    expect(text).not.toMatch(/BEER|EIER ie/);
    expect(r.draft.ingredients.map((i) => i.name)).toEqual(['Zucchini', 'Ei', 'Mehl']);
    expect(r.draft.steps).toHaveLength(2);
  });
});

describe('Zutaten und Zubereitung im Fließtext', () => {
  const raw = `Kartoffelpuffer
Für 4 Personen 500 g Kartoffeln schälen und fein reiben. 1 Zwiebel fein würfeln. Beides mit 2 Eiern und 3 EL Mehl
vermengen, mit Salz und Pfeffer würzen. In heißem Öl portionsweise goldbraun braten.`;
  const r = scanToDraft([page(raw, good)]);
  it('Mengen aus den Sätzen werden Zutaten (zur Prüfung markiert), Schritte bleiben vollständig', () => {
    expect(r.draft.servings).toBe(4);
    const names = r.draft.ingredients.map((i) => i.name);
    expect(names).toEqual(expect.arrayContaining(['Kartoffeln', 'Zwiebel', 'Eier', 'Mehl', 'Salz', 'Pfeffer', 'Öl']));
    expect(ing(r, 'Kartoffeln')).toMatchObject({ amount: 500, unit: 'g' });
    expect(ing(r, 'Eier')).toMatchObject({ amount: 2 });
    expect(ing(r, 'Salz')).toMatchObject({ unit: 'nach Gefühl' });
    expect(ing(r, 'Öl')!.amount).toBeUndefined();
    expect(r.draft.ingredients.every((i) => i.issues.includes(FROM_TEXT_ISSUE))).toBe(true);
    expect(r.draft.steps.join(' ')).toMatch(/500 g Kartoffeln schälen/);
    expect(r.draft.steps.join(' ')).toMatch(/goldbraun braten/);
  });
});

describe('Bausteine', () => {
  it('Umlaute nur bei bekannten Küchenwörtern', () => {
    expect(fixUmlauts('2 Mohren fur den Teig')).toBe('2 Möhren für den Teig');
    expect(fixUmlauts('1 Kiirbis')).toBe('1 Kürbis');
    expect(fixUmlauts('GroBe Kase-Würfel')).toBe('Größe Käse-Würfel');
    expect(fixUmlauts('Apfel schon schälen')).toBe('Apfel schon schälen');
    expect(fixUmlauts('ZUTATEN FUR 4')).toBe('ZUTATEN FÜR 4');
  });

  it('Mengen: zusammengeschrieben, Einheit im Wort, nach Gefühl', () => {
    expect(parseIngredientLine('1Ei')).toMatchObject({ amount: 1, unit: 'Stück', name: 'Ei' });
    expect(parseIngredientLine('250gMehl')).toMatchObject({ amount: 250, unit: 'g', name: 'Mehl' });
    expect(parseIngredientLine('2Knoblauchzehen')).toMatchObject({ amount: 2, unit: 'Zehe', name: 'Knoblauch' });
    expect(parseIngredientLine('Salz nach Gefühl')).toMatchObject({ unit: 'nach Gefühl', amount: undefined, name: 'Salz' });
  });

  it('Zeiten, Temperatur: nur Angegebenes, reine Angabezeilen verschwinden aus dem Text', () => {
    const { extras, rest } = extractExtras('Gesamtzeit: 1 Std.\nBackofen: 200 Grad Ober-/Unterhitze\nDen Auflauf 30–35 Minuten im Ofen backen.');
    expect(extras).toMatchObject({ totalMinutes: 60, temperature: '200 °C Ober-/Unterhitze', bakeTime: '30–35 Min.' });
    expect(rest).toBe('Den Auflauf 30–35 Minuten im Ofen backen.');
    expect(extractExtras('Nudeln 10 Minuten kochen.').extras).toEqual({});
  });

  it('Fließtext ohne Mengen erzeugt keine erfundenen Zutaten', () => {
    expect(ingredientsFromSteps(['Alles gut verrühren und servieren.'])).toEqual([]);
  });

  it('Lesbarkeit: unlesbare Bilder ⇒ gezielter Hinweis', () => {
    expect(scanLevel([{ text: '', raw: '' }]).level).toBe('unreadable');
    expect(scanLevel([page('Linsen-Dal\n200 g Linsen\n1 Zwiebel\nAlles kochen.', good), { text: 'x', raw: 'x' }])).toMatchObject({ level: 'weak', hint: expect.stringMatching(/Bild 2/) });
  });

  it('mergeShots bleibt die gemeinsame Zusammenführung', () => {
    expect(mergeShots(['Titel\n200 g Mehl', '200 g Mehl\n1 Ei'])).toBe('Titel\n200 g Mehl\n\n1 Ei');
  });
});

/** echte Rohtexte der Texterkennung (Tesseract) aus den neutralen Browser-Testbildern von e2e/photoscan.e2e.js */
describe('Rohtexte der Texterkennung', () => {
  const run = (parts: string[]) => scanToDraft(parts.map((p) => ({ text: cleanOcr(p), raw: p })));
  const list = (r: ReturnType<typeof scanToDraft>) => r.draft.ingredients.map((i) => `${i.amount ?? ''} ${i.unit} ${i.name}`.trim());

  it('Handschrift: „11 bemüsebrühe“, „nach befühl“, „(insen“ ⇒ korrigiert, Satz über Zeilen', () => {
    const r = run(['Omas linsen Suppe\n\n250 g Linsen\n\n2 Möhren\n\n1 Zwiebel\n\n2 Knoblauchzehen\n\n11 bemüsebrühe\n\nSalz nach befühl\n\n(insen waschen. bemüse klein\nschneiden und mit der Brühe\n30 Min. kochen.']);
    expect(list(r)).toEqual(['250 g Linsen', '2 Stück Möhren', '1 Stück Zwiebel', '2 Zehe Knoblauch', '1 l Gemüsebrühe', 'nach Gefühl Salz']);
    expect(r.draft.steps).toEqual(['Linsen waschen. Gemüse klein schneiden und mit der Brühe 30 Min. kochen.']);
  });

  it('Social-Media-Screenshots: Statusleiste, Profil, Zähler, Hashtags weg; Überlappung einmal', () => {
    const r = run([
      '13:13 LTE 80 %\n< Zurück\nfoodblog.beispiel - Folgen\n9C9>» Gefällt 1.234 Mal\nCremige One-Pot-Pasta\nZutaten für 2 Portionen:\n200 g Spaghetti\n1 Zwiebel\n400 ml Gemüsebrühe',
      '13:13 LTE 80 %\n< Zurück\nfoodblog.beispiel - Folgen\nA400 ml Gemüsebrühe\n100 g Frischkäse\n1 Handvoll Spinat\nZubereitung:\nZwiebel würfeln und in einem Topf\nanbraten.\nSpaghetti und Brühe zugeben und 10\nMinuten köcheln.\nFrischkäse und Spinat unterrühren.\n#pasta #onepot\nAlle 48 Kommentare ansehen',
    ]);
    expect(r.draft.title).toBe('Cremige One-Pot-Pasta');
    expect(list(r)).toEqual(['200 g Spaghetti', '1 Stück Zwiebel', '400 ml Gemüsebrühe', '100 g Frischkäse', '1 Handvoll Spinat']);
    expect(r.draft.steps).toEqual(['Zwiebel würfeln und in einem Topf anbraten.', 'Spaghetti und Brühe zugeben und 10 Minuten köcheln.', 'Frischkäse und Spinat unterrühren.']);
  });

  it('Foto mit Text: „| 1Ei“ bleibt als Zutat erhalten', () => {
    const r = run(['ZUCCHINI-PUFFER\n| Zutaten\n2 Zucchini\n| 1Ei\n4 EL Mehl\nZubereitung\nZucchini raspeln, ausdrücken und mit Ei und\nMehl verrühren.\nIn Öl goldbraun braten.']);
    expect(list(r)).toEqual(['2 Stück Zucchini', '1 Stück Ei', '4 EL Mehl']);
    expect(r.draft.steps).toHaveLength(2);
  });

  it('Notiz-App: „< Notizen“ ist kein Titel, Sätze über Zeilenumbrüche hinweg', () => {
    const r = run(['< Notizen\n\nKartoffelpuffer\n\nFür 4 Personen 500 g Kartoffeln schälen und\nfein reiben. 1 Zwiebel fein würfeln. Beides mit\n2 Eiern und 3 EL Mehl vermengen, mit Salz\nund Pfeffer würzen. In heißem Öl\nportionsweise goldbraun braten.']);
    expect(r.draft.title).toBe('Kartoffelpuffer');
    expect(r.draft.steps).toEqual(['500 g Kartoffeln schälen und fein reiben.', '1 Zwiebel fein würfeln.', 'Beides mit 2 Eiern und 3 EL Mehl vermengen, mit Salz und Pfeffer würzen.', 'In heißem Öl portionsweise goldbraun braten.']);
  });
});

it('Temperatur über einen Zeilenumbruch hinweg („(Umluft“ / „160 °C)“)', () => {
  const r = scanToDraft([page('Muffins\nZubereitung\n1. Den Backofen auf 180 °C (Umluft\n160 °C) vorheizen.\n2. Backen.', good)]);
  expect(r.extras.temperature).toBe('180 °C, 160 °C Umluft');
});

it('typische Verwechslungen zwischen Menge und Zutat: „200 9 Mehl“, „400 mi Milch“', () => {
  const r = scanToDraft([page('Pfannkuchen\n200 9 Mehl\n3 Eier\n400 mi Milch\n1 Prise Salz\nAlles verrühren und ausbacken.', good)]);
  expect(r.draft.ingredients.map((i) => `${i.amount} ${i.unit} ${i.name}`)).toEqual(['200 g Mehl', '3 Stück Eier', '400 ml Milch', '1 Prise Salz']);
});
