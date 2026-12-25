/**
 * Startseite „Heute“: Begrüßung nach Tageszeit und die nächste relevante Mahlzeit.
 * Eine geplante Mahlzeit gilt nie allein wegen der Uhrzeit als gegessen – nur, wenn sie abgehakt ist.
 */
import { Slot } from './types';

/** Begrüßung nach Tageszeit (Stunde 0–23). */
export function greeting(name: string | undefined, hour: number): string {
  const n = name?.trim();
  if (hour >= 5 && hour < 11) return n ? `Guten Morgen, ${n}!` : 'Guten Morgen!';
  if (hour >= 18 || hour < 5) return n ? `Guten Abend, ${n}!` : 'Guten Abend!';
  return n ? `Hallo ${n}!` : 'Hallo!';
}

/** Übliche Reihenfolge am Tag und Ende des Zeitfensters (Minuten ab Mitternacht). */
export const SLOT_ORDER: Slot[] = ['breakfast', 'lunch', 'snack', 'dinner'];
export const SLOT_END: Record<Slot, number> = { breakfast: 10 * 60 + 30, lunch: 14 * 60 + 30, snack: 17 * 60 + 30, dinner: 21 * 60 + 30 };

/**
 * Nächste Mahlzeit: die erste nicht abgehakte, deren Zeitfenster noch läuft (morgens das Frühstück,
 * mittags das Mittagessen …). Ist das Fenster aller offenen Mahlzeiten vorbei, bleibt die letzte offene
 * sichtbar (sie gilt nicht automatisch als gegessen). Alles abgehakt ⇒ keine.
 */
export function nextMeal<T extends { slot: Slot; eaten: boolean }>(meals: T[], minutesOfDay: number): T | undefined {
  const open = meals.filter((m) => !m.eaten).sort((a, b) => SLOT_ORDER.indexOf(a.slot) - SLOT_ORDER.indexOf(b.slot));
  if (!open.length) return undefined;
  return open.find((m) => SLOT_END[m.slot] > minutesOfDay) ?? open[open.length - 1];
}

/** „Heute“, „Morgen“, „In 3 Tagen“ */
export function inDays(n: number): string {
  return n <= 0 ? 'Heute' : n === 1 ? 'Morgen' : `In ${n} Tagen`;
}
