/**
 * Aufbereitung von Screenshot-Texten (v. a. Bring!-Rezepte) vor der Vorschau.
 *
 * Bring! zeigt ein Rezept oft doppelt: als Fließtext-Beschreibung (Zutaten und Zubereitung ohne Satzzeichen
 * hintereinander) und als Zutatenübersicht aus Kacheln („Hackfleisch“ / „Rindt 500g“, „Das hast du vermutlich“).
 * Hier werden beide Quellen abgeglichen: jede Zutat genau einmal, keine Addition von Mengen, abweichende Mengen
 * als gezielter Prüfhinweis, Zubereitungsschritte als eigene Sätze. Es wird nichts erfunden – nicht zuordenbare
 * Zeilen bleiben am Ende erhalten.
 */
import { matchFood, normalizeName, FOODS } from './foods';
import { hasActionVerb, lineScore } from './lineKind';

export interface StructuredText {
  text: string;
  /** false = Text war schon gegliedert (Überschriften) oder nicht als Beschreibung + Übersicht erkennbar */
  changed: boolean;
}

/** Marker in einer Zutatenzeile: andere Menge in der zweiten Quelle – wird in der Prüfansicht als Hinweis gezeigt */
export const OTHER_AMOUNT_RE = /\s*\(andere Menge in der Zutatenübersicht:\s*([^)]+)\)/i;

const NUM = String.raw`\d+(?:[.,]\d+)?\s*[–-]\s*\d+(?:[.,]\d+)?|\d+\s*[½¼¾]|\d+(?:[.,]\d+)?|[½¼¾]`;
const UNIT_MAP: [RegExp, string][] = [
  [/^(?:el|essl(?:ö|oe)ffel?n?)\.?$/i, 'EL'],
  [/^(?:tl|teel(?:ö|oe)ffel?n?)\.?$/i, 'TL'],
  [/^g(?:ramm)?$/i, 'g'],
  [/^kg$/i, 'kg'],
  [/^ml$/i, 'ml'],
  [/^l(?:iter)?$/i, 'l'],
  [/^(?:prisen?)$/i, 'Prise'],
  [/^(?:zehen?)$/i, 'Zehe'],
  [/^(?:bund)$/i, 'Bund'],
  [/^(?:dosen?)$/i, 'Dose'],
  [/^(?:packung(?:en)?|pck\.?)$/i, 'Packung'],
  [/^(?:päckchen|pkt\.?)$/i, 'Päckchen'],
  [/^(?:becher)$/i, 'Becher'],
  [/^(?:stück|stk\.?)$/i, 'Stück'],
  [/^(?:scheiben?)$/i, 'Scheibe'],
  [/^(?:tassen?)$/i, 'Tasse'],
  [/^(?:gläser|glas)$/i, 'Glas'],
  [/^(?:handvoll)$/i, 'Handvoll'],
  [/^(?:messerspitzen?)$/i, 'Messerspitze'],
  [/^(?:schuss)$/i, 'Schuss'],
];
const unitOf = (w?: string) => (w ? UNIT_MAP.find(([re]) => re.test(w))?.[1] : undefined);
const isNum = (w?: string) => !!w && new RegExp(`^(?:${NUM})$`).test(w);
const fmtNumText = (s: string) => s.replace(/\s*[–-]\s*/, '–').replace(/\s+/g, ' ');

