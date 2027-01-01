/**
 * Kostenloser Mahlzeitenimport: Das Foto wird extern (z. B. in ChatGPT) analysiert, die Antwort als Text eingefügt.
 * Regelbasiert, ohne KI-Schnittstelle: Zeilen „Lebensmittel | Menge in g | gegart/roh | Zubereitung | Sicherheit“
 * – auch als Markdown-Tabelle, in Codeblöcken, mit Aufzählungszeichen, Kommazahlen oder freier Form
 * („Lachsfilet, gebraten – ca. 150 g“). Rückfragen werden als Fragen erkannt, nie als Lebensmittel.
 */
import { uid } from './dates';
import { FOOD_BY_ID } from './foods';
import { Confidence, foodFor, MealItem, MealRole } from './mealPhoto';

/** Anweisung zum Kopieren (Format passt zu parseMealText) */
export const CHATGPT_PROMPT = `Analysiere das Foto meiner Mahlzeit für mein Ernährungstagebuch.

Nenne jeden erkennbaren Bestandteil einzeln, nicht nur den Namen des Gerichts.
Zusammengesetzte Gerichte (Bowl, Curry, Auflauf) zerlegst du in ihre sichtbaren Hauptzutaten.

Antworte nur mit dieser Liste, eine Zeile pro Lebensmittel:

Lebensmittel | Menge in g | gegart oder roh | Zubereitung | sicher/wahrscheinlich/unsicher

Regeln:

* Menge = essbarer Anteil, so wie er auf dem Teller liegt (gegart, ohne Knochen und Schale). Orientiere dich an Tellergröße (ca. 26–28 cm) und Besteck.
* Übliche deutsche Namen ohne Marken (z. B. „Lachsfilet“, „Kartoffeln“, „Brokkoli“).
* Nicht sichtbare Zutaten (Bratöl, Butter, Sahne, Zucker) nur, wenn sie wahrscheinlich sind, mit dem Zusatz „(nicht sichtbar)“ und vorsichtiger Menge.
* Keine Nährwerte, keine Bewertung, keine Ratschläge.
* Stelle danach höchstens zwei kurze Rückfragen, falls etwas Wichtiges unklar ist (z. B. „Wurde der Lachs mit Öl gebraten?“).
* Ist keine Mahlzeit erkennbar, schreibe nur: „Keine Mahlzeit erkannt“.`;

export const CHATGPT_URL = 'https://chatgpt.com/';

export interface MealImport {
  items: MealItem[];
  questions: string[];
  /** Keine Mahlzeit erkannt (laut Antwort) */
  noMeal: boolean;
  /** Zeilen, die wie ein Lebensmittel aussehen, aber keine Menge haben – werden angezeigt, nicht geraten */
  skipped: string[];
}

const HIDDEN_RE = /\(?\s*nicht\s+sichtbar\s*\)?|\(?\s*unsichtbar\s*\)?/iu;
const NUM = String.raw`\d+(?:[.,]\d+)?`;
const GRAMS_CELL_RE = new RegExp(String.raw`^(?:ca\.?|etwa|circa|~|≈)?\s*(${NUM})(?:\s*(?:–|-|bis)\s*(${NUM}))?\s*(?:g|gr|gramm)?\.?$`, 'iu');
const GRAMS_FREE_RE = new RegExp(String.raw`(?:ca\.?|etwa|circa|~|≈)?\s*(${NUM})(?:\s*(?:–|-|bis)\s*(${NUM}))?\s*(?:g|gr|gramm)\b\.?`, 'iu');
const PREP_WORDS = /\b(roh|gekocht|gedünstet|gebraten|gebacken|gegrillt|frittiert|geröstet|gedämpft|geschmort|püriert|überbacken|paniert)\b/iu;
const HEADER_RE = /^(lebensmittel|zutat|bestandteil)\b/iu;
const num = (s: string) => Number(s.replace(',', '.'));

