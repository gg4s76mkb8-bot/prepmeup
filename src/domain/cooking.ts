/**
 * Geführter Kochmodus „Jetzt kochen“: Schritte mit Überschrift, den dafür benötigten Zutaten (mit Teilmengen) und Timern.
 *
 * Die Zuordnung Zutat → Schritt wird aus dem Text erkannt (Namen, Wortformen, zusammengesetzte Wörter, Zutatengruppen).
 * Teilmengen werden nur gezeigt, wenn sie eindeutig im Rezept stehen („100 g Zucker unterrühren“, „die Hälfte der Milch“).
 * Sonst steht „Ein Teil der 250 g Mehl“ bzw. „Rest“ – Prepmeup erfindet keine Mengen.
 * Von Hand korrigierte Zuordnungen stehen im Rezept (Recipe.stepIngredients) und haben Vorrang.
 */
import { FOOD_BY_ID } from './foods';
import type { Ingredient, Recipe } from './types';
import { fmtAmount, noFixedAmount } from './units';

export type CookItemKind = 'full' | 'part' | 'unclear' | 'rest' | 'ref' | 'taste';

export interface CookItem {
  /** Zutat (ID wie im Rezept) */
  id: string;
  name: string;
  note?: string;
  group?: string;
  /** „250 g“, „Ein Teil“, „Rest“, „Nach Gefühl“ oder leer (nur Stückname) */
  amount: string;
  /** Zusatz in gedämpfter Schrift: „von 500 ml“, „Hälfte von 500 ml“, „aus Schritt 2“ */
  detail?: string;
  kind: CookItemKind;
}

export interface CookTimerSpec {
  /** stabil je Schritt: „3-0“ */
  key: string;
  label: string;
  /** Vorschlag in Minuten (bei Spannen der kleinere Wert) */
  minutes: number;
  /** auswählbare Zeiten bei Spannen („20–25 Minuten“ ⇒ [20, 25]) */
  options: number[];
}

export interface CookStep {
  index: number;
  title: string;
  /** vollständige Anweisung (ohne vorangestellte Überschrift „Teig: …“) */
  text: string;
  items: CookItem[];
  timers: CookTimerSpec[];
}

// ── Wörter vergleichen ──────────────────────────────────────────────────────

const norm = (s: string) => s.toLowerCase().replace(/ß/g, 'ss').normalize('NFC');
const words = (s: string) => norm(s).split(/[^\p{L}]+/u).filter(Boolean);
const SUFFIX = ['innen', 'ern', 'en', 'er', 'es', 'e', 'n', 's'];
const stem = (w: string) => {
  for (const s of SUFFIX) if (w.endsWith(s) && w.length - s.length >= 2) return w.slice(0, -s.length);
  return w;
};
/** Wortformen: „Eier“ ~ „Ei“, „Zuckers“ ~ „Zucker“, „Kartoffeln“ ~ „Kartoffel“ */
const same = (a: string, b: string) => a === b || stem(a) === stem(b) || stem(a) === b || a === stem(b);
/** zusammengesetzte Zutat enthält das Wort aus dem Schritt: „Weizenmehl“ ⊃ „Mehl“, „Speiseöl“ ⊃ „Öl“ */
const compound = (key: string, t: string) =>
  key !== t && ((t.length >= 4 && (key.endsWith(t) || key.endsWith(stem(t)))) || (t === 'öl' && key.endsWith('öl')) || (key.length >= 4 && t.length > key.length + 2 && t.startsWith(key)));

const STOP = new Set(['für', 'den', 'die', 'das', 'dem', 'der', 'zutaten', 'zum', 'zur', 'und', 'mit', 'oder', 'ca', 'etwa', 'nach', 'gefühl', 'geschmack', 'belieben', 'frisch', 'frische', 'frischer', 'frisches', 'tk', 'bio']);

