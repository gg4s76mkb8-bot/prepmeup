/**
 * KI-gestützte Textanalyse (optional, über den Prepmeup-Server): Das Modell gliedert den eingefügten Text inhaltlich.
 * Das Ergebnis wird als schlichter, einheitlich gegliederter Rezepttext geschrieben und durchläuft danach dieselbe
 * zentrale Analyse wie jeder andere Text (Einheiten, Lebensmittel, Gruppen, Zeiten, Nährwerte, Prüfhinweise).
 * Anschließend wird gegen den Originaltext geprüft: Was dort nicht vorkommt, wird markiert – nie stillschweigend übernommen.
 */
import type { DraftIngredient } from './instagram';

export interface AiTextRecipe {
  recipe: boolean;
  title: string | null;
  categories: string[];
  yield: string | null;
  times: string[];
  temperatures: string[];
  groups: { name: string | null; ingredients: { amount: string | null; unit: string | null; name: string; note: string | null }[] }[];
  steps: string[];
  nutrition: { scope: 'gesamt' | 'pro Portion' | 'pro Stück'; text: string }[];
  description: string | null;
  storage: string | null;
  notes: string[];
}

const clean = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();

/** Gegliedertes KI-Ergebnis ⇒ einheitlicher Rezepttext für die zentrale Analyse */
export function aiToText(r: AiTextRecipe): string {
  const out: string[] = [];
  if (r.title) out.push(clean(r.title), '');
  if (r.description) out.push(clean(r.description), '');
  if (r.categories.length) out.push(`Kategorien: ${r.categories.map(clean).join(', ')}`);
  if (r.yield) out.push(`Menge: ${clean(r.yield)}`);
  if (r.times.length || r.temperatures.length) {
    out.push('', 'Zeiten');
    for (const t of r.times) out.push(clean(t));
    if (r.temperatures.length) out.push(`Temperatur: ${r.temperatures.map(clean).join(', ')}`);
  }
  const named = r.groups.filter((g) => g.ingredients.length);
  for (const g of named) {
    const name = clean(g.name);
    out.push('', name ? `Zutaten ${/^für\s/i.test(name) ? name.replace(/^Für/, 'für') : `für ${name}`}` : 'Zutaten');
    for (const i of g.ingredients) {
      const line = [clean(i.amount), clean(i.unit), clean(i.name)].filter(Boolean).join(' ');
      out.push(`${line}${i.note ? ` (${clean(i.note)})` : ''}`);
    }
  }
  if (r.steps.length) {
    out.push('', 'Zubereitung');
    r.steps.forEach((s, k) => out.push(`${k + 1}. ${clean(s)}`));
  }
  for (const n of r.nutrition) out.push('', `Nährwerte ${n.scope === 'gesamt' ? 'gesamt' : n.scope}`, clean(n.text));
  if (r.storage) out.push('', `Aufbewahrung: ${clean(r.storage)}`);
  if (r.notes.length) {
    out.push('', 'Tipps');
    for (const n of r.notes) out.push(clean(n));
  }
  return out.join('\n').trim();
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFC')
    .replace(/ß/g, 'ss')
    .replace(/[^\p{L}\p{N}]+/gu, ' ');

/**
 * Gegenprobe mit dem Originaltext: Zutaten, deren Name dort nicht vorkommt, und Mengen, die dort nicht stehen,
 * werden zur Prüfung markiert. Gibt die Anzahl der markierten Zutaten zurück.
 */
export const NOT_IN_TEXT = 'Nicht im eingefügten Text gefunden – bitte prüfen';
export function checkAgainstSource(ings: DraftIngredient[], source: string): number {
  const src = ` ${norm(source)} `;
  const nums = new Set((source.match(/\d+(?:[.,]\d+)?/g) ?? []).map((n) => n.replace(',', '.')));
  let flagged = 0;
  for (const i of ings) {
    // jedes längere Wort des Namens (mit Wortstamm) muss im Text vorkommen
    const words = norm(i.name).split(' ').filter((w) => w.length >= 3);
    const nameOk = !words.length || words.every((w) => src.includes(` ${w}`) || src.includes(w.slice(0, Math.max(4, w.length - 2))));
    const amountOk = i.amount === undefined || nums.has(String(i.amount)) || nums.has(String(i.amount).replace('.', ',')) || [...nums].some((n) => Math.abs(Number(n) - i.amount!) < 1e-6) || /[½¼¾⅓⅔]/.test(source);
    if (!nameOk || !amountOk) {
      if (!i.issues.includes(NOT_IN_TEXT)) i.issues.push(NOT_IN_TEXT);
      flagged++;
    }
  }
  return flagged;
}
