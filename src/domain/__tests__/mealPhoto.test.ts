import { dayInsights } from '../dayInsights';
import { mealEntry, withAmount } from '../diary';
import { FOOD_BY_ID } from '../foods';
import { applyNote, AiMeal, fmtMeal, itemsFromAi, manualItem, mealHints, mealNutrition, noteEffect, renameItem, slotForTime } from '../mealPhoto';
import { extra100, extraFoodIds } from '../micros';
import { defaultRules } from '../rules';

const item = (name: string, grams: number, extra: Partial<AiMeal['items'][number]> = {}): AiMeal['items'][number] => ({
  name, grams, grams_min: null, grams_max: null, preparation: null, cooked: true, role: 'beilage', visible: true, confidence: 'hoch', per100: {}, ...extra,
});
const salmonPlate: AiMeal = {
  recognized: true, reason: null, dish: 'Lachs mit Kartoffeln und Brokkoli', questions: ['Wurde der Lachs mit Öl gebraten?'],
  items: [
    item('Lachsfilet', 150, { preparation: 'gebraten', role: 'hauptbestandteil', grams_min: 130, grams_max: 170 }),
    item('Kartoffeln', 200, { preparation: 'gekocht' }),
    item('Brokkoli', 180, { preparation: 'gedünstet', role: 'gemuese' }),
    item('Bratöl', 5, { visible: false, confidence: 'niedrig', role: 'fett', cooked: false }),
  ],
};

describe('Fotoanalyse: Bestandteile', () => {
  it('ordnet Tabellenlebensmittel zu, gegarte Kartoffeln eigens, unsichtbares Öl nur als Vorschlag', () => {
    const items = itemsFromAi(salmonPlate);
    expect(items.map((i) => i.foodId)).toEqual(['lachs', 'kartoffelpueree', 'brokkoli', 'olivenoel']);
    expect(items[0].range).toEqual([130, 170]);
    expect(items[3].pending).toBe(true);
    expect(items.slice(0, 3).every((i) => !i.pending)).toBe(true);
  });

  it('rechnet mit der Tabelle: gebratener Fisch auf Rohgewicht, Gemüse nach Tellergewicht, Kartoffeln kein Gemüse', () => {
    const n = mealNutrition(itemsFromAi(salmonPlate));
    const lachs = FOOD_BY_ID.lachs;
    const k = FOOD_BY_ID.kartoffelpueree;
    const b = FOOD_BY_ID.brokkoli;
    const protein = (lachs.protein * 200) / 100 + (k.protein * 200) / 100 + (b.protein * 180) / 100;
    expect(n.values.protein).toBeCloseTo(protein, 0);
    expect(n.values.veg).toBe(180);
    expect(n.values.fruit).toBe(0);
    // unbestätigtes Öl zählt nicht
    expect(n.values.fat).toBeCloseTo((lachs.fat * 200 + k.fat * 200 + b.fat * 180) / 100, 0);
    expect(fmtMeal('protein', n)).toMatch(/^ca\. \d+(,\d)? g$/);
    expect(n.values.vitD).toBeGreaterThan(10);
  });

  it('unbekannte Werte bleiben unbekannt – nie 0', () => {
    const ai: AiMeal = { ...salmonPlate, items: [item('Fantasiegericht Xyz', 300, { per100: { kcal: 150, protein: 6, carbs: null, fat: null, fiber: null } })] };
    const items = itemsFromAi(ai);
    expect(items[0].foodId).toBeUndefined();
    const n = mealNutrition(items);
    expect(n.values.kcal).toBe(450);
    expect(n.values.protein).toBe(18);
    expect(n.values.carbs).toBeUndefined();
    expect(n.values.iron).toBeUndefined();
    expect(n.unknown).toContain('fat');
    expect(n.aiBased).toEqual(['Fantasiegericht Xyz']);
    expect(fmtMeal('fat', n)).toBe('nicht bestimmbar');
    // ohne Richtwerte: keine Energie erfunden
    const none = mealNutrition(itemsFromAi({ ...ai, items: [item('Fantasiegericht Xyz', 300)] }));
    expect(none.values.kcal).toBeUndefined();
    expect(none.missing).toEqual(['Fantasiegericht Xyz']);
  });

  it('Teilsumme bei Lücken wird als „mind.“ gekennzeichnet', () => {
    const items = [manualItem('Brokkoli', 100), { ...manualItem('Fantasie Abc', 100), aiPer100: undefined }];
    const n = mealNutrition(items);
    expect(n.unknown).toContain('kcal');
    expect(fmtMeal('kcal', n)).toMatch(/^mind\. ca\./);
  });

  it('gegessener Anteil skaliert alles', () => {
    const items = itemsFromAi(salmonPlate);
    const full = mealNutrition(items);
    const half = mealNutrition(items, 0.5);
    expect(half.values.veg).toBe(90);
    expect(half.values.protein!).toBeCloseTo(full.values.protein! / 2, 0);
  });

  it('austauschen: neue Zuordnung, Menge bleibt', () => {
    const it = renameItem(itemsFromAi(salmonPlate)[0], 'Kabeljau');
    expect(it.foodId).toBe('kabeljau');
    expect(it.grams).toBe(150);
  });
});