/** Suchwörter einer Zutat: Hauptwörter des Namens, Name und Synonyme des erkannten Lebensmittels */
function keysOf(i: Ingredient): string[] {
  const k = keySets(i);
  return [...new Set([...k.name, ...k.alias])];
}
function keySets(i: Ingredient): { name: string[]; alias: string[] } {
  const raw = i.name.replace(/\(.*?\)/g, ' ').trim();
  const parts = raw.split(/[^\p{L}]+/u).filter(Boolean);
  // Großgeschriebene Wörter sind Hauptwörter; ein vorangestelltes Eigenschaftswort („Rote Linsen“, „Feinkörniger Zucker“) fällt weg
  let nouns = parts.filter((w) => /^\p{Lu}/u.test(w));
  if (nouns.length > 1 && /(?:er|es|en|e)$/.test(nouns[0]) && parts[0] === nouns[0]) nouns = nouns.slice(1);
  const base = (nouns.length ? nouns : parts.filter((w) => w.length >= 3)).map(norm);
  const food = i.foodId ? FOOD_BY_ID[i.foodId] : undefined;
  const extra = food ? [food.name, ...food.aliases].filter((a) => !/\s/.test(a.trim())).map(norm) : [];
  const ok = (w: string) => w.length >= 2 && !STOP.has(w);
  const name = [...new Set(base)].filter(ok);
  return { name, alias: [...new Set(extra)].filter((w) => ok(w) && !name.includes(w)) };
}

/** Schlüsselwörter einer Zutatengruppe: „Für die Quarkfüllung“ ⇒ quarkfüllung, quark, füllung */
const GROUP_HEADS = ['füllung', 'teig', 'belag', 'creme', 'masse', 'guss', 'boden', 'topping', 'streusel', 'sauce', 'soße', 'dressing', 'marinade', 'glasur', 'baiser', 'decke'];
function groupKeys(g: string): string[] {
  const out: string[] = [];
  for (const w of words(g)) {
    if (STOP.has(w) || w.length < 3) continue;
    out.push(w);
    for (const h of GROUP_HEADS) if (w.endsWith(h) && w.length - h.length >= 4) out.push(w.slice(0, -h.length), h);
  }
  return out;
}
/** Hauptwort der Gruppe für Überschriften: „Für den Knetteig“ ⇒ „Knetteig“ */
export const groupNoun = (g: string) => {
  const w = g.replace(/^(?:zutaten\s+)?für\s+(?:den|die|das|einen|eine)?\s*/i, '').replace(/[:.]$/, '').trim();
  return w ? w.charAt(0).toUpperCase() + w.slice(1) : g;
};

// ── Teilmengen im Text ──────────────────────────────────────────────────────

const ADD_FRACTION: [RegExp, number, string][] = [
  [/(?:zwei|2)\s*drittel/, 2 / 3, 'Zwei Drittel'],
  [/(?:drei|3)\s*viertel/, 3 / 4, 'Drei Viertel'],
  [/hälfte|halbe[nmrs]?\b/, 1 / 2, 'Hälfte'],
  [/(?:ein|1)\s*drittel|drittel/, 1 / 3, 'Ein Drittel'],
  [/(?:ein|1)\s*viertel|viertel/, 1 / 4, 'Ein Viertel'],
];
const REST_RE = /(?<!\p{L})(?:rest|restlichen?|restliche[rs]?|übrigen?|übrige[rs]?|verbliebenen?)(?!\p{L})/u;
const PART_RE = /(?<!\p{L})(?:einen?\s+teil|etwas\s+(?:von\s+)?(?:der|dem|des)|ein\s+wenig|einige[ns]?|ein\s+paar)(?!\p{L})/u;
const UNIT_WORD: Record<string, string> = { g: 'g', gramm: 'g', kg: 'kg', ml: 'ml', l: 'l', liter: 'l', el: 'EL', tl: 'TL', prise: 'Prise', prisen: 'Prise', stück: 'Stück', stk: 'Stück', dose: 'Dose', päckchen: 'Päckchen', becher: 'Becher' };

interface Share {
  kind: 'amount' | 'fraction' | 'rest' | 'part';
  amount?: number;
  unit?: string;
  fraction?: number;
  label?: string;
}

