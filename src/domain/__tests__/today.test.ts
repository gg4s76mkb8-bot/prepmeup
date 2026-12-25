import { greeting, inDays, nextMeal } from '../today';

describe('Startseite Heute', () => {
  it('begrüßt nach Tageszeit', () => {
    expect(greeting('Anna', 7)).toBe('Guten Morgen, Anna!');
    expect(greeting('Anna', 13)).toBe('Hallo Anna!');
    expect(greeting('Anna', 19)).toBe('Guten Abend, Anna!');
    expect(greeting(undefined, 13)).toBe('Hallo!');
  });
  const meals = [
    { slot: 'dinner' as const, eaten: false },
    { slot: 'breakfast' as const, eaten: false },
    { slot: 'lunch' as const, eaten: false },
  ];
  it('morgens Frühstück, mittags Mittagessen', () => {
    expect(nextMeal(meals, 8 * 60)?.slot).toBe('breakfast');
    expect(nextMeal(meals, 12 * 60)?.slot).toBe('lunch');
    expect(nextMeal(meals, 19 * 60)?.slot).toBe('dinner');
  });
  it('abgehakte Mahlzeiten werden übersprungen', () => {
    expect(nextMeal([{ ...meals[1], eaten: true }, meals[2]], 8 * 60)?.slot).toBe('lunch');
  });
  it('gilt nicht allein wegen der Uhrzeit als gegessen', () => {
    expect(nextMeal([meals[1]], 23 * 60)?.slot).toBe('breakfast');
    expect(nextMeal([{ ...meals[1], eaten: true }], 8 * 60)).toBeUndefined();
  });
  it('relative Tage', () => {
    expect([0, 1, 3].map(inDays)).toEqual(['Heute', 'Morgen', 'In 3 Tagen']);
  });
});
