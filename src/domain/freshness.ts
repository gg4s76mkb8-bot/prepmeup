/**
 * Frischeplanung für die Einkaufsliste: Wann wird ein leicht verderbliches Lebensmittel sinnvoll gekauft?
 *
 * Richtwerte (keine starren Haltbarkeitsregeln): Je Lebensmittelart eine übliche maximale Zeit zwischen
 * Einkauf und Zubereitung bei Kühlung. Verbrauchsdatum, Verpackung und Kühlung des konkreten Produkts
 * gehen immer vor – die Hinweise sind deshalb vorsichtig formuliert. Tiefkühlware und haltbare
 * Lebensmittel brauchen keinen Kaufhinweis.
 *
 * Histaminintoleranz: Fisch und Fleisch möglichst am Zubereitungstag frisch kaufen oder tiefgekühlt.
 * Einfrieren stoppt die weitere Bildung, entfernt aber kein bereits entstandenes Histamin.
 */
import { DAY_SHORT } from './dates';
import { Food, normalizeName } from './foods';

export type FreshClass = 'fish' | 'mince' | 'meat' | 'cured' | 'dairy' | 'tender' | 'produce' | 'frozen' | 'stable';

/** übliche maximale Tage zwischen Einkauf und Zubereitung (gekühlt) */
const LEAD: Record<FreshClass, number> = { fish: 0, mince: 0, meat: 1, cured: 4, dairy: 5, tender: 2, produce: 4, frozen: Infinity, stable: Infinity };
const LEAD_HISTAMINE: Partial<Record<FreshClass, number>> = { meat: 0, cured: 2, dairy: 3 };
/** Diese Arten bekommen immer einen Kaufhinweis – andere nur, wenn ein späterer Einkauf sinnvoll ist */
const ALWAYS: FreshClass[] = ['fish', 'mince', 'meat'];

const TENDER = new Set(['salat', 'spinat', 'erdbeeren', 'champignons', 'petersilie', 'kirschtomate', 'himbeeren', 'rucola', 'avocado', 'brombeeren', 'feldsalat', 'basilikum']);
const STORABLE = new Set(['kartoffel', 'zwiebel', 'knoblauch', 'karotte', 'apfel', 'kuerbis', 'orange', 'zitrone', 'mandarine', 'suesskartoffel', 'pastinake', 'birne', 'datteln', 'kohlrabi']);
const CURED = new Set(['raeucherlachs', 'speck', 'salami', 'putenaufschnitt']);
const MINCE = new Set(['rinderhack']);

export function freshClass(food: Food | undefined, name = ''): FreshClass | undefined {
  const n = normalizeName(name);
  if (!food) {
    if (/\btk\b|tiefkuhl|tiefgekuhlt|frost/.test(n)) return 'frozen';
    if (/hack/.test(n)) return 'mince';
    if (/lachs|fisch|forelle|thunfisch frisch|dorade|garnele|scampi/.test(n)) return 'fish';
    if (/hahnchen|huhn|pute|steak|schnitzel|fleisch|filet/.test(n)) return 'meat';
    return undefined; // unbekannt: keine Behauptung
  }
  if (food.aisle === 'Tiefkühl') return 'frozen';
  if (MINCE.has(food.id)) return 'mince';
  if (CURED.has(food.id)) return 'cured';
  if (food.fish && food.aisle === 'Fleisch & Fisch') return 'fish';
  if (food.meat && food.aisle === 'Fleisch & Fisch') return 'meat';
  if (food.aisle === 'Kühlregal & Milchprodukte' && food.perishable) return 'dairy';
  if (food.aisle === 'Obst & Gemüse') return TENDER.has(food.id) ? 'tender' : STORABLE.has(food.id) ? 'stable' : 'produce';
  return 'stable';
}

export const leadDays = (cls: FreshClass, histamine: boolean) => (histamine ? (LEAD_HISTAMINE[cls] ?? LEAD[cls]) : LEAD[cls]);

/** „Mo.“ … „So.“; Vorwoche: „So. (Vorwoche)“; Folgewoche: „nächsten Mo.“ */
export const dayLabel = (d: number) => (d < 0 ? `${DAY_SHORT[(d + 7) % 7]}. (Vorwoche)` : d > 6 ? `nächsten ${DAY_SHORT[d % 7]}.` : `${DAY_SHORT[d]}.`);

export interface FreshUse {
  day: number;
  /** Menge in der Einheit des Artikels (falls umrechenbar) */
  qty?: number;
}
export interface Trip {
  day: number;
  /** Einkaufsfenster (frühester … spätester sinnvoller Tag) */
  from: number;
  to: number;
  qty?: number;
  main: boolean;
}

/**
 * Einkäufe planen: Alles, was bis zum Wocheneinkauf (mainDay) frisch genug bleibt, kommt dorthin;
 * der Rest wird mit möglichst wenigen zusätzlichen Frischeinkäufen abgedeckt (je Einkauf der späteste
 * gemeinsame Tag, damit möglichst frisch gekauft wird).
 */
