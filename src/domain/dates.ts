export const DAY_SHORT = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
export const DAY_LONG = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];

const pad = (n: number) => String(n).padStart(2, '0');
export const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Lokales Datum aus YYYY-MM-DD (nicht UTC). */
export function parseYmd(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

/** Montag der Woche des Datums (lokale Zeit). */
export function weekStartOf(date: Date): string {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const dow = (d.getDay() + 6) % 7; // 0 = Montag
  d.setDate(d.getDate() - dow);
  return ymd(d);
}

export function addDays(weekStart: string, days: number): Date {
  const d = parseYmd(weekStart);
  d.setDate(d.getDate() + days);
  return d;
}

export const dayIndexToday = (date = new Date()) => (date.getDay() + 6) % 7;

export function fmtDate(d: Date): string {
  return `${d.getDate()}.${d.getMonth() + 1}.`;
}

export function weekLabel(weekStart: string): string {
  return `${fmtDate(addDays(weekStart, 0))} – ${fmtDate(addDays(weekStart, 6))}${addDays(weekStart, 6).getFullYear()}`;
}

export const cookDayLabel = (cookDay: number) => (cookDay < 0 ? 'Sonntag (Vorwoche)' : DAY_LONG[cookDay]);

/** Einfacher, reproduzierbarer Zufallsgenerator (mulberry32). */
export function rng(seedStr: string) {
  let h = 1779033703 ^ seedStr.length;
  for (let i = 0; i < seedStr.length; i++) {
    h = Math.imul(h ^ seedStr.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = h >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let counter = 0;
export const uid = (p = 'id') => `${p}_${Date.now().toString(36)}_${(counter++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;
