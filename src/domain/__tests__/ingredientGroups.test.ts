import { flattenGroups, groupIngredients, groupNames, moveToGroup, newGroupName, renameGroup, shiftGroup } from '../ingredientGroups';

const I = (id: string, group?: string) => ({ id, name: id, unit: 'g' as const, group });
const list = [I('mehl', 'Teig'), I('zucker', 'Teig'), I('quark', 'Füllung'), I('salz'), I('ei', 'Füllung')];

it('gruppiert in Reihenfolge, ohne Gruppe zuerst', () => {
  expect(groupIngredients(list).map((g) => [g.name, g.items.map((i) => i.id)])).toEqual([['', ['salz']], ['Teig', ['mehl', 'zucker']], ['Füllung', ['quark', 'ei']]]);
  expect(groupNames(list)).toEqual(['Teig', 'Füllung']);
  expect(flattenGroups(list).map((i) => i.id)).toEqual(['salz', 'mehl', 'zucker', 'quark', 'ei']);
});
it('verschieben, umbenennen, Reihenfolge ändern, neue Gruppe', () => {
  const m = moveToGroup(list, 'salz', 'Teig');
  expect(groupIngredients(m).map((g) => [g.name, g.items.map((i) => i.id)])).toEqual([['Teig', ['mehl', 'zucker', 'salz']], ['Füllung', ['quark', 'ei']]]);
  expect(groupNames(renameGroup(m, 'Teig', 'Für den Knetteig'))).toEqual(['Für den Knetteig', 'Füllung']);
  expect(groupNames(shiftGroup(m, 'Füllung', -1))).toEqual(['Füllung', 'Teig']);
  expect(groupNames(moveToGroup(m, 'ei', 'Baiser'))).toEqual(['Teig', 'Füllung', 'Baiser']);
  expect(newGroupName(m)).toBe('Neue Gruppe');
  expect(newGroupName([I('a', 'Neue Gruppe')])).toBe('Neue Gruppe 2');
});
