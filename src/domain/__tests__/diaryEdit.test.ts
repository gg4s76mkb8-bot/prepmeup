import { convertAmount, daySum, deletedEntry, entriesOn, fmtEntryAmount, isLive, Product, productEntry, pruneDiary, restoredEntry, TOMBSTONE_MS, unitChoices, withAmount } from '../diary';
import { newerByTimestamp } from '../../sync/engine';
import { useStore } from '../../store/store';

const skyr: Product = { id: '4012345678901', barcode: '4012345678901', name: 'Skyr', source: 'openfoodfacts', unit: 'g', per100: { kcal: 60, protein: 10, carbs: 4, fat: 0.5, fiber: 0 }, servingSize: 150, updatedAt: 1 };
const DAY = '2026-12-27';

describe('Tagebuch: bearbeiten', () => {
  it('Menge, Einheit und Portionsgröße ändern – Nährwerte aus der Momentaufnahme neu berechnet', () => {
    const e = productEntry(skyr, 150, 'breakfast', DAY, 'a', 1);
    expect(e.nutr.protein).toBe(15);
    expect(unitChoices(e, 'g')).toEqual(['g', 'portion']);
    // 150 g → 1 Portion à 150 g: gleiche Menge, gleiche Werte
    expect(convertAmount(150, 'g', 'portion', 150)).toBe(1);
    const p = withAmount(e, 1, 2, 'portion', 150);
    expect(p.nutr.protein).toBe(15);
    expect(fmtEntryAmount(p, 'g')).toBe('1 Portion à 150 g');
    // 2 Portionen à 200 g = 400 g → 40 g Protein, 240 kcal
    const q = withAmount(p, 2, 3, 'portion', 200);
    expect(q.nutr).toMatchObject({ protein: 40, kcal: 240 });
    // zurück zu Gramm
    expect(convertAmount(2, 'portion', 'g', 200)).toBe(400);
    const g = withAmount(q, 400, 4, 'g');
    expect(g.size).toBeUndefined();
    expect(g.nutr.protein).toBe(40);
  });
});

describe('Tagebuch: löschen und rückgängig', () => {
  const a = productEntry(skyr, 150, 'breakfast', DAY, 'a', 10);
  const b = productEntry(skyr, 300, 'snack', DAY, 'b', 11);
  it('gelöschte Einträge zählen nicht mehr; Rückgängig stellt Eintrag und alle Werte wieder her', () => {
    const del = deletedEntry(a, 20);
    const diary = { a: del, b };
    expect(entriesOn(diary, DAY).map((e) => e.id)).toEqual(['b']);
    expect(daySum(entriesOn(diary, DAY)).total.protein).toBe(30);
    const back = restoredEntry(del, 30);
    expect(isLive(back)).toBe(true);
    expect({ ...back, updatedAt: 0 }).toEqual({ ...a, updatedAt: 0 });
    expect(daySum(entriesOn({ a: back, b }, DAY)).total).toEqual(daySum([a, b]).total);
  });
  it('Löschvermerk ist neuer als der Serverstand – ein später ankommender alter Stand bringt den Eintrag nicht zurück', () => {
    const del = deletedEntry(a, 20);
    expect(newerByTimestamp(del, a)).toBe(true);
    expect(newerByTimestamp(restoredEntry(del, 21), del)).toBe(true);
  });
  it('abgelaufene Löschvermerke werden entfernt, frische bleiben', () => {
    const now = 100 * 864e5;
    const old = deletedEntry(a, now - TOMBSTONE_MS - 1);
    const fresh = deletedEntry(b, now - 1000);
    expect(Object.keys(pruneDiary({ a: old, b: fresh }, now))).toEqual(['b']);
  });
  it('Store: löschen lässt Wochenplan und Produktkatalog unberührt; Planmahlzeit kann erneut eingetragen werden', () => {
    const st = useStore.getState();
    st.saveProduct(skyr);
    const planId = 'plan_2026-12-21_e1';
    st.addDiary({ ...a, id: planId, plan: { week: '2026-12-21', entryId: 'e1' } });
    const weeks = useStore.getState().weeks;
    const before = useStore.getState().removeDiary(planId);
    expect(before?.id).toBe(planId);
    expect(isLive(useStore.getState().diary[planId])).toBe(false);
    expect(useStore.getState().weeks).toBe(weeks);
    expect(useStore.getState().products[skyr.id]).toBeDefined();
    expect(useStore.getState().removeDiary(planId)).toBeUndefined();
    // „Als gegessen eintragen“ ist wieder möglich
    expect(useStore.getState().addDiary({ ...a, id: planId, updatedAt: 1 }, { onlyNew: true })).toBe(true);
    const re = useStore.getState().diary[planId];
    expect(isLive(re) && re.updatedAt > before!.updatedAt).toBe(true);
    useStore.getState().removeDiary(planId);
    useStore.getState().restoreDiary(before!);
    expect(useStore.getState().diary[planId].nutr).toEqual(before!.nutr);
  });
});