describe('Fotoanalyse: „Möchtest du etwas ergänzen?“', () => {
  it('„mit einem Esslöffel Olivenöl gebraten“ ersetzt den Öl-Vorschlag durch bestätigte Menge', () => {
    const fx = noteEffect('Der Lachs wurde mit einem Esslöffel Olivenöl gebraten.');
    expect(fx.add).toHaveLength(1);
    expect(fx.add[0].foodId).toBe('olivenoel');
    expect(fx.add[0].grams).toBeGreaterThanOrEqual(8);
    expect(fx.add[0].grams).toBeLessThanOrEqual(15);
    const items = applyNote(itemsFromAi(salmonPlate), fx);
    expect(items.filter((i) => i.foodId === 'olivenoel')).toHaveLength(1);
    expect(items.find((i) => i.foodId === 'olivenoel')!.pending).toBeFalsy();
    const before = mealNutrition(itemsFromAi(salmonPlate));
    expect(mealNutrition(items).values.kcal!).toBeGreaterThan(before.values.kcal! + 60);
  });

  it('„ohne …“ entfernt, „nur die Hälfte gegessen“ setzt den Anteil', () => {
    const fx = noteEffect('Ohne Brokkoli, ich habe nur die Hälfte gegessen.');
    expect(fx.share).toBe(0.5);
    const items = applyNote(itemsFromAi(salmonPlate), fx);
    expect(items.some((i) => i.foodId === 'brokkoli')).toBe(false);
    expect(noteEffect('2 EL Joghurt-Dip dazu').add[0]?.foodId).toBe('joghurt');
  });
});

describe('Fotoanalyse: Tagebuch, Hinweise, Mahlzeit', () => {
  it('Eintrag mit Gemüse/Obst/Mikros; Anteil später ändern skaliert alles', () => {
    const items = itemsFromAi(salmonPlate);
    const full = mealNutrition(items).values;
    const e = mealEntry({ id: 'd1', date: '2026-12-31', slot: 'dinner', label: 'Lachs', share: 1, full, meal: { items } }, 1);
    expect(e.kind).toBe('meal');
    expect(e.nutr.protein).toBe(full.protein);
    expect(e.extra?.veg).toBe(180);
    const half = withAmount(e, 0.5, 2);
    expect(half.extra?.veg).toBe(90);
    expect(half.nutr.kcal).toBeCloseTo(full.kcal! / 2, 0);
  });

  it('Prüfhinweise aus dem Profil, nie als sichere Aussage', () => {
    const rules = { ...defaultRules(), strictGluten: true, lactose: true };
    const hints = mealHints([manualItem('Nudeln', 200, { cooked: true }), manualItem('Sahne', 50)], rules);
    expect(hints.length).toBeGreaterThan(0);
  });

  it('Mahlzeit nach Uhrzeit', () => {
    const at = (h: number, m = 0) => new Date(2026, 11, 31, h, m);
    expect(slotForTime(at(8))).toBe('breakfast');
    expect(slotForTime(at(12, 30))).toBe('lunch');
    expect(slotForTime(at(16))).toBe('snack');
    expect(slotForTime(at(19))).toBe('dinner');
  });

  it('gesättigte Fettsäuren nie mehr als Fett; angereicherte Pflanzendrinks ohne B12/Vit D', () => {
    for (const id of extraFoodIds()) {
      expect(FOOD_BY_ID[id]).toBeDefined();
      expect(extra100(id)!.satFat!).toBeLessThanOrEqual(FOOD_BY_ID[id].fat + 0.05);
    }
    expect(extra100('hafermilch')!.b12).toBeUndefined();
    expect(extra100('lachs')!.vitD).toBeGreaterThan(0);
  });
});

describe('Tagesempfehlungen', () => {
  const goals = { protein: 120, kcal: 2400, veg: 400, fruit: 250 };
  it('trennt gegessen und geplant; Ziele aus dem Profil', () => {
    const plan = [{ title: 'Linsencurry', slot: 'dinner', protein: 40, kcal: 700, veg: 200, fruit: 0 }];
    const a = dayInsights({ protein: 85, kcal: 1500, veg: 150, fruit: 100 }, plan, goals, 17, 3);
    expect(a.find((i) => i.key === 'protein')!.text).toMatch(/geplanten Abendessen erreichst du voraussichtlich/);
    const b = dayInsights({ protein: 50, kcal: 1500, veg: 150, fruit: 100 }, plan, goals, 17, 3);
    expect(b.find((i) => i.key === 'protein')).toMatchObject({ tone: 'gap', gap: 30 });
    expect(b.find((i) => i.key === 'protein')!.text).toMatch(/Dir fehlen heute noch ca\. 30 g Protein/);
    // anderes Ziel ⇒ andere Lücke, nichts fest verdrahtet
    const c = dayInsights({ protein: 50, kcal: 1500, veg: 150, fruit: 100 }, [], { ...goals, protein: 90 }, 17, 3);
    expect(c.find((i) => i.key === 'protein')!.gap).toBe(40);
  });
  it('Muskelaufbau: genug Energie; ermutigender Ton', () => {
    const x = dayInsights({ protein: 140, kcal: 1400, veg: 500, fruit: 300 }, [], { ...goals, muscle: true, kcal: 2800 }, 18, 4);
    expect(x.find((i) => i.key === 'protein')!.tone).toBe('done');
    expect(x.find((i) => i.key === 'kcal')!.text).toMatch(/Muskelaufbau/);
    for (const i of x) expect(i.text).not.toMatch(/zu wenig|schlecht|versagt/i);
  });
});