/** Hinweis auf eine Teilmenge direkt vor dem Zutatenwort („100 g Zucker“, „die Hälfte der Milch“, „restliches Mehl“) */
function shareBefore(text: string, at: number): Share | undefined {
  const before = text.slice(Math.max(0, at - 42), at);
  const m = before.match(/(\d+(?:[.,]\d+)?|½|¼|¾)\s*(g|gramm|kg|ml|l|liter|el|tl|prisen?|stück|stk|dose|päckchen|becher)?\.?\s+(?:[\p{L}-]+\s+){0,2}$/u);
  if (m && !/\b(?:in|auf|bei|von)\s+\S+\s*$/.test(before.slice(0, m.index))) {
    const n = m[1] === '½' ? 0.5 : m[1] === '¼' ? 0.25 : m[1] === '¾' ? 0.75 : Number(m[1].replace(',', '.'));
    if (n > 0 && !(/^\d+$/.test(m[1]) && !m[2] && n > 20)) return { kind: 'amount', amount: n, unit: m[2] ? UNIT_WORD[m[2]] : undefined };
  }
  const near = before.slice(-28);
  for (const [re, f, label] of ADD_FRACTION) if (re.test(near)) return { kind: 'fraction', fraction: f, label };
  if (REST_RE.test(near)) return { kind: 'rest' };
  if (PART_RE.test(near)) return { kind: 'part' };
  return undefined;
}

// ── Überschriften ───────────────────────────────────────────────────────────

const TITLE_RULES: [RegExp, (main: string, grp?: string, teig?: boolean) => string][] = [
  [/vorheiz/, () => 'Ofen vorheizen'],
  [/ausroll|auswell/, (_m, _g, teig) => (teig ? 'Teig ausrollen' : 'Ausrollen')],
  [/\bsteif\s+schlag|aufschlag/, (m, g) => (g ? `${g} zubereiten` : `${m || 'Masse'} aufschlagen`)],
  [/misch|verrühr|rühr|knet|verquirl|vermeng|verkneten/, (m, g, teig) => (g ? `${g} zubereiten` : teig ? 'Teig zubereiten' : m ? `${m} vermengen` : 'Zutaten vermengen')],
  [/schäl|schneid|würfel|hack|reib|putz|wasch|halbier|viertel|zupf|raspel/, (m) => (m ? `${m} vorbereiten` : 'Zutaten vorbereiten')],
  [/anbrat|anschwitz|brat|röst/, (m) => (m ? `${m} anbraten` : 'Anbraten')],
  [/köchel|aufkoch|koch|gar(?:en|t)\b|dünst|schmor|simmer/, (m) => (m ? `${m} kochen` : 'Kochen')],
  [/backen|überbacken/, () => 'Backen'],
  [/abkühl|auskühl|kalt stellen|kühlen/, () => 'Abkühlen lassen'],
  [/ruhen|gehen lassen|quellen|ziehen lassen/, () => 'Ruhen lassen'],
  [/servier|anricht|garnier|bestreu/, () => 'Anrichten'],
  [/füll|einschicht|verteil|schicht/, (m) => (m ? `${m} einfüllen` : 'Einfüllen')],
];

function titleOf(text: string, items: CookItem[], groups: Map<string, number>): string {
  const t = norm(text);
  // Hauptgruppe dieses Schrittes (wenn die Zutaten überwiegend aus einer Gruppe kommen)
  let grp: string | undefined;
  const counts = new Map<string, number>();
  for (const i of items) if (i.group && i.kind !== 'ref') counts.set(i.group, (counts.get(i.group) ?? 0) + 1);
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
  if (top && top[1] >= Math.max(1, items.filter((i) => i.kind !== 'ref').length / 2)) grp = groupNoun(top[0]);
  else for (const g of groups.keys()) if (groupKeys(g).some((k) => k.length >= 5 && t.includes(k))) grp = groupNoun(g);
  const first = items.find((i) => i.kind !== 'ref' && i.kind !== 'taste');
  const main = first ? (keysOf({ id: '', name: first.name, unit: 'g' })[0] ?? '').replace(/^\p{L}/u, (c) => c.toUpperCase()) : '';
  const mainName = first ? first.name.replace(/\(.*?\)/g, '').trim().split(/\s+/).filter((w) => /^\p{Lu}/u.test(w)).pop() ?? main : '';
  let best: { at: number; title: string } | undefined;
  for (const [re, f] of TITLE_RULES) {
    const m = t.match(re);
    if (m && m.index !== undefined && (!best || m.index < best.at)) best = { at: m.index, title: f(mainName || main, grp, /teig/.test(t) || items.some((i) => /mehl$/i.test(norm(i.name)) && i.kind !== 'ref')) };
  }
  return best?.title ?? '';
}

