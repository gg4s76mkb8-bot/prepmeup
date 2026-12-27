import { FOODS, matchFood } from './foods';

/**
 * Umlaute nach der Texterkennung wiederherstellen. Die Erkennung liest „ü“ häufig als „u“ oder „ii“, „ö“ als „o“,
 * „ä“ als „a“ und „ß“ mitten im Wort als „B“ („Mohren“, „Kiirbis“, „fur“, „GroBe“). Korrigiert wird nur, wenn die
 * Schreibweise mit Umlaut ein bekanntes Küchenwort ist und die gelesene Form selbst kein Wort ist
 * („Apfel“ bleibt „Apfel“, „schon“ bleibt „schon“).
 */
const KITCHEN_WORDS = [
  'für', 'über', 'darüber', 'gegenüber', 'löffel', 'esslöffel', 'teelöffel', 'löffelspitze', 'würfel', 'würfeln', 'würfelchen',
  'rühren', 'verrühren', 'unterrühren', 'umrühren', 'glattrühren', 'rührschüssel', 'schüssel', 'schälen', 'gießen', 'aufgießen',
  'übergießen', 'angießen', 'dünsten', 'andünsten', 'brühe', 'gemüsebrühe', 'hühnerbrühe', 'gemüse', 'kräuter', 'größe', 'größer',
  'größere', 'stück', 'stücke', 'stücken', 'stückchen', 'päckchen', 'süß', 'süße', 'süßen', 'müsli', 'möhre', 'möhren', 'kürbis',
  'hähnchen', 'hähnchenbrust', 'hähnchenschenkel', 'käse', 'reibekäse', 'frischkäse', 'brötchen', 'nüsse', 'öl', 'olivenöl',
  'sonnenblumenöl', 'rapsöl', 'sesamöl', 'kokosöl', 'würze', 'würzen', 'gewürz', 'gewürze', 'gewürzgurken', 'pfännchen',
  'häufchen', 'füllung', 'füllen', 'knödel', 'spätzle', 'rösti', 'röstzwiebeln', 'rösten', 'anrösten', 'bräunen', 'kühlschrank',
  'kühlen', 'abkühlen', 'auskühlen', 'grün', 'grüne', 'grünen', 'grüner', 'frühlingszwiebel', 'frühlingszwiebeln', 'rührei',
  'blätter', 'blättchen', 'hälfte', 'hälften', 'gleichmäßig', 'flüssigkeit', 'flüssig', 'mürbeteig', 'rührteig', 'äpfel',
  'zunächst', 'nächste', 'nächsten', 'portionsgröße', 'tiefkühl', 'zerdrückt', 'zerdrücken', 'drücken', 'würfelig', 'fünf',
  'gekühlt', 'gekühlte', 'gerührt', 'geschält', 'geschälte', 'gewürfelt', 'gewürfelte', 'dünn', 'dünne', 'dünnen', 'früh',
  'hühnchen', 'mühle', 'kühl', 'kühle', 'überbacken', 'übrig', 'übrige', 'übrigen', 'zurück', 'anschließend', 'schließlich',
  'häufig', 'gefühl', 'gemüse', 'linsen', 'gefäß', 'gefüllt', 'gefüllte', 'füllen', 'mägen', 'quarkspeise', 'rübe', 'rüben', 'rote bete', 'gebräunt',
];

const plain = (w: string) => w.replace(/ä/g, 'a').replace(/ö/g, 'o').replace(/ü/g, 'u').replace(/ß/g, 'ss');
const withB = (w: string) => w.replace(/ä/g, 'a').replace(/ö/g, 'o').replace(/ü/g, 'u').replace(/ß/g, 'b');

let MAP: Map<string, string> | undefined;
let BMAP: Map<string, string> | undefined;
function umlautMap(): Map<string, string> {
  if (MAP) return MAP;
  const m = new Map<string, string>();
  const b = new Map<string, string>();
  const words = new Set<string>(KITCHEN_WORDS.flatMap((w) => w.split(' ')));
  for (const f of FOODS) for (const n of [f.name, ...f.aliases]) for (const w of n.toLowerCase().split(/[^\p{L}]+/u)) if (w.length >= 2) words.add(w);
  for (const w of words) {
    if (!/[äöüß]/.test(w)) continue;
    if (!m.has(plain(w))) m.set(plain(w), w);
    if (w.includes('ß') && !b.has(withB(w))) b.set(withB(w), w);
  }
  MAP = m;
  BMAP = b;
  return m;
}

