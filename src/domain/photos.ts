import { Recipe } from './types';

/**
 * Fotos eines Rezepts: Titelbild und weitere Fotos (z. B. Bildauswahl vom Web-Import), ohne Doppelte.
 * Ältere Rezepte führen in `photoCandidates` noch die Originaladresse des Titelbilds, obwohl das
 * Titelbild inzwischen im eigenen Medienspeicher liegt – das erste (beim Import vorausgewählte) Bild
 * gilt dann als Original des Titelbilds.
 */
export function recipePhotos(r: Pick<Recipe, 'photoUri' | 'photoCandidates'>): { main?: string; others: string[] } {
  const all = (r.photoCandidates ?? []).filter(Boolean);
  let others = all.filter((u) => u !== r.photoUri);
  if (r.photoUri && all.length && others.length === all.length) others = others.slice(1);
  return { main: r.photoUri, others: [...new Set(others)] };
}

/** Liste für `photoCandidates`: Titelbild zuerst; leer → undefined */
export function photoList(main: string | undefined, others: string[]): string[] | undefined {
  const all = [...new Set([...(main ? [main] : []), ...others])];
  return all.length ? all : undefined;
}

/** Wurde das Titelbild in den Medienspeicher übernommen, steht die neue Referenz auch in der Liste. */
export const swapPhoto = (list: string[] | undefined, from: string | undefined, to: string | undefined) =>
  list && from && to && from !== to ? list.map((u) => (u === from ? to : u)) : list;