const ING_HEAD = /^(?:zutaten|zubereitung|anleitung|so geht'?s)\b/i;
const PANTRY_HEAD = /^das hast du\b/i;
const SERVINGS = /^(\d+)\s*(?:portionen|personen|portion)\b/i;
const SPICES = /^(?:salz|pfeffer|meersalz|kräutersalz|chili|chiliflocken|muskat|muskatnuss|kreuzkümmel|curry|currypulver|oregano|thymian|majoran|zimt|kurkuma|gewürze?)$/i;
const SENTENCE_START = /^(?:Die|Der|Das|Den|Dem|Dann|Danach|Anschließend|Alles|Alle|Nun|Jetzt|Zuerst|Zunächst|Zuletzt|Zum|Zur|Inzwischen|Währenddessen|Sobald|Wenn|Mit|In|Im|Auf|Bei|Nach|Vor|Am|Kurz|Etwas|Noch)$/;

// ───────── Ähnlichkeit / Schreibfehler ─────────

const bigrams = (s: string) => {
  const m = new Map<string, number>();
  for (let i = 0; i < s.length - 1; i++) m.set(s.slice(i, i + 2), (m.get(s.slice(i, i + 2)) ?? 0) + 1);
  return m;
};
export function dice(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const A = bigrams(a);
  const B = bigrams(b);
  let hit = 0;
  for (const [k, n] of A) hit += Math.min(n, B.get(k) ?? 0);
  return (2 * hit) / Math.max(1, a.length - 1 + b.length - 1);
}

/** Wortschatz für Lesefehler: Lebensmittelnamen, Aliasse und typische Zusätze */
let VOCAB: string[] | undefined;
const vocab = () =>
  (VOCAB ??= [
    ...new Set(
      [
        ...FOODS.flatMap((f) => [f.name, ...f.aliases]).flatMap((n) => normalizeName(n).split(' ')),
        'rind', 'rinder', 'schwein', 'geflügel', 'hähnchen', 'pute', 'lamm', 'kalb', 'gemischt', 'knoblauchzehe', 'knoblauchzehen', 'paniermehl', 'semmelbrösel', 'zwiebeln', 'eier', 'paprika', 'senf',
      ].filter((w) => w.length >= 4),
    ),
  ]);

/** Offensichtlichen Lesefehler in einem Wort korrigieren („Koblauchzehe“ → „Knoblauchzehe“, „Rindt“ → „Rind“) */
export function fixWord(w: string): string {
  const core = w.replace(/[^\p{L}]/gu, '');
  if (core.length < 4 || matchFood(core)) return w;
  const low = core.toLowerCase();
  if (vocab().includes(low)) return w;
  let best: { v: string; s: number } | undefined;
  for (const v of vocab()) {
    if (Math.abs(v.length - low.length) > 2 || v[0] !== low[0]) continue;
    const s = dice(low, v);
    if (s > (best?.s ?? 0)) best = { v, s };
  }
  if (!best || best.s < 0.78) return w;
  const fixed = core[0] === core[0].toUpperCase() ? best.v.charAt(0).toUpperCase() + best.v.slice(1) : best.v;
  return w.replace(core, fixed);
}
const fixName = (s: string) => s.split(/(\s+|[()])/).map((p) => (/\p{L}{4,}/u.test(p) ? fixWord(p) : p)).join('');

/** Vergleichsschlüssel einer Zutat: Lebensmittel (außer Sammelbegriffen wie „Gewürze“), sonst Wortstamm */
const stem = (name: string) =>
  normalizeName(name.split(/\s+/).find((w) => /^\p{Lu}/u.test(w)) ?? name)
    .split(' ')[0]
    .replace(/zehen?$/, '')
    .replace(/(?:en|n|e|s)$/, '');
function sameIngredient(a: string, b: string): boolean {
  const fa = matchFood(a);
  const fb = matchFood(b);
  if (fa && fb && fa.id === fb.id && !fa.generic) return true;
  if (fa && fb && fa.id !== fb.id && !fa.generic && !fb.generic) return false;
  const sa = stem(a);
  const sb = stem(b);
  return !!sa && !!sb && (sa === sb || dice(sa, sb) >= 0.82);
}

// ───────── Zutaten ─────────

interface Item {
  amount?: string;
  unit?: string;
  words: string[];
  note?: string;
  detail?: string;
  /** Zutatenübersicht: andere Menge */
  other?: string;
}
const nameOf = (i: Item) => fixName([i.words.join(' '), i.note ? i.note.replace(/\(\s+/, '(').replace(/\s+\)/, ')') : ''].filter(Boolean).join(' ')).trim();
const amountText = (i: Item) => (i.amount ? [fmtNumText(i.amount), i.unit].filter(Boolean).join(' ') : '');
const numVal = (s?: string) => (s ? Number(fmtNumText(s).split('–').pop()!.replace(',', '.')) : undefined);

function itemLine(i: Item, spiceContext: boolean): string {
  let name = nameOf(i);
  if (i.detail && !/\(/.test(name)) name = `${name} (${fixName(i.detail)})`;
  // „Paprika“ ohne Menge neben Salz und Pfeffer: Gewürz gemeint
  if (!i.amount && spiceContext && /^paprika$/i.test(name)) name = 'Paprika (Gewürz)';
  // „1 Knoblauchzehe“ ⇒ „1 Zehe Knoblauch“ (Einheit statt Stück)
  const zehe = name.match(/^(knoblauch)zehen?\b(.*)$/i);
  if (zehe && i.amount && (!i.unit || i.unit === 'Stück')) return `${fmtNumText(i.amount)} Zehe ${zehe[1].charAt(0).toUpperCase()}${zehe[1].slice(1).toLowerCase()}${zehe[2]}${i.other ? ` (andere Menge in der Zutatenübersicht: ${i.other})` : ''}`;
  const other = i.other ? ` (andere Menge in der Zutatenübersicht: ${i.other})` : '';
  if (!i.amount) return SPICES.test(name) || /\(Gewürz\)$/.test(name) ? `${name} nach Gefühl${other}` : `${name}${other}`;
  return `${amountText(i)} ${name}${other}`;
}

/** Zutaten aus dem Fließtext: „500g Hackfleisch (Rind) 1 Ei 1 Zwiebel … Salz, Pfeffer, Paprika Paniermehl 2–3 EL (…)“ */
function parseIngredientRun(run: string): Item[] {
  const toks = run.match(new RegExp(`\\([^)]*\\)|,|${NUM}|[^\\s,()]+`, 'g')) ?? [];
  const items: Item[] = [];
  let cur: Item | undefined;
  const push = () => {
    if (cur && (cur.words.length || cur.amount)) items.push(cur);
    cur = undefined;
  };
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (isNum(t)) {
      let j = i + 1;
      const u = unitOf(toks[j]);
      if (u) j++;
      const next = toks[j];
      // Menge hinter dem Namen („Paniermehl 2–3 EL“): Name ohne Menge, danach Ende, Klammer, Komma oder neue Menge
      if (cur && cur.words.length && !cur.amount && (next === undefined || next.startsWith('(') || next === ',' || isNum(next))) {
        cur.amount = t;
        cur.unit = u;
      } else {
        push();
        cur = { amount: t, unit: u, words: [] };
      }
      i = j - 1;
    } else if (t === ',') push();
    else if (t.startsWith('(')) {
      const target = cur ?? items[items.length - 1];
      if (target) target.note = target.note ? `${target.note} ${t}` : t;
    } else if (!cur) cur = { words: [t] };
    else if (!cur.words.length) cur.words.push(t);
    else if (/^\p{Lu}/u.test(t) && cur.words.some((w) => /^\p{Lu}/u.test(w)) && matchFood(cur.words.join(' ')) && (matchFood(t) || matchFood(fixWord(t)))) {
      // „Senf Salz“: zwei Lebensmittel hintereinander ⇒ zwei Zutaten
      push();
      cur = { words: [t] };
    } else cur.words.push(t);
  }
  push();
  return items.filter((i) => i.words.length);
}

/** Zubereitung aus dem Fließtext in Sätze teilen – an Satzzeichen und an typischen Satzanfängen („Die …“, „Dann …“) */
function splitSentences(run: string): string[] {
  const clean = run.replace(/\(\s+/g, '(').replace(/\s+\)/g, ')').replace(/\s+/g, ' ').trim();
  const out: string[] = [];
  let cur: string[] = [];
  let depth = 0;
  for (const w of clean.split(' ')) {
    const prev = cur[cur.length - 1];
    const startsNew = depth === 0 && cur.length >= 3 && SENTENCE_START.test(w) && !!prev && !/[,(]$/.test(prev) && !/^(?:und|oder|in|im|mit|auf|bei|zu|von|so)$/i.test(prev);
    if (startsNew || (prev && /[.!?]$/.test(prev) && /^\p{Lu}/u.test(w) && depth === 0)) {
      out.push(cur.join(' '));
      cur = [];
    }
    cur.push(w);
    depth += (w.match(/\(/g) ?? []).length - (w.match(/\)/g) ?? []).length;
    if (depth < 0) depth = 0;
  }
  if (cur.length) out.push(cur.join(' '));
  return out.map((s) => {
    const t = s.replace(/\.{3}$/, '…').trim();
    return /[.!?…]$/.test(t) ? t : `${t}.`;
  });
}

/** Beginn der Zubereitung im Fließtext: erster Satzteil mit Handlung (Großbuchstabe oder Menge davor) */
function stepStart(words: string[]): number {
  let depth = 0;
  const cands: number[] = [];
  words.forEach((w, i) => {
    if (depth === 0 && /^\p{Lu}/u.test(w)) cands.push(i);
    depth += (w.match(/\(/g) ?? []).length - (w.match(/\)/g) ?? []).length;
    if (depth < 0) depth = 0;
  });
  for (const i of cands) {
    // Satzteil bis zum nächsten typischen Satzanfang
    let j = i + 1;
    while (j < words.length && !SENTENCE_START.test(words[j])) j++;
    const clause = words.slice(i, j).join(' ');
    if (hasActionVerb(clause) && lineScore(clause.replace(/\([^)]*\)/g, '')) > 0) return i;
  }
  return -1;
}

// ───────── Zutatenübersicht (Kacheln) ─────────

const TILE_AMOUNT = new RegExp(`^(?:(\\p{L}[\\p{L}.\\- ]{0,30}?)\\s+)?(${NUM})\\s*([\\p{L}.]+)?$`, 'u');
function parseTiles(lines: string[]): Item[] {
  const items: Item[] = [];
  for (const l of lines) {
    if (PANTRY_HEAD.test(l)) continue;
    const m = l.match(TILE_AMOUNT);
    const last = items[items.length - 1];
    if (m && (m[3] === undefined || unitOf(m[3])) && last && !last.amount) {
      last.amount = m[2];
      last.unit = unitOf(m[3]);
      // Zusatz wie „Rindt“ behalten, Großbuchstabenreste der Illustration („SUREV“) nicht
      const detail = m[1]?.split(/\s+/).filter((w) => !/^\p{Lu}{3,}$/u.test(w)).join(' ');
      if (detail && !unitOf(detail)) last.detail = detail;
      continue;
    }
    // Menge ohne zugehörigen Namen (Rest einer Illustration) ergibt keine Zutat
    if (/^[\d½¼¾]+$/.test(l)) continue;
    items.push({ words: l.split(/\s+/) });
  }
  return items;
}

// ───────── Zusammenführen ─────────

/**
 * Screenshot-Text gliedern. Erkennt eine Beschreibung (lange Zeilen ohne Überschriften) mit Zutaten und
 * Zubereitung sowie eine Zutatenübersicht (kurze Zeilen) und erzeugt daraus einen geordneten Rezepttext.
 */
export function structureScreenshotText(input: string): StructuredText {
  const lines = input.split('\n').map((l) => l.trim()).filter(Boolean);
  if (lines.some((l) => ING_HEAD.test(l))) return { text: input, changed: false };
  const wordCount = (l: string) => l.split(/\s+/).length;
  const idxLong = lines.map((l, i) => (wordCount(l) >= 4 && !PANTRY_HEAD.test(l) && !SERVINGS.test(l) && !TILE_AMOUNT.test(l) ? i : -1)).filter((i) => i >= 0);
  // Beschreibung: mindestens zwei längere Zeilen oder eine ausführliche
  if (!idxLong.length || (idxLong.length < 2 && wordCount(lines[idxLong[0]]) < 8)) return { text: input, changed: false };
  const d0 = idxLong[0];
  // Beschreibung endet vor der Portionsangabe (Bedienelement darunter) bzw. der Zutatenübersicht
  const stop = lines.findIndex((l, i) => i > d0 && (SERVINGS.test(l) || PANTRY_HEAD.test(l)));
  const inDesc = idxLong.filter((i) => stop < 0 || i < stop);
  let d1 = inDesc[inDesc.length - 1];
  // umbrochenes Satzende („brutzeln...“) klein geschrieben direkt darunter gehört noch dazu
  while (d1 + 1 < lines.length && /^\p{Ll}/u.test(lines[d1 + 1]) && !SERVINGS.test(lines[d1 + 1])) d1++;
  // kurze Zeilen innerhalb der Beschreibung (umbrochene Wörter wie „Koblauchzehe“) gehören dazu
  const desc = lines.slice(d0, d1 + 1).filter((l) => !SERVINGS.test(l));
  const before = lines.slice(0, d0);
  const after = lines.slice(d1 + 1);
  let servings: string | undefined;
  const other: string[] = [];
  let title: string | undefined;
  for (const l of [...before, ...after]) {
    const s = l.match(SERVINGS);
    if (s) servings ??= `${s[1]} Portionen`;
  }
  for (const l of lines.slice(d0, d1 + 1)) {
    const s = l.match(SERVINGS);
    if (s) servings ??= `${s[1]} Portionen`;
  }
  const beforeRest = before.filter((l) => !SERVINGS.test(l));
  title = beforeRest.length ? beforeRest[beforeRest.length - 1] : undefined;
  other.push(...beforeRest.slice(0, -1));
  const tileLines = after.filter((l) => !SERVINGS.test(l));

  // Beschreibung: Zeilenumbrüche der Erkennung aufheben, zusammengeschriebene Mengen trennen
  const joined = desc
    .join(' ')
    .replace(/(\d)(?=\p{L})/gu, '$1 ')
    .replace(/(\p{Ll})(?=\d)/gu, '$1 ')
    .replace(/(\d)\s*-\s*(\d)/g, '$1–$2')
    .replace(/\s+/g, ' ')
    .trim();
  const words = joined.split(' ');
  const si = stepStart(words);
  const ingRun = si >= 0 ? words.slice(0, si).join(' ') : joined;
  const stepRun = si >= 0 ? words.slice(si).join(' ') : '';
  const descItems = parseIngredientRun(ingRun);
  const tiles = parseTiles(tileLines);
  if (descItems.length < 2 && tiles.length < 2) return { text: input, changed: false };

  // Abgleich: Zutatenübersicht ergänzt die Beschreibung, keine Dubletten, keine Addition
  const merged: Item[] = descItems.map((i) => ({ ...i }));
  for (const t of tiles) {
    const tName = nameOf(t);
    const hit = merged.find((m) => sameIngredient(nameOf(m), tName));
    if (!hit) {
      merged.push(t);
      continue;
    }
    if (!hit.amount && t.amount) {
      hit.amount = t.amount;
      hit.unit = t.unit;
      if (t.detail && !hit.note) hit.detail = t.detail;
    } else if (hit.amount && t.amount) {
      const same = numVal(hit.amount) === numVal(t.amount) && (!hit.unit || !t.unit || hit.unit === t.unit || hit.unit === 'Stück' || t.unit === 'Stück' || /zehe/i.test(nameOf(hit) + t.unit));
      if (!same) hit.other = amountText(t);
    }
  }
  const spiceCtx = (i: number) => [merged[i - 1], merged[i + 1]].some((n) => n && !n.amount && SPICES.test(nameOf(n)));
  const ingLines = merged.map((m, i) => itemLine(m, spiceCtx(i)));
  const steps = stepRun ? splitSentences(stepRun) : [];

  const out = [title, servings, '', 'Zutaten', ...ingLines, ...(steps.length ? ['', 'Zubereitung', ...steps.map((s, i) => `${i + 1}. ${s}`)] : []), ...(other.length ? ['', ...other] : [])];
  return { text: out.filter((l, i) => l !== undefined && !(l === '' && out[i - 1] === '')).join('\n').trim(), changed: true };
}
