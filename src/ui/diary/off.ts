/**
 * Abfragen an Open Food Facts (offene Lebensmitteldatenbank, ohne Konto).
 * Es werden nur der Barcode bzw. der Suchbegriff übertragen – keine persönlichen Daten.
 */
import { Platform } from 'react-native';
import { offProductUrl, offSearchUrl, parseOffProduct, parseOffSearch, Product } from '../../domain/diary';

export type Lookup = { kind: 'found'; product: Product } | { kind: 'missing' } | { kind: 'offline' };

async function getJson(url: string, ms = 9000): Promise<{ status: number; json: unknown }> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    // Open Food Facts bittet um eine erkennbare App-Kennung (im Browser setzt der Browser sie selbst)
    const r = await fetch(url, { signal: ctrl.signal, headers: Platform.OS === 'web' ? undefined : { 'User-Agent': 'Prepmeup/1.0 (App)' } });
    let json: unknown = undefined;
    try {
      json = await r.json();
    } catch {
      /* leere oder ungültige Antwort */
    }
    return { status: r.status, json };
  } finally {
    clearTimeout(t);
  }
}

export async function lookupBarcode(barcode: string): Promise<Lookup> {
  try {
    const { status, json } = await getJson(offProductUrl(barcode));
    if (status >= 500) return { kind: 'offline' };
    const p = parseOffProduct(json, barcode);
    return p ? { kind: 'found', product: p } : { kind: 'missing' };
  } catch {
    return { kind: 'offline' };
  }
}

export async function searchOnline(q: string): Promise<Product[] | undefined> {
  try {
    const { status, json } = await getJson(offSearchUrl(q));
    if (status >= 400) return undefined;
    return parseOffSearch(json);
  } catch {
    return undefined;
  }
}
