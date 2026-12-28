/**
 * Zutatengruppen („Für den Knetteig“, „Für die Quarkfüllung“): Reihenfolge, Verschieben, Umbenennen.
 * Die Gruppe steht an jeder Zutat (Ingredient.group); die Reihenfolge der Gruppen ergibt sich aus der Zutatenliste.
 * Für Einkauf und Nährwerte spielen Gruppen keine Rolle – gleiche Zutaten werden dort zusammengerechnet.
 */
import type { Ingredient } from './types';

export interface IngGroup<T extends Pick<Ingredient, 'group'>> {
  /** leer = ohne Gruppe */
  name: string;
  items: T[];
}

const g = (i: Pick<Ingredient, 'group'>) => i.group?.trim() ?? '';

/** Zutaten nach Gruppen in Reihenfolge des ersten Auftretens (Zutaten ohne Gruppe zuerst). */
export function groupIngredients<T extends Pick<Ingredient, 'group'>>(ings: T[]): IngGroup<T>[] {
  const out: IngGroup<T>[] = [];
  for (const i of ings) {
    const name = g(i);
    let grp = out.find((x) => x.name === name);
    if (!grp) {
      grp = { name, items: [] };
      if (name) out.push(grp);
      else out.unshift(grp);
    }
    grp.items.push(i);
  }
  return out;
}

export const hasGroups = (ings: Pick<Ingredient, 'group'>[]) => ings.some((i) => !!g(i));
export const groupNames = (ings: Pick<Ingredient, 'group'>[]) => groupIngredients(ings).map((x) => x.name).filter(Boolean);

/** Zutaten in Gruppenreihenfolge (gleiche Gruppe hintereinander) */
export const flattenGroups = <T extends Pick<Ingredient, 'group'>>(ings: T[]): T[] => groupIngredients(ings).flatMap((x) => x.items);

/** Zutat in eine (neue) Gruppe verschieben – ans Ende dieser Gruppe */
export function moveToGroup<T extends Pick<Ingredient, 'group' | 'id'>>(ings: T[], id: string, group: string): T[] {
  const it = ings.find((i) => i.id === id);
  if (!it) return ings;
  const moved = { ...it, group: group.trim() || undefined };
  const rest = ings.filter((i) => i.id !== id);
  const lastIdx = rest.map((i) => g(i)).lastIndexOf(group.trim());
  const out = [...rest];
  if (lastIdx >= 0) out.splice(lastIdx + 1, 0, moved);
  else out.push(moved);
  return flattenGroups(out);
}

/** Gruppe umbenennen (leer = Gruppe auflösen) */
export const renameGroup = <T extends Pick<Ingredient, 'group'>>(ings: T[], from: string, to: string): T[] =>
  ings.map((i) => (g(i) === from ? { ...i, group: to.trim() || undefined } : i));

/** Gruppe eine Position nach oben bzw. unten verschieben */
export function shiftGroup<T extends Pick<Ingredient, 'group'>>(ings: T[], name: string, dir: -1 | 1): T[] {
  const groups = groupIngredients(ings);
  const k = groups.findIndex((x) => x.name === name);
  const j = k + dir;
  if (k < 0 || j < 0 || j >= groups.length || !groups[j].name) return ings;
  [groups[k], groups[j]] = [groups[j], groups[k]];
  return groups.flatMap((x) => x.items);
}

/** neuer, noch nicht vergebener Gruppenname („Neue Gruppe“, „Neue Gruppe 2“ …) */
export function newGroupName(ings: Pick<Ingredient, 'group'>[], base = 'Neue Gruppe'): string {
  const names = new Set(groupNames(ings));
  if (!names.has(base)) return base;
  let n = 2;
  while (names.has(`${base} ${n}`)) n++;
  return `${base} ${n}`;
}
