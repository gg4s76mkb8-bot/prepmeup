/**
 * Ernährungsempfehlungen für den Tag: Was ist gegessen, was ist noch geplant, was fehlt voraussichtlich?
 *
 * - Gegessen (Ernährungstagebuch) und geplant (noch nicht eingetragene Mahlzeiten von heute) werden getrennt geführt.
 * - Ziele kommen ausschließlich aus dem eigenen Profil (Protein, Energie, Gemüse, Obst) – keine festen Werte.
 * - Bei Muskelaufbau wird besonders auf ausreichend Energie und Protein geachtet.
 * - Formulierungen sind ermutigend: Es geht um ausreichend und ausgewogen, nicht um Verzicht.
 */
import { FOOD_BY_ID } from './foods';
import { checkIngredient } from './rules';
import type { DietRules } from './types';

export interface DayAmounts {
  protein: number;
  kcal: number;
  veg: number;
  fruit: number;
  /** Omega-3 in g – nur, wenn für die Einträge bekannt */
  omega3?: number;
}
export interface DayGoals {
  protein?: number;
  kcal?: number;
  veg?: number;
  fruit?: number;
  /** Muskelaufbau oder Zunahme: Energie und Protein besonders wichtig */
  muscle?: boolean;
}
export interface PlannedMeal {
  title: string;
  slot: string;
  protein: number;
  kcal: number;
  veg: number;
  fruit: number;
}
export interface Insight {
  key: 'protein' | 'kcal' | 'veg' | 'fruit' | 'omega3';
  tone: 'done' | 'plan' | 'gap' | 'tip';
  text: string;
  /** fehlende Menge (für passende Vorschläge) */
  gap?: number;
}

const SLOT_WORD: Record<string, string> = { breakfast: 'Frühstück', lunch: 'Mittagessen', dinner: 'Abendessen', snack: 'Snack' };
const n0 = (v: number) => Math.round(v).toLocaleString('de-DE');
/** gerundet auf 5 g bzw. 50 kcal – Schätzungen sollen nicht genauer wirken, als sie sind */
const r5 = (v: number) => Math.max(5, Math.round(v / 5) * 5);
const r50 = (v: number) => Math.max(50, Math.round(v / 50) * 50);

/**
 * @param eaten  Summe der heute eingetragenen Mahlzeiten
 * @param planned noch nicht eingetragene, für heute geplante Mahlzeiten
 * @param hour   aktuelle Stunde (0–23) – abends werden Lücken konkreter angesprochen
 * @param entries Anzahl der Tagebucheinträge heute
 */
export function dayInsights(eaten: DayAmounts, planned: PlannedMeal[], goals: DayGoals, hour: number, entries: number, omegaKnownEntries = 0): Insight[] {
  const out: Insight[] = [];
  const plan = planned.reduce((a, m) => ({ protein: a.protein + m.protein, kcal: a.kcal + m.kcal, veg: a.veg + m.veg, fruit: a.fruit + m.fruit }), { protein: 0, kcal: 0, veg: 0, fruit: 0 });
  const next = planned[planned.length - 1];
  const mealWord = next ? `deinem geplanten ${SLOT_WORD[next.slot] ?? 'Essen'}` : '';

  // Protein
  if (goals.protein) {
    const left = goals.protein - eaten.protein;
    if (left <= 0) out.push({ key: 'protein', tone: 'done', text: 'Dein Proteinziel für heute ist erreicht – stark!' });
    else if (plan.protein >= left - 2 && planned.length) out.push({ key: 'protein', tone: 'plan', text: `Mit ${planned.length > 1 ? 'deinen geplanten Mahlzeiten' : mealWord} erreichst du voraussichtlich dein Proteinziel.` });
    else {
      const gap = r5(left - plan.protein);
      out.push({ key: 'protein', tone: 'gap', gap, text: `Dir fehlen heute noch ca. ${gap} g Protein${planned.length ? ' – auch mit dem, was noch geplant ist' : ''}.` });
    }
  }
  // Energie: bei Muskelaufbau ausreichend essen; erst ab dem Nachmittag ansprechen
  if (goals.kcal && hour >= 15) {
    const expected = eaten.kcal + plan.kcal;
    if (expected < goals.kcal * (goals.muscle ? 0.9 : 0.8)) {
      const gap = r50(goals.kcal - expected);
      out.push({
        key: 'kcal',
        tone: 'gap',
        gap,
        text: goals.muscle
          ? `Für deinen Muskelaufbau brauchst du heute noch ca. ${n0(gap)} kcal – eine zusätzliche Zwischenmahlzeit könnte dir helfen, deinen Energiebedarf zu decken.`
          : `Eine zusätzliche Zwischenmahlzeit könnte dir helfen, deinen Energiebedarf zu decken (noch ca. ${n0(gap)} kcal).`,
      });
    }
  }
  // Gemüse und Obst
  if (goals.veg && entries + planned.length > 0) {
    const left = goals.veg - eaten.veg - plan.veg;
    if (left > goals.veg * 0.15) out.push({ key: 'veg', tone: 'tip', gap: r5(left), text: `Heute könntest du noch etwas Gemüse ergänzen – ca. ${r5(left)} g bis zu deinem Ziel.` });
    else if (eaten.veg >= goals.veg) out.push({ key: 'veg', tone: 'done', text: 'Dein Gemüseziel ist erreicht.' });
  }
  if (goals.fruit && entries + planned.length > 0 && hour >= 12) {
    const left = goals.fruit - eaten.fruit - plan.fruit;
    if (left > goals.fruit * 0.25) out.push({ key: 'fruit', tone: 'tip', gap: r5(left), text: `Ein Stück Obst würde heute noch gut passen (ca. ${r5(left)} g bis zu deinem Ziel).` });
  }
  // Omega-3: nur, wenn die Werte für mindestens zwei Einträge bekannt sind
  if (eaten.omega3 !== undefined && omegaKnownEntries >= 2 && eaten.omega3 < 0.5)
    out.push({ key: 'omega3', tone: 'tip', text: 'Deine bisher erfassten Mahlzeiten liefern wenig Omega-3 – z. B. Lachs, Leinsamen, Walnüsse oder Rapsöl bringen mehr davon.' });
  return out;
}


const IDEAS: Record<Insight['key'], string[]> = {
  protein: ['skyr', 'magerquark', 'huettenkaese', 'linsen', 'tofu', 'edamame', 'kichererbsen', 'ei', 'haehnchen'],
  kcal: ['nuesse', 'haferflocken', 'banane', 'hummus', 'erdnussmus', 'vollkornbrot'],
  veg: ['karotte', 'paprika', 'kirschtomate', 'gurke', 'kohlrabi', 'brokkoli'],
  fruit: ['apfel', 'beeren', 'banane', 'mandarine', 'kiwi'],
  omega3: ['leinsamen', 'chiasamen', 'rapsoel', 'nuesse', 'lachs'],
};

/** passende Lebensmittel-Ideen, die zu Unverträglichkeiten, Ernährungsform und Sperren passen (ohne offene Prüfpunkte) */
export function ideasFor(key: Insight['key'], rules: DietRules, max = 3): string[] {
  return IDEAS[key]
    .map((id) => FOOD_BY_ID[id])
    .filter((f) => f && checkIngredient({ id: f.id, name: f.name, amount: 100, unit: 'g', foodId: f.id }, rules).length === 0)
    .slice(0, max)
    .map((f) => f.name);
}
