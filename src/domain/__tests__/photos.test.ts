import { photoList, recipePhotos, swapPhoto } from '../photos';

describe('Rezeptfotos', () => {
  it('Titelbild und weitere Fotos ohne Doppelte', () => {
    expect(recipePhotos({ photoUri: 'b', photoCandidates: ['a', 'b', 'c'] })).toEqual({ main: 'b', others: ['a', 'c'] });
    expect(recipePhotos({ photoUri: undefined, photoCandidates: ['a', 'c'] })).toEqual({ main: undefined, others: ['a', 'c'] });
    expect(recipePhotos({ photoUri: 'x' })).toEqual({ main: 'x', others: [] });
  });
  it('ältere Rezepte: Original des Titelbilds nicht doppelt zeigen', () => {
    expect(recipePhotos({ photoUri: 'media:1', photoCandidates: ['https://a', 'https://b'] })).toEqual({ main: 'media:1', others: ['https://b'] });
  });
  it('Liste speichern und Referenz tauschen', () => {
    expect(photoList(undefined, [])).toBeUndefined();
    expect(photoList('m', ['a', 'm'])).toEqual(['m', 'a']);
    expect(swapPhoto(['https://a', 'b'], 'https://a', 'media:1')).toEqual(['media:1', 'b']);
    expect(swapPhoto(undefined, 'a', 'b')).toBeUndefined();
  });
});

describe('Hauptbild', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { mainPhoto, normalizePhotos, allPhotos } = require('../photos');
  it('ohne gewähltes Titelbild: erstes vorhandenes Foto', () => {
    expect(mainPhoto({ photoUri: undefined, photoCandidates: ['https://a'] })).toBe('https://a');
    expect(mainPhoto({ photoUri: undefined, photoCandidates: ['b', 'c'] })).toBe('b');
    expect(mainPhoto({})).toBeUndefined();
  });
  it('gewähltes Titelbild hat Vorrang', () => {
    expect(mainPhoto({ photoUri: 'c', photoCandidates: ['b', 'c'] })).toBe('c');
    expect(allPhotos({ photoUri: 'c', photoCandidates: ['b', 'c'] })).toEqual(['c', 'b']);
  });
  it('bestehende Rezepte werden korrigiert, ohne Fotos zu verlieren', () => {
    expect(normalizePhotos({ photoUri: undefined, photoCandidates: ['https://a'] })).toEqual({ photoUri: 'https://a', photoCandidates: undefined });
    expect(normalizePhotos({ photoUri: undefined, photoCandidates: ['a', 'b'] })).toEqual({ photoUri: 'a', photoCandidates: ['a', 'b'] });
    const ok = { photoUri: 'a', photoCandidates: ['a', 'b'] };
    expect(normalizePhotos(ok)).toBe(ok);
    const none = { title: 'x' };
    expect(normalizePhotos(none)).toBe(none);
  });
});
