import { readFileSync } from 'fs';
import { join } from 'path';
import { classifyRecipe, suggestKinds } from '../classify';
import { suggestMoments } from '../moments';
import { textToDraft } from '../recipeScan';
import { checkTextNutrition, parseNutritionText, prepareRecipeText, tableToLines } from '../textImport';
import type { Recipe } from '../types';

const fx = (f: string) => readFileSync(join(__dirname, '../__fixtures__/text', f), 'utf8');
const ing = (d: ReturnType<typeof textToDraft>['draft']) => d.ingredients.map((i) => `${i.amount ?? ''}${i.rangeMin ? '~' : ''} ${i.unit} ${i.name}${i.note ? ` (${i.note})` : ''}`.trim());
const asRecipe = (d: ReturnType<typeof textToDraft>['draft'], servings = 2): Recipe => ({ id: 'x', title: d.title, servings, ingredients: d.ingredients.map(({ issues: _i, raw: _r, ...x }) => x), steps: d.steps, category: '', mealTypes: [], tags: [], favorite: false, createdAt: 1, updatedAt: 1 });

describe('Textimport: vollständig strukturiertes ChatGPT-Rezept (Markdown, Emojis, Abschnitte)', () => {
  const { draft, extras } = textToDraft(fx('chatgpt-pancakes.md'));
  const info = extras.info!;
  it('Titel ohne Chat-Einleitung, Emoji und Kennzeichnung; Beschreibung getrennt', () => {
    expect(draft.title).toBe('Protein-Pancakes');
    expect(info.description).toMatch(/^Fluffige Pancakes/);
  });
  it('Portionen, Zeiten und Kategorie aus „**Portionen:** 2“ usw.', () => {
    expect(draft.servings).toBe(2);
    expect(extras.prepMinutes).toBe(5);
    expect(extras.totalMinutes).toBe(20);
    expect(draft.minutes).toBe(20);
    expect(info.kinds).toEqual(['breakfast']);
    // Pfanne, kein Ofen: „2–3 Minuten backen“ ist keine Backzeit
    expect(extras.bakeTime).toBeUndefined();
  });
  it('Zutaten mit getrennter Menge, Einheit und Name – „nach Gefühl“ ohne Zahl', () => {
    expect(ing(draft)).toEqual(['2 Stück Eier', '150 g Glutenfreie Haferflocken', '200 ml Mandelmilch', '1 TL Backpulver', '1 Prise Salz', 'nach Gefühl Kokosöl zum Braten']);
  });
  it('fünf Schritte ohne Markdown; Alternativen, Aufbewahrung, Anrichten, Tipps und Nährwerte sind keine Schritte', () => {
    expect(draft.steps).toHaveLength(5);
    expect(draft.steps[0]).toBe('Mixen: Haferflocken im Mixer fein mahlen.');
    expect(draft.steps.join(' ')).not.toMatch(/\*\*|Statt|Kühlschrank|Beeren|kcal|Appetit/);
    expect(info.alternatives).toEqual(['Statt Mandelmilch: Hafermilch (glutenfrei) oder Kuhmilch', 'Statt Eiern: 2 EL Leinsamen mit 6 EL Wasser (vegan)']);
    expect(info.storage).toMatch(/2 Tage haltbar.*einfrieren/);
    expect(extras.presentation).toMatch(/^Mit Beeren/);
    expect(info.tips[0]).toMatch(/Proteinpulver/);
  });
  it('Nährwerttabelle pro Portion gelesen – nur zum Abgleich', () => {
    expect(info.nutrition).toEqual({ kcal: 430, protein: 21, carbs: 52, fat: 14, fiber: 7, per: 'serving' });
  });
  it('Kennzeichnung „glutenfrei“ aus dem Titel; „vegan“ aus den Alternativen wird nicht übernommen', () => {
    expect(info.claims).toEqual(['glutenFree']);
    const cats = classifyRecipe(asRecipe(draft));
    // glutenfreie Haferflocken erkannt, Backpulver muss geprüft werden → offener Punkt statt ungeprüfter Kennzeichnung
    expect(cats.find((c) => c.id === 'glutenFree')?.state).toBe('unclear');
    expect(cats.find((c) => c.id === 'vegan')?.state).toBe('no');
  });
  it('Anlass aus dem Text: Brunch', () => {
    const sm = suggestMoments({ title: draft.title, tags: [...info.occasions, info.description ?? ''], kinds: ['breakfast'] });
    expect(sm?.occasions).toContain('brunch');
  });
});

