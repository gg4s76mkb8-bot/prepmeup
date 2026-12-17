/**
 * Prepmeup Kids – Brotdose, Schulbrot und Kindergartenfrühstück.
 *
 * Bausteine: Sättigungsbeilage + Proteinquelle + Gemüse + Obst (+ optional Extra).
 * Berücksichtigt Alter, Vorlieben, Abneigungen, Allergien/Unverträglichkeiten, Vorgaben der
 * Einrichtung (z. B. nussfrei), Kühlmöglichkeit, Transport, altersgerechte Lebensmittelsicherheit,
 * Abwechslung und möglichst wenig zugesetzten Zucker. Keine Kalorienvorgaben, keine Diäten.
 */
import { rng } from './dates';
import { FOOD_BY_ID, Food } from './foods';
import { childBand } from './needs';
import { checkIngredient } from './rules';
import { DietRules } from './types';
import { fmtNum } from './units';

export type LunchPart = 'carb' | 'protein' | 'veg' | 'fruit' | 'extra';
export const LUNCH_PART_LABEL: Record<LunchPart, string> = {
  carb: 'Sättigungsbeilage',
  protein: 'Proteinquelle',
  veg: 'Gemüse',
  fruit: 'Obst',
  extra: 'Extra',
};

export const CANDIDATES: Record<LunchPart, string[]> = {
  carb: ['brot_gf', 'brot', 'vollkornbrot', 'reiswaffeln', 'nudeln_gf', 'reis_gekocht', 'kartoffelpueree', 'haferflocken_gf'],
  protein: ['gouda', 'frischkaese', 'putenaufschnitt', 'ei', 'hummus', 'huettenkaese', 'kichererbsen', 'mozzarella', 'tofu', 'sojajoghurt', 'joghurt'],
  veg: ['gurke', 'paprika', 'karotte', 'kohlrabi', 'kirschtomate', 'radieschen', 'erbsen', 'mais'],
  fruit: ['apfel', 'banane', 'mandarine', 'heidelbeeren', 'weintrauben', 'birne', 'erdbeeren', 'kiwi', 'melone', 'aprikose'],
  extra: ['kuerbiskerne', 'sonnenblumenkerne', 'amaranth', 'nuesse', 'mandeln'],
};

/** Portionsgrößen in Gramm je Baustein nach Altersgruppe (Orientierung). */
function partGrams(age: number): Record<LunchPart, number> {
  const f = childBand(age)?.portion ?? 0.5;
  return {
    carb: Math.round((70 * f) / 5) * 5 + 10,
    protein: Math.round((50 * f) / 5) * 5 + 5,
    veg: Math.round((100 * f) / 10) * 10 + 20,
    fruit: Math.round((110 * f) / 10) * 10 + 20,
    extra: Math.max(10, Math.round((20 * f) / 5) * 5),
  };
}

export interface LunchboxConstraints {
  age: number;
  rules: DietRules;
  nutFree: boolean;
  cooling: boolean;
  likes?: string[];
  dislikes?: string[];
  /** Freitext-Vorgaben der Einrichtung, z. B. „keine Süßigkeiten“ */
  institutionRules?: string;
}

export interface LunchItem {
  part: LunchPart;
  foodId: string;
  name: string;
  grams: number;
  notes: string[];
}

export interface LunchboxDay {
  day: number;
  items: LunchItem[];
  notes: string[];
}

/** Ist ein Lebensmittel für diese Brotdose zulässig? Liefert Grund bei Ausschluss. */
export function lunchboxAllowed(f: Food, c: LunchboxConstraints): { ok: boolean; reason?: string; notes: string[] } {
  const notes: string[] = [];
  const issues = checkIngredient({ id: 'x', name: f.name, foodId: f.id, unit: 'g', amount: 50 }, c.rules).filter((x) => x.level !== 'info');
  if (issues.length) return { ok: false, reason: issues[0].text, notes };
  if (c.nutFree && (f.allergens?.includes('nuts') || f.allergens?.includes('peanuts'))) return { ok: false, reason: 'Einrichtung ist nussfrei', notes };
  if (f.minAge && c.age < f.minAge) return { ok: false, reason: `erst ab ${f.minAge} Jahr(en)`, notes };
  if (!c.cooling && f.perishable) return { ok: false, reason: 'braucht Kühlung', notes };
  if (c.dislikes?.includes(f.id)) return { ok: false, reason: 'mag das Kind nicht', notes };
  if (f.addedSugar) return { ok: false, reason: 'zugesetzter Zucker', notes };
  if (f.childNote && (c.age < 5 || f.minAge)) notes.push(f.childNote);
  if ((f.id === 'nuesse' || f.id === 'mandeln' || f.id === 'cashew') && c.age < 4) return { ok: false, reason: 'ganze Nüsse erst ab 4 Jahren', notes };
  if (f.id === 'reis_gekocht') notes.push('gegarten Reis gut gekühlt lagern und am selben Tag essen');
  if (f.perishable) notes.push('mit Kühlakku transportieren');
  return { ok: true, notes };
}

