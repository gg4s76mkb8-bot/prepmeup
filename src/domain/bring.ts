/**
 * Bring!: Was offiziell möglich ist.
 *
 * Bring! bietet keine öffentliche Schnittstelle, um eigene oder gespeicherte Rezepte eines Kontos
 * auszulesen. Prepmeup nutzt deshalb nur, was Nutzerinnen und Nutzer selbst teilen:
 *  – Teilen-Links: Rezepte, die Bring! von Websites übernommen hat, tragen die Originalseite im Link
 *    (Parameter „url“ des Bring!-Import-Links). Prepmeup lädt dann die Originalseite.
 *  – Text oder Screenshot: Zutaten und Schritte aus Bring! kopieren bzw. als Bildschirmfoto wählen.
 * Keine Zugangsdaten, keine inoffiziellen Schnittstellen, kein Auslesen des Kontos.
 * Der Export Prepmeup → Bring! (Einkaufsliste als Text) bleibt davon unberührt.
 */
import { normalizeName } from './foods';
import { Recipe } from './types';

export function isBringLink(url: string | undefined): boolean {
  if (!url) return false;
  if (/^bring:/i.test(url)) return true;
  try {
    return /(^|\.)getbring\.com$/i.test(new URL(url).hostname);
  } catch {
    return false;
  }
}

/** Originalseite eines Bring!-Rezeptlinks (falls im Link enthalten) */
export function bringOriginalUrl(url: string): string | undefined {
  if (!isBringLink(url)) return undefined;
  const m = url.match(/[?&](?:url|recipeUrl|source_url)=([^&#]+)/i);
  if (!m) return undefined;
  let u = m[1];
  try {
    u = decodeURIComponent(u);
    if (/^https?%3A/i.test(u)) u = decodeURIComponent(u);
  } catch {
    return undefined;
  }
  return /^https?:\/\//i.test(u) && !isBringLink(u) ? u : undefined;
}

/** Link zum Vergleich: ohne Protokoll, www, Abfrage, Anker und Schrägstrich am Ende */
export function canonicalUrl(url: string | undefined): string | undefined {
  if (!url) return undefined;
  try {
    const u = new URL(url);
    return (u.hostname.replace(/^www\./, '') + u.pathname.replace(/\/+$/, '')).toLowerCase();
  } catch {
    return undefined;
  }
}

/** Schon vorhanden? Gleiche Originalseite oder gleicher Titel. */
export function findDuplicate(recipes: Recipe[], title: string, sourceUrl?: string): Recipe | undefined {
  const cu = canonicalUrl(sourceUrl);
  const nt = normalizeName(title);
  return (
    (cu ? recipes.find((r) => canonicalUrl(r.sourceUrl) === cu) : undefined) ??
    (nt.length > 2 ? recipes.find((r) => normalizeName(r.title) === nt) : undefined)
  );
}
