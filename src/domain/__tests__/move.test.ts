import { moveItem } from '../move';

describe('moveItem', () => {
  const l = ['a', 'b', 'c', 'd'];
  it('verschiebt nach unten und oben, Inhalte bleiben', () => {
    expect(moveItem(l, 0, 2)).toEqual(['b', 'c', 'a', 'd']);
    expect(moveItem(l, 3, 0)).toEqual(['d', 'a', 'b', 'c']);
    expect(moveItem(l, 1, 1)).toEqual(l);
    expect([...moveItem(l, 2, 1)].sort()).toEqual([...l].sort());
  });
  it('ignoriert ungültige Positionen und verändert die Eingabe nicht', () => {
    expect(moveItem(l, -1, 2)).toEqual(l);
    expect(moveItem(l, 1, 9)).toEqual(l);
    moveItem(l, 0, 3);
    expect(l).toEqual(['a', 'b', 'c', 'd']);
  });
});