export function planTrips(uses: FreshUse[], cls: FreshClass | undefined, mainDay: number, histamine = false, shopDays?: number[]): Trip[] {
  const total = uses.every((u) => u.qty !== undefined) ? uses.reduce((a, u) => a + (u.qty ?? 0), 0) : undefined;
  if (!cls || !uses.length || leadDays(cls, histamine) === Infinity) return [{ day: mainDay, from: mainDay, to: mainDay, qty: total, main: true }];
  const L = leadDays(cls, histamine);
  const windows = uses.map((u) => {
    const to = Math.max(mainDay, u.day);
    return { u, from: Math.max(mainDay, u.day - L), to };
  });
  const main = windows.filter((w) => w.from <= mainDay);
  const rest = windows.filter((w) => w.from > mainDay).sort((a, b) => a.to - b.to || a.from - b.from);
  const trips: Trip[] = [];
  const sum = (ws: typeof windows) => (ws.every((w) => w.u.qty !== undefined) ? ws.reduce((a, w) => a + (w.u.qty ?? 0), 0) : undefined);
  if (main.length) trips.push({ day: mainDay, from: Math.max(...main.map((w) => w.from)), to: Math.min(...main.map((w) => w.to)), qty: sum(main), main: true });
  while (rest.length) {
    // eigener Einkaufstag im Frischefenster bevorzugt (der späteste, damit es möglichst frisch ist)
    const fit = shopDays?.filter((d) => d >= rest[0].from && d <= rest[0].to);
    const point = fit?.length ? fit[fit.length - 1] : rest[0].to;
    const covered = rest.filter((w) => w.from <= point && w.to >= point);
    trips.push({ day: point, from: Math.max(...covered.map((w) => w.from)), to: point, qty: sum(covered), main: false });
    for (const w of covered) rest.splice(rest.indexOf(w), 1);
  }
  return trips;
}

const windowText = (t: Trip, cls: FreshClass) =>
  t.from >= t.to
    ? `Am ${dayLabel(t.to)} ${cls === 'fish' || cls === 'mince' ? 'frisch ' : ''}kaufen`
    : t.to - t.from === 1
      ? `Am ${dayLabel(t.from)} oder ${dayLabel(t.to)} kaufen`
      : `Zwischen ${dayLabel(t.from)} und ${dayLabel(t.to)} kaufen`;

/** Kurzer Kaufhinweis unter der Rezeptzuordnung – oder undefined (haltbar, Tiefkühl, unbekannt). */
export function buyHint(trips: Trip[], cls: FreshClass | undefined, fmt: (q: number) => string): string | undefined {
  if (!cls || cls === 'stable' || cls === 'frozen' || !trips.length) return undefined;
  if (trips.length > 1) return `Frisch kaufen: ${trips.map((t) => `${dayLabel(t.day)}${t.qty !== undefined ? ` (${fmt(t.qty)})` : ''}`).join(', ')}`;
  const t = trips[0];
  if (t.main && !ALWAYS.includes(cls)) return undefined;
  return windowText(t, cls);
}

/** Ausführlichere Hinweise beim Aufklappen (vorsichtig formuliert, ohne Garantie). */
export function freshNotes(cls: FreshClass | undefined, histamine: boolean): string[] {
  if (!cls) return [];
  const out: string[] = [];
  if (cls === 'fish') out.push('Frischen Fisch möglichst am Zubereitungstag kaufen und bis dahin im kältesten Fach lagern. Tiefgekühlt kann er früher gekauft werden – dann über Nacht im Kühlschrank auftauen.');
  if (cls === 'mince') out.push('Hackfleisch am Zubereitungstag kaufen, sofort kühlen und rasch verarbeiten.');
  if (cls === 'meat') out.push('Frisches Fleisch und Geflügel höchstens 1–2 Tage vor der Zubereitung kaufen und gut gekühlt lagern. Alternativ tiefgekühlt kaufen und im Kühlschrank auftauen.');
  if (cls === 'cured') out.push('Verpackte Ware: Verbrauchsdatum beachten; nach dem Öffnen rasch verbrauchen.');
  if (cls === 'dairy') out.push('Frische Milchprodukte: Mindesthaltbarkeit beachten; geöffnet rasch verbrauchen.');
  if (cls === 'tender') out.push('Empfindlich – möglichst kurz vor der Verwendung kaufen und gekühlt lagern.');
  if (cls === 'produce') out.push('Hält meist einige Tage – bei späterer Verwendung lieber frisch nachkaufen.');
  if (cls === 'frozen') out.push('Tiefkühlware: Kühlkette einhalten und bis zur Verwendung tiefgekühlt lagern; kann früher gekauft werden.');
  if (histamine && (cls === 'fish' || cls === 'meat' || cls === 'mince' || cls === 'cured'))
    out.push('Histamin: möglichst frisch kaufen und am selben Tag zubereiten – oder tiefgekühlt kaufen und erst kurz vor der Zubereitung im Kühlschrank auftauen. Einfrieren stoppt die weitere Bildung, baut vorhandenes Histamin aber nicht ab. Reste rasch kühlen. Keine Garantie für die individuelle Verträglichkeit.');
  if (cls !== 'stable' && cls !== 'frozen') out.push('Richtwert – Verbrauchsdatum, Verpackung und Kühlung des Produkts gehen vor.');
  return out;
}