/** Wörter, die ohne Umlaut selbst richtig sind – nie „korrigieren“ */
const PLAIN_OK = new Set(['schon', 'apfel', 'zahlen', 'musste', 'mussten', 'konnte', 'konnten', 'wurde', 'wurden', 'fordern', 'drucken', 'grobe', 'groben', 'grober', 'mochte', 'hatte', 'ruhren', 'mull', 'mutter']);

function fixWord(w: string): string {
  if (w.length < 2) return w;
  const low = w.toLowerCase();
  // „ß“ als „B“ nur mitten im Wort nach Kleinbuchstaben („GroBe“, „SuBe“)
  const bKey = /\p{Ll}B\p{Ll}/u.test(w) ? withB(low) : undefined;
  const iiKey = low.includes('ii') ? plain(low.replace(/ii/g, 'u')) : undefined;
  const map = umlautMap();
  let hit: string | undefined;
  // teilweise gelesene Umlaute („Gemusebrühe“): Vergleich in umlautfreier Schreibweise
  const key = plain(low);
  if (map.has(key) && map.get(key) !== low && !PLAIN_OK.has(low) && !matchFoodPlain(low)) hit = map.get(key);
  else if (iiKey && map.has(iiKey)) hit = map.get(iiKey);
  else if (bKey && BMAP!.has(bKey)) hit = BMAP!.get(bKey);
  if (!hit) return w;
  // Schreibweise übernehmen: GROSS, Groß am Anfang, sonst klein
  if (w === w.toUpperCase() && w.length > 1) return hit.toUpperCase();
  if (/^\p{Lu}/u.test(w)) return hit.charAt(0).toUpperCase() + hit.slice(1);
  return hit;
}

/** gelesene Form ist selbst ein Lebensmittel („Apfel“, „Mais“) ⇒ nicht ändern */
const matchFoodPlain = (low: string) => {
  const f = matchFood(low);
  return !!f && plain(f.name.toLowerCase()) === f.name.toLowerCase();
};

/** Umlaute in einer Zeile wiederherstellen */
export function fixUmlauts(line: string): string {
  return line.replace(/\p{L}+/gu, (w) => fixWord(w));
}

let VOCAB: Set<string> | undefined;
/** bekannte Küchenwörter (klein geschrieben) */
function vocab(): Set<string> {
  if (VOCAB) return VOCAB;
  const v = new Set<string>(KITCHEN_WORDS.flatMap((w) => w.split(' ')));
  for (const f of FOODS) for (const n of [f.name, ...f.aliases]) for (const w of n.toLowerCase().split(/[^\p{L}]+/u)) if (w.length >= 3) v.add(w);
  VOCAB = v;
  return v;
}

/** typische Verwechslungen am Wortanfang – v. a. bei Handschrift: „G“ als „b“/„6“, „L“ als „(“, „l“ als „|“/„1“ */
const FIRST: Record<string, string> = { b: 'G', '6': 'G', '(': 'L', '[': 'L', '|': 'l', '1': 'l', '0': 'O' };

function fixConfusion(tok: string): string {
  const m = tok.match(/^([(\[|]?[\p{L}\d]+)(.*)$/u);
  if (!m) return tok;
  const [, word, rest] = m;
  if (word.length < 4 || !/\p{L}{3}/u.test(word)) return tok;
  const v = vocab();
  const low = word.toLowerCase();
  if (v.has(low)) return tok;
  const repl = FIRST[word[0]];
  if (!repl) return tok;
  const cand = repl + word.slice(1);
  const known = v.has(cand.toLowerCase()) || v.has(fixUmlauts(cand).toLowerCase());
  return known ? fixUmlauts(cand) + rest : tok;
}

/** Lesefehler in Wörtern korrigieren: Umlaute und typische Verwechslungen – nur hin zu bekannten Küchenwörtern */
export function fixOcrWords(line: string): string {
  return fixUmlauts(
    line
      .split(/(\s+)/)
      .map((t) => (/\s/.test(t) ? t : fixConfusion(t)))
      .join(''),
  );
}
