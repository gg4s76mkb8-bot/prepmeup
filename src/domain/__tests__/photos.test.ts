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
