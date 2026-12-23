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
    const h = new URL(url).hostname;
    // Teilen-Links aus der App sind Kurzlinks (getbring.onelink.me/…)
    return /(^|\.)getbring\.com$/i.test(h) || /^getbring\.onelink\.me$/i.test(h);
  } catch {
    return false;
  }
}

/** Kurzlink aus „Teilen“ in der Bring!-App (getbring.onelink.me/…): Ziel nur über die Weiterleitung erkennbar */
export const isBringShortLink = (url: string) => /^https?:\/\/getbring\.onelink\.me\//i.test(url.trim());

const b64 = (v: string) => {
  try {
    const t = v.replace(/-/g, '+').replace(/_/g, '/');
    return typeof atob === 'function' ? atob(t + '='.repeat((4 - (t.length % 4)) % 4)) : Buffer.from(t, 'base64').toString('utf8');
  } catch {
    return '';
  }
};

/**
 * Inhalt eines Bring!-Import-Links (deeplink.getbring.com/import?src=…, Base64):
 * eine Website (lesbar) oder eine Bring!-Vorlage (nur in der Bring!-App mit Anmeldung lesbar).
 */
export function bringDeepTarget(url: string): { site?: string; template?: boolean } | undefined {
  if (!isBringLink(url)) return undefined;
  const m = url.match(/[?&]src=([^&#]+)/i);
  if (!m) return /[?&]type=TEMPLATE/i.test(url) ? { template: true } : undefined;
  const t = b64(decodeURIComponent(m[1]));
  if (!/^https?:\/\//i.test(t)) return undefined;
  return isBringLink(t) ? { template: true } : { site: t };
}

/** Originalseite eines Bring!-Rezeptlinks (falls im Link enthalten) */
export function bringOriginalUrl(url: string): string | undefined {
  if (!isBringLink(url)) return undefined;
  const deep = bringDeepTarget(url);
  if (deep?.site) return deep.site;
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