// ── Timer ───────────────────────────────────────────────────────────────────

const DUR = /(\d+(?:[.,]\d+)?)(?:\s*(?:–|-|bis)\s*(\d+(?:[.,]\d+)?))?\s*(sekunden|sek\.?|minuten|min\.?|stunden|std\.?|h)(?![\p{L}])/giu;
const TIMER_LABEL: [RegExp, string][] = [
  [/weiterback|backen|überback|back/, 'Backen'],
  [/köchel|simmer|aufkoch|koch/, 'Kochen'],
  [/gar(?:en|t)\b|dünst|schmor|dämpf/, 'Garen'],
  [/anbrat|brat|röst/, 'Braten'],
  [/gehen lassen|geh(?:en)?\b/, 'Gehen lassen'],
  [/ruhen/, 'Ruhen lassen'],
  [/ziehen/, 'Ziehen lassen'],
  [/quellen/, 'Quellen lassen'],
  [/abkühl|auskühl|kühl/, 'Kühlen'],
  [/marinier/, 'Marinieren'],
  [/schlag|rühr|knet|mix/, 'Rühren'],
];

/** Zeitangaben eines Schrittes als Timer-Vorschläge („45 Minuten backen“, „20–25 Min. köcheln“, „1 Std. gehen lassen“) */
export function stepTimers(text: string, index = 0): CookTimerSpec[] {
  const out: CookTimerSpec[] = [];
  // Sätze trennen – nicht nach Abkürzungen („1 Std. gehen lassen“)
  const sentences = text.split(/(?<=[.!?])(?<!\b(?:Std|Min|Sek|ca|bzw|evtl|Pkt|Msp)\.)\s+(?=\p{Lu})/u);
  for (const s of sentences) {
    for (const m of s.matchAll(DUR)) {
      const u = m[3].toLowerCase();
      const f = /^(?:std|stunden|h)/.test(u) ? 60 : /^sek/.test(u) ? 1 / 60 : 1;
      const a = Number(m[1].replace(',', '.')) * f;
      const b = m[2] ? Number(m[2].replace(',', '.')) * f : undefined;
      if (!(a > 0) || a > 24 * 60) continue;
      const opts = b && b > a ? [a, b] : [a];
      const label = TIMER_LABEL.find(([re]) => re.test(norm(s)))?.[1] ?? 'Timer';
      out.push({ key: `${index}-${out.length}`, label, minutes: opts[0], options: opts.map((x) => Math.round(x * 100) / 100) });
    }
  }
  return out;
}

// ── Schritte aufbauen ───────────────────────────────────────────────────────

/** „Teig: Mehl und Zucker verrühren.“ ⇒ Überschrift „Teig“ */
function splitLabel(text: string): { label?: string; body: string } {
  const m = text.match(/^\s*([\p{L}][\p{L} /&-]{1,40}?)\s*:\s+(.+)$/su);
  if (m && m[1].split(/\s+/).length <= 4) return { label: m[1].trim(), body: m[2].trim() };
  return { body: text.trim() };
}

interface Mention {
  step: number;
  share?: Share;
}

/** Zutat in diesem Schritt neu hinzugefügt (statt nur erwähnt)? */
const ADD_VERB = /(?:hinzu|dazu|zu)(?:geben|fügen)|unterrühr|einrühr|unterheb|unterzieh|untermisch|einstreu|bestreu|beträufel|darüber|hineingeb|einlegen|würzen|abschmecken|einarbeit|unterkneten/;

