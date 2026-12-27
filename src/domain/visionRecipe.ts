import type { ScanPage } from './recipeScan';

/**
 * Ergebnis der KI-Bilderkennung (tools/vision-worker) – das Modell liest das Bild selbst, nicht einen OCR-Text.
 * Es wird hier in den üblichen Rezepttext übersetzt und durchläuft danach dieselbe Kette wie jede andere Quelle
 * (Einheiten, Zutatenabgleich, Nährwerte, Prüfhinweise) – so bleibt die Verarbeitung überall gleich.
 */
export interface VisionIngredient {
  amount: string | null;
  unit: string | null;
  name: string;
  note: string | null;
  unsure: boolean;
  original: string;
}
export interface VisionRecipe {
  legible: boolean;
  title: string | null;
  servings: string | null;
  ingredients: VisionIngredient[];
  steps: { text: string; unsure: boolean }[];
  info: string[];
  notes: string[];
  unreadable: string[];
  transcription: string;
}

const clean = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();

/** Einheit wie im übrigen Import schreiben („nach Gefühl“ ⇒ eigene Zeile „Salz nach Gefühl“) */
function ingredientLine(i: VisionIngredient): string {
  const name = clean(i.name);
  const unit = clean(i.unit);
  const amount = clean(i.amount);
  const note = clean(i.note);
  if (/^nach (?:gefühl|geschmack|belieben)$/i.test(unit) || (!amount && /nach (gefühl|geschmack|belieben)/i.test(unit))) return `${name} nach Gefühl${note ? `, ${note}` : ''}`;
  return [amount, unit, name].filter(Boolean).join(' ') + (note ? `, ${note}` : '');
}

/** Wörter, die als „unsicher gelesen“ markiert werden (Zutatennamen und Titelwörter) */
function unsureWordsOf(v: VisionRecipe): string[] {
  const words = v.ingredients.filter((i) => i.unsure).flatMap((i) => clean(i.name).split(' '));
  for (const u of v.unreadable) words.push(...clean(u).split(' '));
  return words.filter((w) => w.length >= 3);
}

/** KI-Ergebnis ⇒ Seite für die gemeinsame Aufbereitung (scanToDraft / Import-Text) */
export function visionToPage(v: VisionRecipe): ScanPage {
  if (!v.legible && !v.ingredients.length && !v.steps.length) return { text: '', raw: clean(v.transcription) ? v.transcription.trim() : '', quality: { conf: 0, lines: 0, dropped: 0, letters: 0 } };
  const lines: string[] = [];
  if (clean(v.title)) lines.push(clean(v.title));
  if (clean(v.servings)) lines.push(/^(für|ergibt)\b/i.test(clean(v.servings)) ? clean(v.servings) : `Für ${clean(v.servings)}`);
  for (const i of v.info) if (clean(i)) lines.push(clean(i));
  if (v.ingredients.length) {
    lines.push('Zutaten');
    for (const i of v.ingredients) if (clean(i.name)) lines.push(ingredientLine(i));
  }
  if (v.steps.length) {
    lines.push('Zubereitung');
    v.steps.forEach((s, n) => clean(s.text) && lines.push(`${n + 1}. ${clean(s.text)}`));
  }
  for (const n of v.notes) if (clean(n)) lines.push(/^(serviervorschlag|tipp|hinweis|anrichten)\b/i.test(clean(n)) ? clean(n) : `Tipp: ${clean(n)}`);
  const text = lines.join('\n');
  const letters = (text.match(/\p{L}/gu) ?? []).length;
  const unsure = unsureWordsOf(v);
  return {
    text,
    raw: clean(v.transcription) ? v.transcription.trim() : text,
    // KI-Lesung: Sicherheit kommt je Angabe (unsure), nicht als Mittelwert
    quality: { conf: unsure.length ? 75 : 92, lines: lines.length, dropped: 0, letters },
    unsure,
  };
}
