import { draftFromText } from '../webImport';

describe('Text aus App-Screenshots (z. B. Bring!-Vorlage)', () => {
  it('Name links, Menge rechts; Knopftexte fallen weg', () => {
    const d = draftFromText('Brokkolisalat\nZutaten für 4 Portionen\nBrokkoli 250 g\nPaprika rot 1 Stück\nSenf 1,5 TL\nAlle Zutaten zur Liste hinzufügen');
    expect(d.title).toBe('Brokkolisalat');
    expect(d.servings).toBe(4);
    expect(d.ingredients.map((i) => [i.amount, i.unit, i.name])).toEqual([
      [250, 'g', 'Brokkoli'],
      [1, 'Stück', 'Paprika rot'],
      [1.5, 'TL', 'Senf'],
    ]);
  });

  it('Menge unter dem Namen wird zusammengeführt, Portionszeile ist keine Zutat', () => {
    const d = draftFromText('Brokkolisalat\n−\n4 Portionen\n+\nBrokkoli\n250 g\nPaprika\n1 Stück, rot\nÄpfel\n1\nPinienkerne\n30 g\nHonig\n1 TL\nZur Liste hinzufügen');
    expect(d.servings).toBe(4);
    expect(d.ingredients.map((i) => [i.amount, i.unit, i.name])).toEqual([
      [250, 'g', 'Brokkoli'],
      [1, 'Stück', 'Paprika, rot'],
      [1, 'Stück', 'Äpfel'],
      [30, 'g', 'Pinienkerne'],
      [1, 'TL', 'Honig'],
    ]);
  });

  it('Zutaten ohne Menge bleiben erhalten und werden markiert', () => {
    const d = draftFromText('Salat\nZutaten\nSalz\nPfeffer\nOlivenöl\n2 EL');
    expect(d.ingredients.map((i) => [i.amount, i.name])).toEqual([
      [undefined, 'Salz'],
      [undefined, 'Pfeffer'],
      [2, 'Olivenöl'],
    ]);
  });
});
