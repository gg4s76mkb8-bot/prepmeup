/** Foto-Referenzen (ohne Abhängigkeiten – auch für Synchronisierung und Tests) */
export const MEDIA_PREFIX = 'media:';
export const isMediaRef = (u?: string): boolean => !!u && u.startsWith(MEDIA_PREFIX);
export const mediaId = (ref: string) => ref.slice(MEDIA_PREFIX.length);
/** Temporäre Adressen taugen nie als dauerhafte Referenz */
export const isTemporaryUri = (u?: string) => !!u && /^(blob:|file:|content:|ph:|assets-library:)/.test(u);
/** Dauerhafte Referenzen: eigener Medienspeicher oder öffentliche https-Adresse */
export const isDurableUri = (u?: string) => isMediaRef(u) || (!!u && /^https:/.test(u));
