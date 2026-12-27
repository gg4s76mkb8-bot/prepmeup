import { scanToDraft } from '../recipeScan';
import { VisionRecipe, visionToPage } from '../visionRecipe';

/**
 * Übersetzung des KI-Ergebnisses in den Rezeptentwurf. Die Eingaben haben die Form, die der Bilderkennungs-Server
 * (tools/vision-worker, festes JSON-Schema) liefert. Ob das Modell ein bestimmtes Foto richtig liest, prüft dieser
 * Test nicht – das zeigt der Abgleich mit dem echten Foto (README → „Abnahme mit eigenem Foto“).
 */
const base: VisionRecipe = { legible: true, title: null, servings: null, ingredients: [], steps: [], info: [], notes: [], unreadable: [], transcription: '' };
const ing = (amount: string | null, unit: string | null, name: string, extra: Partial<VisionRecipe['ingredients'][0]> = {}) => ({ amount, unit, name, note: null, unsure: false, original: '', ...extra });
const list = (r: ReturnType<typeof scanToDraft>) => r.draft.ingredients.map((i) => `${i.amount ?? ''} ${i.unit} ${i.name}`.trim());

describe('KI-Ergebnis ⇒ Rezeptentwurf', () => {
  it('handschriftlicher Zettel (Form wie Crêpes-Teig): 5 Zutaten, 1 Schritt, keine erfundene Portionszahl', () => {
    const v: VisionRecipe = {
      ...base,
      title: 'Crêpes-Teig',
      ingredients: [ing('250', 'g', 'Mehl'), ing('4', null, 'Eier'), ing('500', 'ml', 'Milch'), ing('1', 'Päckchen', 'Vanillezucker'), ing('50', 'g', 'Butter')],
      steps: [{ text: 'Butter schmelzen und unterrühren.', unsure: false }],
      transcription: 'Crepes Teig\n250g Mehl\n4 Eier\n500ml Milch\n1 Päckchen Vanillezucker\n50g Butter\ngeschmolzen u. unterrühren',
    };
    const r = scanToDraft([visionToPage(v)]);
    expect(r.draft.title).toBe('Crêpes-Teig');
    expect(list(r)).toEqual(['250 g Mehl', '4 Stück Eier', '500 ml Milch', '1 Päckchen Vanillezucker', '50 g Butter']);
    expect(r.draft.steps).toEqual(['Butter schmelzen und unterrühren.']);
    expect(r.draft.servings).toBeUndefined();
    expect(r.draft.ingredients.every((i) => !i.issues.some((x) => /Unsicher/.test(x)))).toBe(true);
    expect(r.raw).toMatch(/geschmolzen u\. unterrühren/);
    expect(r.level).toBe('good');
  });

  it('unsicher gelesene Zutat wird direkt an der Zutat markiert', () => {
    const r = scanToDraft([visionToPage({ ...base, title: 'Kuchen', ingredients: [ing('200', 'g', 'Mehl'), ing('2', 'EL', 'Kakao', { unsure: true })] })]);
    const kakao = r.draft.ingredients.find((i) => i.name === 'Kakao')!;
    expect(kakao.issues.join()).toMatch(/Unsicher gelesen/);
    expect(r.draft.ingredients.find((i) => i.name === 'Mehl')!.issues.join()).not.toMatch(/Unsicher/);
  });

  it('Portionen, Zeiten, Temperatur, „nach Gefühl“ und Serviervorschlag', () => {
    const r = scanToDraft([
      visionToPage({
        ...base,
        title: 'Muffins',
        servings: '12 Stück',
        info: ['Backzeit: 25 Min.', '180 °C Umluft'],
        ingredients: [ing('250', 'g', 'Mehl'), ing(null, 'nach Gefühl', 'Salz')],
        steps: [{ text: 'Alles verrühren.', unsure: false }, { text: 'Teig in die Form füllen und 25 Minuten backen.', unsure: false }],
        notes: ['Serviervorschlag: mit Puderzucker bestäuben.'],
      }),
    ]);
    expect(r.draft.servings).toBe(12);
    expect(r.extras.bakeTime).toMatch(/25 Min/);
    expect(r.extras.temperature).toMatch(/180 °C/);
    expect(list(r)).toEqual(['250 g Mehl', 'nach Gefühl Salz']);
    expect(r.draft.steps).toHaveLength(2);
    expect(r.extras.presentation).toMatch(/Puderzucker/);
  });

  it('kein lesbarer Rezepttext ⇒ gezielter Hinweis, kein Entwurf aus Bildresten', () => {
    const r = scanToDraft([visionToPage({ ...base, legible: false })]);
    expect(r.level).toBe('unreadable');
    expect(r.hint).toMatch(/Kein Rezepttext erkannt/);
    expect(r.draft.ingredients).toHaveLength(0);
  });
});
