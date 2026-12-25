/**
 * Eigene Einkaufsartikel: Kategorie automatisch erkennen, Vorschläge beim Tippen, Speicherung.
 * Gespeichert werden sie im synchronisierten Haken-Bereich (Dokument „_items“, je Artikel ein Feld),
 * damit Familienmitglieder gleichzeitig hinzufügen und abhaken können, ohne sich zu überschreiben.
 */
import { AISLES, Aisle, FOODS, matchFood, normalizeName } from './foods';
import { ShopItem } from './types';

export const ITEMS_DOC = '_items';

const KEYWORDS: [Aisle, RegExp][] = [
  ['Haushalt', /toilettenpapier|klopapier|kuchenrolle|kuchenpapier|waschmittel|weichspuler|spulmittel|spulmaschinen|geschirrspul|mullbeutel|mulltute|alufolie|frischhaltefolie|backpapier|gefrierbeutel|schwamm|putzmittel|reiniger|allzweck|entkalker|batterie|gluhbirne|kerze|servietten|taschentucher|feuchttucher/],
  ['Drogerie & Hygiene', /zahnpasta|zahncreme|zahnburste|zahnseide|shampoo|spulung|duschgel|duschbad|seife|deo|creme|lotion|rasier|binden|tampon|windeln|wattepad|wattestab|sonnencreme|pflaster|lippenpflege|haargel|mundspul|kontaktlinsen/],
  ['Tierbedarf', /tierfutter|katzenfutter|hundefutter|katzenstreu|streu|leckerli|kauknochen|vogelfutter|fischfutter|nassfutter|trockenfutter/],
  ['Getränke & Pflanzendrinks', /getrank|mineralwasser|sprudel|wasser|saft|schorle|limo|cola|bier|wein|sekt|eistee|kaffee|tee\b|tee$/],
  ['Tiefkühl', /\btk\b|tiefkuhl|eiscreme|\beis\b|pizza tk|pommes/],
  ['Brot, Getreide & Nudeln', /brot|brotchen|toast|nudeln|pasta|reis\b|mehl|haferflocken|musli|cornflakes/],
  ['Kühlregal & Milchprodukte', /milch|joghurt|quark|kase|butter|sahne|skyr|eier/],
  ['Vorratsprodukte', /konserve|dose|zucker|salz|essig|ol\b|honig|marmelade|nutella|kekse|chips|schokolade|snack/],
];

/** Kategorie für einen eigenen Artikel: bekanntes Lebensmittel → dessen Regal, sonst Stichworte, sonst „Sonstiges“. */
export function guessAisle(name: string): Aisle {
  // Stichworte sind ohne Umlaute geschrieben (Taschentücher → taschentucher)
  const n = normalizeName(name).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss');
  if (!n) return 'Sonstiges';
  for (const [a, re] of KEYWORDS.slice(0, 3)) if (re.test(n)) return a;
  const food = matchFood(name);
  if (food) return food.aisle;
  for (const [a, re] of KEYWORDS.slice(3)) if (re.test(n)) return a;
  return 'Sonstiges';
}

const COMMON = ['Toilettenpapier', 'Küchenrolle', 'Waschmittel', 'Spülmittel', 'Müllbeutel', 'Zahnpasta', 'Shampoo', 'Duschgel', 'Taschentücher', 'Mineralwasser', 'Kaffee', 'Tierfutter', 'Katzenstreu', 'Backpapier', 'Alufolie', 'Batterien'];

/** Vorschläge beim Tippen: eigene frühere Artikel, Alltagsartikel und Lebensmittel. */
export function suggestItems(q: string, previous: string[] = [], max = 6): string[] {
  const n = normalizeName(q);
  if (n.length < 2) return [];
  const pool = [...previous, ...COMMON, ...FOODS.map((f) => f.name.replace(/\s*\(.*?\)/g, ''))];
  const seen = new Set<string>();
  const starts: string[] = [];
  const contains: string[] = [];
  for (const p of pool) {
    const k = normalizeName(p);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    if (k.startsWith(n)) starts.push(p);
    else if (k.includes(n)) contains.push(p);
  }
  return [...starts, ...contains].slice(0, max);
}

/** Sichtbar in Woche `week`: ab der Woche des Hinzufügens, bis er in einer Woche erledigt wurde. */
export const visibleIn = (it: ShopItem, week: string) => it.week <= week && (!it.done || it.doneWeek === week);

export const encodeItems = (items: ShopItem[]): Record<string, string> => Object.fromEntries(items.map((i) => [i.id, JSON.stringify(i)]));
export function decodeItems(map: Record<string, string> | undefined): ShopItem[] {
  const out: ShopItem[] = [];
  for (const v of Object.values(map ?? {})) {
    try {
      const it = JSON.parse(v) as ShopItem;
      if (it && typeof it.name === 'string' && it.id) out.push(it);
    } catch {
      /* kein Artikel */
    }
  }
  return out.sort((a, b) => a.createdAt - b.createdAt);
}

export const isAisle = (a: string | undefined): a is Aisle => !!a && (AISLES as readonly string[]).includes(a);