describe('Textimport: Markdown-Tabellen', () => {
  const { draft, extras } = textToDraft(fx('table-curry.md'));
  it('Zutatentabelle (Menge | Einheit | Zutat | Hinweis) mit Spanne und „nach Geschmack“', () => {
    expect(draft.title).toBe('Linsen-Curry mit Spinat');
    expect(draft.servings).toBe(4);
    expect(draft.minutes).toBe(35);
    expect(ing(draft)).toEqual(['250 g Rote Linsen (gewaschen)', '1 Dose Kokosmilch (400 ml)', '2 Stück Zwiebeln', '2 Zehe Knoblauch', '1 EL Currypulver', '150 g Babyspinat', '3~ EL Limettensaft', 'nach Gefühl Salz und Pfeffer']);
    expect(draft.ingredients.find((i) => i.name === 'Limettensaft')?.rangeMin).toBeDefined();
  });
  it('Schritttabelle → vier nummerierte Schritte', () => {
    expect(draft.steps).toHaveLength(4);
    expect(draft.steps[3]).toBe('Mit Limettensaft, Salz und Pfeffer abschmecken.');
  });
  it('Kennzeichnungen aus „Ernährung:“ – vegan bestätigt durch die Zutaten', () => {
    expect(extras.info!.claims.sort()).toEqual(['glutenFree', 'lactoseFree', 'vegan']);
    const cats = classifyRecipe(asRecipe(draft, 4));
    expect(cats.find((c) => c.id === 'vegan')?.state).toBe('yes');
    expect(cats.find((c) => c.id === 'lactoseFree')?.state).toBe('yes');
  });
  it('Tabelle ohne Kopfzeile: Zellen der Reihe nach', () => {
    expect(tableToLines(['| 150 g | Haferflocken |', '| 2 | Eier |'])).toEqual(['150 g Haferflocken', '2 Eier']);
  });
});

describe('Textimport: unstrukturierter Fließtext', () => {
  const { draft, extras } = textToDraft(fx('prose-gnocchi.txt'));
  it('Sätze werden Schritte, genannte Mengen werden Zutaten – keine Geräte oder Mahlzeiten als Zutat', () => {
    expect(draft.title).toBe('Ofen-Gnocchi mit Tomaten');
    expect(draft.steps).toHaveLength(4);
    const names = draft.ingredients.map((i) => i.name);
    expect(names).toEqual(expect.arrayContaining(['Gnocchi', 'Kirschtomaten', 'Olivenöl', 'Mozzarella']));
    expect(names.join(' ')).not.toMatch(/Blech|Abendessen/);
    expect(draft.ingredients.find((i) => /Knoblauch/.test(i.name))).toMatchObject({ amount: 1 });
    // aus dem Fließtext übernommen → zur Prüfung markiert
    expect(draft.ingredients.every((i) => i.issues.some((t) => /Fließtext/.test(t)))).toBe(true);
    expect(extras.temperature).toBe('200 °C Ober-/Unterhitze');
    expect(extras.info!.description).toBeUndefined();
  });
});

describe('Textimport: ohne Portionsangabe, Kuchen und Salat', () => {
  it('Kuchen ohne Portionen: keine erfundene Portionszahl, Kuchenlogik über die Rezeptart; Haltbarkeit und Anlass getrennt', () => {
    const { draft, extras } = textToDraft(fx('no-servings-cake.txt'));
    expect(draft.servings).toBeUndefined();
    expect(suggestKinds(asRecipe(draft))).toContain('cake');
    // „etwas Puderzucker“ ohne verpflichtende Zahl
    expect(ing(draft)).toContain('nach Gefühl Puderzucker');
    expect(draft.steps.join(' ')).not.toMatch(/Haltbarkeit|Geburtstag/);
    expect(extras.info!.storage).toBe('3 Tage abgedeckt bei Raumtemperatur.');
    expect(extras.bakeTime).toBe('30–35 Min.');
    expect(suggestMoments({ title: draft.title, tags: extras.info!.occasions, kinds: ['cake'] })?.occasions).toContain('birthday');
  });
  it('Salat mit Alternativen und Meal Prep: Rezeptmenge statt Portionen, Kennzeichnung aus der Zutat', () => {
    const { draft, extras } = textToDraft(fx('salad-alts.txt'));
    expect(draft.title).toBe('Griechischer Nudelsalat');
    expect(draft.servings).toBeUndefined();
    expect(suggestKinds(asRecipe(draft))).toContain('salad');
    expect(draft.steps).toHaveLength(3);
    expect(extras.info!.alternatives[0]).toMatch(/^Statt Feta/);
    expect(extras.info!.mealPrep).toBe('Dressing getrennt aufbewahren, hält 3 Tage im Kühlschrank.');
    // „vegane Variante“ in den Alternativen ist keine Kennzeichnung des Rezepts
    expect(extras.info!.claims).toEqual([]);
    const cats = classifyRecipe(asRecipe(draft));
    expect(cats.find((c) => c.id === 'lactoseFree')?.state).toBe('yes');
    expect(cats.find((c) => c.id === 'glutenFree')?.state).toBe('yes');
    expect(suggestMoments({ title: draft.title, tags: extras.info!.occasions, kinds: ['salad'] })?.occasions).toEqual(expect.arrayContaining(['picnic', 'bbq']));
  });
});