/**
 * Zutaten den Schritten zuordnen. `ings` sind die angezeigten Zutaten (Portionen, Alternativen, Ersatzprodukte bereits
 * angewendet), `base` die Zutaten des gespeicherten Rezepts (für Mengen im Text, die sich auf die Originalmenge beziehen).
 */
export function assignIngredients(steps: string[], ings: Ingredient[]): Map<string, Mention[]> {
  const keyed = ings.map((i) => ({ i, ...keySets(i), keys: keysOf(i), g: i.group ?? '' }));
  const groupNames = [...new Set(ings.map((i) => i.group).filter((g): g is string => !!g))];
  const usedBefore = new Set<string>();
  const out = new Map<string, Mention[]>();
  steps.forEach((raw, s) => {
    const text = norm(splitLabel(raw).body);
    const toks = [...text.matchAll(/\p{L}+/gu)].map((m) => ({ w: m[0], at: m.index! }));
    // Treffer je Wort: zuerst exakte Wortformen, sonst zusammengesetzte Wörter
    const hits: { at: number; cands: typeof keyed }[] = [];
    for (const t of toks) {
      if (t.w.length < 2 || STOP.has(t.w)) continue;
      // Vorrang: Wortform im Zutatennamen > Synonym des Lebensmittels > zusammengesetztes Wort
      // („Zucker“ passt nicht auf „Vanillezucker“, „Mehl“ nicht auf „Paniermehl“, wenn es „Zucker“ bzw. „Mehl“ gibt)
      let c = keyed.filter((k) => k.name.some((key) => same(key, t.w)));
      if (!c.length) c = keyed.filter((k) => k.alias.some((key) => same(key, t.w)));
      if (!c.length) c = keyed.filter((k) => k.name.some((key) => compound(key, t.w)));
      if (!c.length) c = keyed.filter((k) => k.alias.some((key) => compound(key, t.w)));
      if (c.length) hits.push({ at: t.at, cands: c });
    }
    // Gruppenbezug: Gruppenwort im Text („Quarkmasse“, „Baiser“) oder eindeutige Zutaten dieses Schrittes
    const hint = new Map<string, number>();
    for (const g of groupNames) if (groupKeys(g).some((k) => k.length >= 4 && toks.some((t) => t.w === k || t.w.startsWith(k)))) hint.set(g, (hint.get(g) ?? 0) + 2);
    for (const h of hits) if (new Set(h.cands.map((c) => c.g)).size === 1 && h.cands[0].g) hint.set(h.cands[0].g, (hint.get(h.cands[0].g) ?? 0) + 1);
    const best = [...hint.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
    const chosen = new Map<string, number>();
    for (const h of hits) {
      let c = h.cands;
      if (new Set(c.map((x) => x.g)).size > 1) {
        const inBest = best ? c.filter((x) => x.g === best) : [];
        if (inBest.length) c = inBest;
        else {
          // der Reihe nach: zuerst die Zutat, die noch in keinem Schritt vorkam
          const fresh = c.filter((x) => !usedBefore.has(x.i.id));
          c = [(fresh[0] ?? c[0])];
        }
      }
      for (const x of c) if (!chosen.has(x.i.id)) chosen.set(x.i.id, h.at);
    }
    for (const [id, at] of chosen) {
      const list = out.get(id) ?? [];
      list.push({ step: s, share: shareBefore(text, at) });
      out.set(id, list);
      usedBefore.add(id);
    }
  });
  // nie erwähnte Zutaten: in den Schritt, der ihre Gruppe nennt bzw. ihre Gruppe verarbeitet, sonst in den ersten Schritt
  if (steps.length) {
    for (const { i, g } of keyed) {
      if (out.has(i.id)) continue;
      let s = -1;
      if (g) {
        s = steps.findIndex((x) => groupKeys(g).some((k) => k.length >= 4 && words(x).some((w) => w === k || w.startsWith(k))));
        if (s < 0) {
          const same = keyed.filter((k) => k.g === g && out.has(k.i.id)).map((k) => out.get(k.i.id)![0].step);
          if (same.length) s = Math.min(...same);
        }
      }
      out.set(i.id, [{ step: Math.max(0, s) }]);
    }
  }
  return out;
}

/** Menge im Text (bezogen auf das gespeicherte Rezept) auf die gewählte Menge umrechnen */
const factorOf = (shown: Ingredient, base?: Ingredient) => (shown.amount !== undefined && base?.amount ? shown.amount / base.amount : 1);

const fmt = (i: Pick<Ingredient, 'amount' | 'unit' | 'rangeMin'>) => (i.amount !== undefined ? fmtAmount(i.amount, i.unit, i.rangeMin) : '');

function itemFor(i: Ingredient, base: Ingredient | undefined, m: Mention, all: Mention[], k: number): CookItem {
  const it = { id: i.id, name: i.name, note: i.note, group: i.group };
  // ohne Mengenangabe („Salz“, „Pfeffer nach Gefühl“): nach Gefühl – nie eine Menge erfinden
  if (noFixedAmount(i.unit) || i.amount === undefined) return { ...it, amount: 'Nach Gefühl', kind: 'taste' };
  const total = fmt(i);
  const share = m.share;
  const others = all.filter((x) => x !== m);
  // ausdrückliche Menge im Schritt („100 g Zucker“) – gleiche Einheit wie die Zutat oder Stückzahl
  if (share?.kind === 'amount' && share.amount !== undefined && (share.unit === i.unit || (!share.unit && i.unit === 'Stück')) && i.amount !== undefined && share.amount * k <= i.amount + 1e-6) {
    if (Math.abs(share.amount * k - i.amount) < 1e-6) return { ...it, amount: total, kind: 'full' };
    return { ...it, amount: fmtAmount(share.amount * k, i.unit), detail: `von ${total}`, kind: 'part' };
  }
  if (share?.kind === 'fraction' && share.fraction && i.amount !== undefined) return { ...it, amount: fmtAmount(i.amount * share.fraction, i.unit), detail: `${share.label} von ${total}`, kind: 'part' };
  if (share?.kind === 'rest') {
    // Rest berechenbar, wenn alle übrigen Teilmengen bekannt sind
    const known = others.map((x) => (x.share?.kind === 'fraction' ? (i.amount ?? 0) * x.share.fraction! : x.share?.kind === 'amount' && x.share.unit === i.unit ? x.share.amount! * k : undefined));
    if (i.amount !== undefined && others.length && known.every((x) => x !== undefined)) {
      const rest = i.amount - known.reduce((a, b) => a! + b!, 0)!;
      if (rest > 0) return { ...it, amount: fmtAmount(rest, i.unit), detail: `Rest von ${total}`, kind: 'part' };
    }
    return { ...it, amount: 'Rest', detail: total ? `von ${total}` : undefined, kind: 'rest' };
  }
  if (share?.kind === 'part') return { ...it, amount: 'Ein Teil', detail: total ? `der ${total}` : undefined, kind: 'unclear' };
  // mehrfach erwähnt: aufgeteilt, wenn ein späterer Schritt eine Teilmenge oder den Rest nennt
  if (all.length > 1) {
    const split = all.some((x) => x.share && x.share.kind !== 'amount');
    if (split && m === all[0]) return { ...it, amount: 'Ein Teil', detail: total ? `der ${total}` : undefined, kind: 'unclear' };
  }
  return { ...it, amount: total, kind: 'full' };
}

/**
 * Kochschritte eines Rezepts. `ings`: angezeigte Zutaten (Portionen und Alternativen angewendet);
 * `steps`: angezeigte Schritte (mit ersetzten Zutatennamen). Manuelle Zuordnung aus `recipe.stepIngredients` hat Vorrang.
 */
export function cookSteps(recipe: Pick<Recipe, 'ingredients' | 'stepIngredients'>, ings: Ingredient[], steps: string[]): CookStep[] {
  const clean = steps.map((s) => s.trim()).filter(Boolean);
  const auto = assignIngredients(clean, ings);
  const manual = recipe.stepIngredients && recipe.stepIngredients.length === clean.length ? recipe.stepIngredients : undefined;
  const byId = new Map(ings.map((i) => [i.id, i]));
  const baseById = new Map(recipe.ingredients.map((i) => [i.id, i]));
  const groups = new Map<string, number>();
  ings.forEach((i, k) => i.group && !groups.has(i.group) && groups.set(i.group, k));
  // Erwähnungen je Zutat: automatisch oder von Hand
  const mentions = new Map<string, Mention[]>();
  if (manual) {
    manual.forEach((ids, s) =>
      ids.forEach((id) => {
        if (!byId.has(id)) return;
        const a = auto.get(id)?.find((m) => m.step === s);
        mentions.set(id, [...(mentions.get(id) ?? []), a ?? { step: s }]);
      }),
    );
  } else for (const [id, list] of auto) mentions.set(id, list);
  return clean.map((raw, s) => {
    const { label, body } = splitLabel(raw);
    const items: CookItem[] = [];
    // Reihenfolge wie in der Zutatenliste
    for (const i of ings) {
      const all = mentions.get(i.id);
      const m = all?.find((x) => x.step === s);
      if (!all || !m) continue;
      const k = factorOf(i, baseById.get(i.id));
      const split = all.length > 1 && all.some((x) => x.share);
      if (!manual && all.length > 1 && m !== all[0] && !split && !ADD_VERB.test(norm(body))) {
        // nur erwähnt (bereits vorbereitet): Hinweis auf den Schritt, in dem die Zutat dazukam
        items.push({ id: i.id, name: i.name, note: i.note, group: i.group, amount: '', detail: `aus Schritt ${all[0].step + 1}`, kind: 'ref' });
        continue;
      }
      if (manual && all.length > 1 && !m.share) {
        const taste = noFixedAmount(i.unit) || i.amount === undefined;
        items.push({ id: i.id, name: i.name, note: i.note, group: i.group, amount: taste ? 'Nach Gefühl' : 'Ein Teil', detail: taste ? undefined : `der ${fmt(i)}`, kind: taste ? 'taste' : 'unclear' });
        continue;
      }
      items.push(itemFor(i, baseById.get(i.id), m, all, k));
    }
    const title = label ?? (titleOf(body, items, groups) || `Schritt ${s + 1}`);
    return { index: s, title, text: label ? body : raw.trim(), items, timers: stepTimers(body, s) };
  });
}

/** automatische Zuordnung als Zutaten-IDs je Schritt (Startwert für die Korrektur im Editor) */
export function autoStepIngredients(steps: string[], ings: Ingredient[]): string[][] {
  const clean = steps.map((s) => s.trim()).filter(Boolean);
  const auto = assignIngredients(clean, ings);
  return clean.map((_, s) => ings.filter((i) => auto.get(i.id)?.some((m) => m.step === s)).map((i) => i.id));
}

/** Zuordnung beim Umsortieren, Löschen oder Ergänzen von Schritten mitführen (Schritt-Schlüssel ⇒ IDs) */
export function realignStepIngredients(prevKeys: string[], prev: string[][] | undefined, nextKeys: string[]): string[][] | undefined {
  if (!prev) return undefined;
  const map = new Map(prevKeys.map((k, i) => [k, prev[i] ?? []]));
  return nextKeys.map((k) => map.get(k) ?? []);
}

// ── Timer-Zustand (Zeitstempel statt Hochzählen: stimmt auch nach App-Wechsel) ──

export interface CookTimer {
  id: string;
  /** Schritt, aus dem der Timer stammt */
  step: number;
  label: string;
  durationMs: number;
  remainingMs: number;
  /** nur bei laufendem Timer: Endzeitpunkt */
  endsAt?: number;
  state: 'idle' | 'running' | 'paused' | 'done';
  options?: number[];
}

export const timerFrom = (spec: CookTimerSpec, step: number, minutes = spec.minutes): CookTimer => ({
  id: `t_${step}_${spec.key}`,
  step,
  label: spec.label,
  durationMs: Math.round(minutes * 60000),
  remainingMs: Math.round(minutes * 60000),
  state: 'idle',
  options: spec.options.length > 1 ? spec.options : undefined,
});
export const remainingOf = (t: CookTimer, now: number) => (t.state === 'running' && t.endsAt ? Math.max(0, t.endsAt - now) : t.remainingMs);
export const startTimer = (t: CookTimer, now: number): CookTimer => (t.state === 'running' ? t : { ...t, state: 'running', endsAt: now + (t.state === 'done' ? t.durationMs : t.remainingMs), remainingMs: t.state === 'done' ? t.durationMs : t.remainingMs });
export const pauseTimer = (t: CookTimer, now: number): CookTimer => (t.state !== 'running' ? t : { ...t, state: 'paused', remainingMs: remainingOf(t, now), endsAt: undefined });
export const resetTimer = (t: CookTimer): CookTimer => ({ ...t, state: 'idle', remainingMs: t.durationMs, endsAt: undefined });
/** Dauer anpassen (z. B. 20 statt 25 Minuten); ein laufender Timer startet mit der neuen Dauer neu */
export const setTimerMinutes = (t: CookTimer, minutes: number, now: number): CookTimer => {
  const d = Math.max(1000, Math.round(minutes * 60000));
  return t.state === 'running' ? { ...t, durationMs: d, remainingMs: d, endsAt: now + d } : { ...t, durationMs: d, remainingMs: d, state: 'idle', endsAt: undefined };
};
/** abgelaufene Timer markieren */
export const tickTimer = (t: CookTimer, now: number): CookTimer => (t.state === 'running' && t.endsAt !== undefined && t.endsAt <= now ? { ...t, state: 'done', remainingMs: 0, endsAt: undefined } : t);
/** „45:00“, „1:05:00“ */
export function fmtClock(ms: number): string {
  const s = Math.ceil(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const p = (n: number) => String(n).padStart(2, '0');
  return h ? `${h}:${p(m)}:${p(sec)}` : `${p(m)}:${p(sec)}`;
}
/** „45 Min.“, „1 Std. 30 Min.“, „30 Sek.“ */
export function fmtMinutes(min: number): string {
  if (min < 1) return `${Math.round(min * 60)} Sek.`;
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return h ? `${h} Std.${m ? ` ${m} Min.` : ''}` : `${m} Min.`;
}

// ── Kochfortschritt ─────────────────────────────────────────────────────────

export interface CookSession {
  recipeId: string;
  step: number;
  /** abgeschlossene Schritte */
  done: number[];
  /** gewählte Menge (Portionen bzw. Stücke) beim Start */
  servings: number;
  /** Rezeptmenge (Salat, Dip): 1 = Original, 2 = doppelt */
  factor?: number;
  /** Anzahl Schritte beim Start (geänderte Rezepte ⇒ Fortschritt verwerfen) */
  total: number;
  timers: CookTimer[];
  startedAt: number;
  updatedAt: number;
}

/** Fortschritt gilt 3 Tage und nur, solange das Rezept gleich viele Schritte hat */
export const SESSION_MS = 3 * 864e5;
export const resumable = (s: CookSession | undefined, total: number, now: number): s is CookSession => !!s && s.total === total && now - s.updatedAt < SESSION_MS && (s.step > 0 || s.done.length > 0 || s.timers.some((t) => t.state !== 'idle'));

/** zu einem Schritt wechseln: vorwärts gelten die übersprungenen Schritte als erledigt */
export function gotoStep(s: CookSession, to: number, now: number): CookSession {
  const step = Math.max(0, Math.min(s.total, to));
  const done = new Set(s.done);
  if (step > s.step) for (let i = s.step; i < step; i++) done.add(i);
  return { ...s, step, done: [...done].sort((a, b) => a - b), updatedAt: now };
}