/** Plant Brotdosen für die angegebenen Tage – abwechslungsreich, Vorlieben bevorzugt. */
export function planLunchboxes(days: number[], c: LunchboxConstraints, seed = 'x', previous: LunchboxDay[] = []): LunchboxDay[] {
  const rand = rng(`lunch|${seed}`);
  const grams = partGrams(c.age);
  const out: LunchboxDay[] = [];
  const usedCount = new Map<string, number>();
  for (const p of previous) for (const i of p.items) usedCount.set(i.foodId, (usedCount.get(i.foodId) ?? 0) + 1);
  const parts: LunchPart[] = ['carb', 'protein', 'veg', 'fruit'];
  for (const day of days) {
    const items: LunchItem[] = [];
    const dayNotes = new Set<string>();
    const partsToday = day % 2 === 1 ? [...parts, 'extra' as LunchPart] : parts;
    for (const part of partsToday) {
      const opts = CANDIDATES[part]
        .map((id) => FOOD_BY_ID[id])
        .filter((f): f is Food => !!f)
        .map((f) => ({ f, a: lunchboxAllowed(f, c) }))
        .filter((x) => x.a.ok);
      if (!opts.length) {
        if (part !== 'extra') dayNotes.add(`Für „${LUNCH_PART_LABEL[part]}“ gibt es mit den aktuellen Vorgaben keine passende Auswahl.`);
        continue;
      }
      let best: { f: Food; notes: string[]; s: number } | undefined;
      for (const { f, a } of opts) {
        let s = rand();
        s -= (usedCount.get(f.id) ?? 0) * 1.2;
        if (c.likes?.includes(f.id)) s += 1.5;
        if (out.length && out[out.length - 1].items.some((i) => i.foodId === f.id)) s -= 2;
        if (!best || s > best.s) best = { f, notes: a.notes, s };
      }
      const f = best!.f;
      let g = grams[part];
      let name = f.name;
      if (f.pieceG && (f.id === 'ei' || f.id === 'banane' || f.id === 'apfel' || f.id === 'mandarine' || f.id === 'kiwi')) {
        const pieces = Math.max(0.5, Math.round((g / f.pieceG) * 2) / 2);
        g = Math.round(pieces * f.pieceG);
        name = `${fmtNum(pieces)} × ${f.name}`;
      }
      items.push({ part, foodId: f.id, name, grams: g, notes: best!.notes });
      usedCount.set(f.id, (usedCount.get(f.id) ?? 0) + 1);
    }
    if (!c.cooling && items.some((i) => FOOD_BY_ID[i.foodId]?.perishable)) dayNotes.add('Kühlakku mitgeben.');
    if (c.rules.allergies?.length) dayNotes.add('Allergie: Brotdose getrennt packen, Kreuzkontakt vermeiden.');
    out.push({ day, items, notes: [...dayNotes] });
  }
  return out;
}

export interface LunchboxPlan {
  memberId: string;
  /** Wochentage (0 = Mo) */
  days: number[];
  /** wiederkehrende Vorlage für jede Woche */
  recurring: boolean;
  weeks: Record<string, LunchboxDay[]>;
  /** Uhrzeit/Zeitpunkt zum Packen */
  packAt: 'evening' | 'morning';
}

/** Vorlage auf eine neue Woche übertragen (wiederkehrender Plan). */
export function lunchboxWeek(plan: LunchboxPlan, weekStart: string, c: LunchboxConstraints): LunchboxDay[] {
  if (plan.weeks[weekStart]) return plan.weeks[weekStart];
  if (plan.recurring) {
    const last = Object.keys(plan.weeks).sort().pop();
    if (last) return plan.weeks[last].filter((d) => plan.days.includes(d.day));
  }
  return planLunchboxes(plan.days, c, weekStart);
}

export const LUNCHBOX_NOTE =
  'Brotdosen-Vorschläge sind Orientierungswerte für Kinder – keine Kalorienvorgaben. Kleine, runde Lebensmittel (z. B. Trauben, Kirschtomaten) für Kinder unter 5 Jahren längs vierteln; ganze Nüsse erst ab 4 Jahren. Vorgaben der Einrichtung haben Vorrang.';
