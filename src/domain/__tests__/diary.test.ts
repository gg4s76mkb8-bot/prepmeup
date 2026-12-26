import { normalizeCake } from '../cake';
import {
  cleanBarcode,
  daySum,
  fmtAmount,
  manualFields,
  mergeProduct,
  parseOffProduct,
  parseOffSearch,
  parseQuantity,
  planDiaryId,
  Product,
  productEntry,
  productNutr,
  recipeEntry,
  validBarcode,
  withAmount,
} from '../diary';
import type { Recipe } from '../types';

const skyr: Product = { id: '4012345678901', barcode: '4012345678901', name: 'Joghurt', source: 'openfoodfacts', unit: 'g', per100: { kcal: 60, protein: 10, carbs: 4, fat: 0.5 }, packageSize: 500, servingSize: 150, updatedAt: 1 };

const cake = (): Recipe =>
  normalizeCake({
    id: 'r_cake',
    title: 'Apfelkuchen',
    servings: 8,
    ingredients: [{ id: 'i1', name: 'Rührteig', amount: 1000, unit: 'g', foodId: 'weizenmehl', kcalPer100: 240, proteinPer100: 6 }],
    steps: [],
    category: 'Kuchen',
    mealTypes: ['snack'],
    kinds: ['cake'],
    tags: [],
    favorite: false,
    createdAt: 1,
    updatedAt: 1,
  });

describe('Ernährungstagebuch: Umrechnung', () => {
  it('Joghurt mit 10 g Protein/100 g liefert bei 150 g genau 15 g Protein', () => {
    expect(productNutr(skyr, 150)).toEqual({ kcal: 90, protein: 15, carbs: 6, fat: 0.8 });
    const e = productEntry(skyr, 150, 'breakfast', '2026-12-26', 'd1', 5);
    expect(e.nutr.protein).toBe(15);
    expect(e.basis).toEqual(skyr.per100);
  });

  it('andere Menge beim nächsten Mal: 250 g → 25 g Protein; Bearbeiten rechnet aus der Momentaufnahme', () => {
    expect(productNutr(skyr, 250).protein).toBe(25);
    const e = productEntry(skyr, 150, 'breakfast', '2026-12-26', 'd1', 5);
    expect(withAmount(e, 200, 9)).toMatchObject({ amount: 200, nutr: { protein: 20 }, updatedAt: 9 });
  });

  it('Kuchen: 1 Stück = 1/12 des Kuchens, auch halbe Stücke', () => {
    const r = cake();
    const one = recipeEntry(r, 1, 'snack', '2026-12-26', 'k1');
    expect(one.unit).toBe('piece');
    expect(one.nutr.kcal).toBe(200);
    expect(one.nutr.protein).toBe(5);
    const half = recipeEntry(r, 0.5, 'snack', '2026-12-26', 'k2');
    expect(half.nutr.kcal).toBe(100);
    expect(fmtAmount(0.5, 'piece')).toBe('½ Stück');
    expect(fmtAmount(1.5, 'portion')).toBe('1½ Portionen');
  });

  it('Rezept ohne Zutaten: unbekannte Werte statt 0, Tagessumme unvollständig', () => {
    const r = { ...cake(), kinds: [], ingredients: [], manualPerServing: { protein: 20 } } as Recipe;
    const e = recipeEntry(r, 1, 'lunch', '2026-12-26', 'x');
    expect(e.nutr).toEqual({ protein: 20 });
    const sum = daySum([e, productEntry(skyr, 100, 'breakfast', '2026-12-26', 'y')]);
    expect(sum.total.protein).toBe(30);
    expect(sum.total.kcal).toBe(60);
    expect(sum.incomplete).toEqual(expect.arrayContaining(['kcal', 'carbs', 'fat']));
  });

  it('feste ID für geplante Mahlzeiten verhindert Doppeleinträge', () => {
    expect(planDiaryId('2026-12-21', 'e1')).toBe(planDiaryId('2026-12-21', 'e1'));
  });
});

describe('Produktkatalog', () => {
  it('Barcode bleibt Text inkl. führender Null', () => {
    expect(cleanBarcode(' 0401 2345 6789 01 ')).toBe('04012345678901');
    expect(validBarcode('4012345678901')).toBe(true);
    expect(validBarcode('12345')).toBe(false);
  });

  it('bestätigte manuelle Korrekturen haben Vorrang vor neuen Datenbankwerten', () => {
    const corrected: Product = { ...skyr, source: 'manual', per100: { ...skyr.per100, protein: 11 }, manual: ['protein'], updatedAt: 2 };
    const saved = mergeProduct(skyr, corrected);
    expect(saved.per100.protein).toBe(11);
    const refreshed = mergeProduct(saved, { ...skyr, per100: { ...skyr.per100, protein: 9, fiber: 0 }, updatedAt: 3 });
    expect(refreshed.per100.protein).toBe(11);
    expect(refreshed.per100.fiber).toBe(0);
    expect(refreshed.source).toBe('manual');
  });

  it('erkennt geänderte Felder gegenüber dem Treffer', () => {
    expect(manualFields(skyr, { ...skyr, per100: { ...skyr.per100, fat: 1 } })).toEqual(['fat']);
    expect(manualFields(undefined, { ...skyr, per100: { protein: 3 } })).toEqual(['name', 'protein']);
  });

  it('Open Food Facts: Name, Marke, Nährwerte pro 100 g, Packung und Portion', () => {
    const p = parseOffProduct(
      {
        status: 1,
        product: {
          product_name: 'Skyr',
          product_name_de: 'Skyr Natur',
          brands: 'Milchhof, Eigenmarke',
          quantity: '450 g',
          serving_size: '150 g',
          nutriments: { 'energy-kj_100g': 264, proteins_100g: 11, carbohydrates_100g: '4,1', fat_100g: 0.2 },
        },
      },
      '4012345678901',
      7,
    )!;
    expect(p).toMatchObject({ id: '4012345678901', name: 'Skyr Natur', brand: 'Milchhof', unit: 'g', packageSize: 450, servingSize: 150, source: 'openfoodfacts' });
    expect(p.per100).toEqual({ kcal: 63, protein: 11, carbs: 4.1, fat: 0.2 });
    expect(p.per100.fiber).toBeUndefined();
  });

  it('Getränke pro 100 ml; unbekannter Barcode ergibt keinen Treffer', () => {
    const d = parseOffProduct({ status: 1, product: { product_name: 'Hafer Drink', quantity: '1 l', nutrition_data_per: '100ml', nutriments: { 'energy-kcal_100g': 46, proteins_100g: 0.3 } } }, '1111111111116')!;
    expect(d.unit).toBe('ml');
    expect(d.packageSize).toBe(1000);
    expect(d.drink).toBe(true);
    expect(parseOffProduct({ status: 0 }, '1')).toBeUndefined();
    expect(parseQuantity('0,33 l')).toEqual({ value: 330, unit: 'ml' });
  });

  it('Suchtreffer werden zu Produkten', () => {
    const list = parseOffSearch({ products: [{ code: '4000000000001', product_name: 'Haferflocken', nutriments: { proteins_100g: 13 } }, { code: '', product_name: 'ohne Code' }] });
    expect(list.map((p) => p.name)).toEqual(['Haferflocken']);
  });
});
