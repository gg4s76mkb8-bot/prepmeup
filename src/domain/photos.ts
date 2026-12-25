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

/** Alle Fotos eines Rezepts in Anzeige-Reihenfolge: Titelbild zuerst, dann die übrigen (ohne Doppelte). */
export function allPhotos(r: Pick<Recipe, 'photoUri' | 'photoCandidates'>): string[] {
  const p = recipePhotos(r);
  return [...new Set([...(p.main ? [p.main] : []), ...p.others])];
}

/**
 * Hauptbild: das gewählte Titelbild, sonst das erste vorhandene Foto.
 * (Fehlte die Titelbild-Referenz, obwohl Fotos vorhanden sind, erschien früher nur der Platzhalter.)
 */
/** Alle gespeicherten Bilder eines Rezepts inkl. „Anrichten & Präsentieren“ (für Upload und Synchronisierung). */
export const mediaOf = (r: Pick<Recipe, 'photoUri' | 'photoCandidates' | 'presentation'>): string[] => [...new Set([...allPhotos(r), ...(r.presentation?.photos ?? [])])];

export const mainPhoto = (r: Pick<Recipe, 'photoUri' | 'photoCandidates'>): string | undefined => allPhotos(r)[0];

/**
 * Fotos eines Rezepts vereinheitlichen: Titelbild immer gesetzt, sobald ein Foto vorhanden ist;
 * Bildliste nur bei mehreren Fotos (Titelbild zuerst). Keine Fotos gehen verloren.
 */
export function normalizePhotos<R extends Pick<Recipe, 'photoUri' | 'photoCandidates'>>(r: R): R {
  // nur fehlende Titelbild-Referenz ergänzen – die gespeicherte Bildliste bleibt vollständig erhalten
  if (r.photoUri) return r;
  const list = [...new Set((r.photoCandidates ?? []).filter(Boolean))];
  if (!list.length) return r.photoCandidates ? { ...r, photoCandidates: undefined } : r;
  return { ...r, photoUri: list[0], photoCandidates: list.length > 1 ? list : undefined };
}