const confidenceOf = (s?: string): Confidence | undefined => {
  const t = (s ?? '').toLowerCase();
  if (/unsicher|niedrig|gering/.test(t)) return 'niedrig';
  if (/wahrscheinlich|mittel|vermutlich/.test(t)) return 'mittel';
  if (/sicher|hoch|eindeutig/.test(t)) return 'hoch';
  return undefined;
};
const stateOf = (s?: string): boolean | undefined => {
  const t = (s ?? '').toLowerCase();
  if (/\broh\b|ungekocht|ungegart/.test(t)) return false;
  if (/gegart|gekocht|zubereitet|gebraten|gebacken/.test(t)) return true;
  return undefined;
};
const gramsOf = (s: string, re: RegExp): number | undefined => {
  const m = s.trim().match(re);
  if (!m) return undefined;
  const a = num(m[1]);
  const b = m[2] ? num(m[2]) : undefined;
  const g = b !== undefined && b > a ? (a + b) / 2 : a;
  return g > 0 && g < 5000 ? Math.round(g) : undefined;
};
const cleanName = (s: string) =>
  s
    .replace(HIDDEN_RE, ' ')
    .replace(/\*\*|__|`/g, '')
    .replace(/^[\s:–-]+|[\s:,;–-]+$/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

function roleOf(foodId: string | undefined, hidden: boolean): MealRole {
  const f = foodId ? FOOD_BY_ID[foodId] : undefined;
  if (f?.kind === 'fat') return 'fett';
  if (f?.kind === 'veg' || f?.kind === 'legume') return 'gemuese';
  if (f?.kind === 'fruit') return 'obst';
  return hidden ? 'fett' : 'sonstiges';
}

function item(name: string, grams: number, cooked: boolean, prep: string | undefined, conf: Confidence | undefined, hidden: boolean): MealItem {
  const f = foodFor(name, cooked);
  return {
    id: uid('mi'),
    name,
    foodId: f?.id,
    grams,
    cooked,
    preparation: prep,
    role: roleOf(f?.id, hidden),
    visible: !hidden,
    confidence: conf ?? (hidden ? 'niedrig' : 'mittel'),
    source: 'note',
    // nicht sichtbare Zutaten: erst nach Bestätigung mitrechnen
    pending: hidden ? true : undefined,
  };
}

/** ChatGPT-Antwort (oder ähnlichen Text) in Bestandteile zerlegen */
export function parseMealText(text: string): MealImport {
  const items: MealItem[] = [];
  const questions: string[] = [];
  const skipped: string[] = [];
  const lines = text
    .replace(/\r/g, '')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !/^```/.test(l) && !/^\|?\s*:?-{2,}/.test(l));
  const noMeal = /keine\s+mahlzeit\s+erkannt/i.test(text) && !lines.some((l) => l.includes('|') && /\d/.test(l));
  for (const raw of lines) {
    // Aufzählungszeichen, Nummerierung, Markdown-Hervorhebung
    const line = raw.replace(/^(?:[-*•·–]|\d+[.)])\s+/, '').replace(/\*\*/g, '').trim();
    if (!line) continue;
    if (/\?\s*$/.test(line)) {
      questions.push(line.replace(/^(?:rückfragen?|fragen?)\s*:\s*/i, ''));
      continue;
    }
    if (line.includes('|')) {
      const cells = line.split('|').map((c) => c.trim());
      if (cells[0] === '') cells.shift();
      if (cells.length && cells[cells.length - 1] === '') cells.pop();
      if (!cells.length || HEADER_RE.test(cells[0]) && /menge/i.test(cells[1] ?? '')) continue;
      const hidden = cells.some((c) => HIDDEN_RE.test(c));
      const name = cleanName(cells[0]);
      const grams = cells[1] !== undefined ? gramsOf(cells[1], GRAMS_CELL_RE) ?? gramsOf(cells[1], GRAMS_FREE_RE) : undefined;
      if (!name || /keine\s+mahlzeit/i.test(name)) continue;
      if (!grams) {
        skipped.push(name);
        continue;
      }
      const stateCell = stateOf(cells[2]);
      const prepRaw = (cells[3] ?? '').replace(/^[–—-]+$/, '').trim();
      const prep = prepRaw || (cells[2] && PREP_WORDS.test(cells[2]) && !/^(gegart|roh)$/i.test(cells[2]) ? cells[2] : undefined);
      const cooked = stateCell ?? (prep ? !/^roh$/i.test(prep) : !hidden);
      items.push(item(name, grams, cooked, prep || undefined, confidenceOf(cells[4]) ?? confidenceOf(cells.slice(2).join(' ')), hidden));
      continue;
    }
    // freie Form: „Lachsfilet, gebraten – ca. 150 g (sicher)“ oder „150 g Lachsfilet“
    const grams = gramsOf(line, GRAMS_FREE_RE);
    if (!grams) continue;
    const hidden = HIDDEN_RE.test(line);
    const conf = confidenceOf((line.match(/\(([^)]*)\)\s*$/) ?? [])[1]);
    const prep = line.match(PREP_WORDS)?.[1]?.toLowerCase();
    const name = cleanName(
      line
        .replace(GRAMS_FREE_RE, ' ')
        .replace(/\((?:sicher|wahrscheinlich|unsicher)[^)]*\)/giu, ' ')
        .replace(PREP_WORDS, ' ')
        .replace(/\b(gegart|roh)\b/giu, ' ')
        .replace(/[,;:–—-]+\s*$/u, '')
        .replace(/[,;]/g, ' '),
    );
    if (!name) continue;
    const st = stateOf(line);
    items.push(item(name, grams, st ?? (prep ? prep !== 'roh' : !hidden), prep, conf, hidden));
  }
  return { items, questions: questions.slice(0, 5), noMeal: noMeal && !items.length, skipped };
}