describe('Textimport: Wiederholungen', () => {
  it('wiederholte Zutatenliste und Einkaufsliste erzeugen keine doppelten Zutaten', () => {
    const { draft } = textToDraft(fx('repeated.txt'));
    expect(ing(draft)).toEqual(['50 g Haferflocken', '150 ml Milch', '1 Stück Apfel', '1 TL Zimt']);
    expect(draft.steps).toHaveLength(3);
  });
});

describe('Nährwerte aus dem Text', () => {
  it('liest Fließtext und Tabellenzeilen', () => {
    expect(parseNutritionText('Pro Portion ca. 520 kcal, 32 g Eiweiß, 48 g KH, Fett: 18 g')).toEqual({ kcal: 520, protein: 32, carbs: 48, fat: 18, fiber: undefined });
    expect(parseNutritionText('Kalorien: 430\nProtein: 21 g')).toMatchObject({ kcal: 430, protein: 21 });
  });
  it('Abgleich: Abweichung markiert, Gesamtangaben werden auf Portionen umgerechnet, Unbekanntes bleibt unbekannt', () => {
    const c = checkTextNutrition({ kcal: 1720, protein: 84, per: 'recipe' }, { kcal: 410, protein: undefined }, 4);
    expect(c).toEqual([
      { key: 'kcal', label: 'Energie', text: 430, calc: 410, off: false },
      { key: 'protein', label: 'Protein', text: 21, calc: undefined, off: false },
    ]);
    expect(checkTextNutrition({ protein: 40, per: 'serving' }, { protein: 21 }, 2)[0].off).toBe(true);
    // Mindestwert (eine Zutat ohne Werte): nur abweichend, wenn schon die Berechnung deutlich darüber liegt
    expect(checkTextNutrition({ protein: 40, per: 'serving' }, { protein: 21 }, 2, ['protein'])[0]).toMatchObject({ min: true, off: false });
    expect(checkTextNutrition({ kcal: 300, per: 'serving' }, { kcal: 520 }, 2, ['kcal'])[0]).toMatchObject({ min: true, off: true });
  });
});

describe('Vorverarbeitung', () => {
  it('ChatGPT-Floskeln, Trennlinien, Zitate und Checkboxen werden entfernt; Text wird nicht erfunden', () => {
    const { core, info } = prepareRecipeText('Gerne! Hier ist dein Rezept:\n\n---\n> **Bananenbrot**\n\nZutaten:\n- [ ] 3 reife Bananen\n- [x] 200 g Mehl\n\nZubereitung:\n* Bananen zerdrücken.\n* Mehl unterrühren.\n\nSoll ich dir noch eine Variante ohne Zucker schreiben?');
    expect(core).toBe('Bananenbrot\nZutaten:\n3 reife Bananen\n200 g Mehl\nZubereitung:\n1. Bananen zerdrücken.\n2. Mehl unterrühren.');
    expect(info.title).toBe('Bananenbrot');
  });
  it('„Servieren mit …“ als Schritt bleibt Schritt (kein Abschnittswechsel)', () => {
    const { draft } = textToDraft('Tomatensuppe\n\nZutaten:\n500 g Tomaten\n1 Zwiebel\n\nZubereitung:\n1. Zwiebel anschwitzen.\n2. Tomaten zugeben und 20 Minuten köcheln.\n3. Servieren mit frischem Basilikum.');
    expect(draft.steps).toHaveLength(3);
  });
});
