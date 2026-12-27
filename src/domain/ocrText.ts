import { matchFood } from './foods';
import { fixOcrWords } from './umlauts';

/**
 * Gemeinsame Textbereinigung der Texterkennung – für alle Wege, auf denen Rezepttext aus Bildern kommt
 * (Bring!-Screenshots, Screenshot-Import, „Text aus Foto oder Screenshot auslesen“, weitere Bilder zu einem Entwurf).
 * Rein und ohne Browserabhängigkeit, damit sie vollständig getestet werden kann.
 */

/** Erkannte Zeile mit Sicherheit (0–100) je Wort – Grundlage für das Aussortieren von Bildinhalten */
export interface OcrLine {
  text: string;
  conf: number;
  words: { text: string; conf: number; box?: Box }[];
}
/** Lage im Bild (Pixel) */
export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Spaltensatz: Trennlinie zwischen zwei Spalten und der senkrechte Bereich, in dem sie gilt */
export interface Columns {
  x: number;
  y0: number;
  y1: number;
}

const median = (xs: number[]) => {
  const a = [...xs].sort((p, q) => p - q);
  return a.length ? a[Math.floor(a.length / 2)] : 0;
};

/**
 * Zweispaltigen Satz erkennen (Kochbuch: links Zutaten, rechts Zubereitung). Die Texterkennung liest solche Seiten
 * oft zeilenweise über beide Spalten („2 Äpfel 1. Den Backofen auf …“) und zerreißt dabei Wörter. Erkannt wird eine
 * senkrechte Lücke, die viele Zeilen an derselben Stelle teilt, mit Fließtext rechts davon. Tabellenzeilen
 * („Mehl …… 250 g“, Zutatenkacheln) sind kein Spaltensatz und bleiben unverändert.
 */
export function findColumns(lines: OcrLine[]): Columns | undefined {
  // Bildreste (Ornamente, Muster) mit sehr unsicheren Wörtern zählen nicht
  const rows = lines
    .map((l) => l.words.filter((w) => w.box && w.text.trim() && w.conf >= 40).sort((a, b) => a.box!.x0 - b.box!.x0))
    .filter((ws) => ws.length && /\p{L}{2,}|\d/u.test(ws.map((w) => w.text).join(' ')));
  if (rows.length < 4) return undefined;
  const h = median(rows.flatMap((ws) => ws.map((w) => w.box!.y1 - w.box!.y0)));
  if (!h) return undefined;
  // große Lücken innerhalb einer Zeile
  const gaps: { a: number; b: number; row: number }[] = [];
  rows.forEach((ws, row) => {
    for (let i = 1; i < ws.length; i++) {
      const a = ws[i - 1].box!.x1;
      const b = ws[i].box!.x0;
      if (b - a > 2.2 * h) gaps.push({ a, b, row });
    }
  });
  if (gaps.length < 3) return undefined;
  // Stelle, die in den meisten Lücken liegt
  let best: { x: number; n: number } | undefined;
  for (const g of gaps) {
    for (const x of [g.a + (g.b - g.a) * 0.25, (g.a + g.b) / 2, g.a + (g.b - g.a) * 0.75]) {
      const n = gaps.filter((o) => o.a < x && o.b > x).length;
      if (!best || n > best.n) best = { x, n };
    }
  }
  if (!best || best.n < 3) return undefined;
  const x = best.x;
  // Zeile über die ganze Breite: ein Wort liegt auf der Trennlinie oder die Lücke dort ist nur ein normaler Wortabstand
  const straddles = (ws: OcrLine['words']) => {
    if (ws.some((w) => w.box!.x0 < x && w.box!.x1 > x)) return true;
    const l = ws.filter((w) => w.box!.x1 <= x);
    const r = ws.filter((w) => w.box!.x0 >= x);
    return !!l.length && !!r.length && r[0].box!.x0 - l[l.length - 1].box!.x1 <= 2.2 * h;
  };
  const isSplit = (ws: OcrLine['words']) => !straddles(ws) && ws.some((w) => w.box!.x1 <= x) && ws.some((w) => w.box!.x0 >= x);
  // zusammenhängende Abschnitte ohne durchgehende Zeile; der Abschnitt mit den meisten geteilten Zeilen ist der Spaltensatz
  let block: OcrLine['words'][] = [];
  let run: OcrLine['words'][] = [];
  const count = (r: OcrLine['words'][]) => r.filter(isSplit).length;
  for (const ws of [...rows, null]) {
    if (ws && !straddles(ws)) {
      run.push(ws);
      continue;
    }
    if (count(run) > count(block)) block = run;
    run = [];
  }
  if (count(block) < 3) return undefined;
  // Spaltensatz nur mit Fließtext rechts (Zubereitung) – sonst Tabelle/Kacheln
  const right = block.map((ws) => ws.filter((w) => w.box!.x0 >= x)).filter((ws) => ws.length);
  const left = block.map((ws) => ws.filter((w) => w.box!.x1 <= x)).filter((ws) => ws.length);
  const avgRight = right.reduce((s2, ws) => s2 + ws.length, 0) / Math.max(1, right.length);
  const prose = avgRight >= 3.5 || right.some((ws) => /^\d+[.)]$/.test(ws[0].text));
  if (!prose || left.length < 3 || right.length < 2) return undefined;
  const y0 = Math.min(...block.flatMap((ws) => ws.map((w) => w.box!.y0)));
  const y1 = Math.max(...block.flatMap((ws) => ws.map((w) => w.box!.y1)));
  return { x: Math.round(x), y0: Math.max(0, Math.round(y0 - h * 0.6)), y1: Math.round(y1 + h * 0.6) };
}

const AMOUNT_LINE = /^(?:ca\.?\s*)?(?:\d+(?:[.,]\d+)?(?:\s*[½¼¾])?|[½¼¾])\s*(?:g|kg|ml|l|el|tl|stück|stk|prise|bund|dose|packung|päckchen|becher|zehen?|scheiben?|handvoll|tasse|glas)?\.?(?:\s*[,(].{0,30})?$/i;
const WORD_AMOUNT_LINE = /^(?:(?:eine?|gute|große|kleine|ein|kleiner|guter|1)\s+)?(?:prise|schuss|spritzer|messerspitze|handvoll)$|^(?:etwas|nach geschmack|nach belieben)$/i;

const SHORT_WORDS = new Set(['ei', 'öl', 'el', 'tl', 'kg', 'ml', 'die', 'der', 'das', 'den', 'dem', 'ein', 'für', 'mit', 'und', 'zum', 'zur', 'je', 'ca', 'am', 'im', 'in', 'an', 'auf', 'aus', 'bei', 'bis', 'von', 'vom', 'nun', 'mix', 'tk', 'bio', 'rot', 'neu', 'alt', 'top', 'so', 'wie', 'wer', 'was', 'mal']);

/** Symbolreste vor/hinter dem Text (Icons, Rahmen, Kachelkanten): „| Mehl“, „5) \ Backpulver“, „Mehl |“ */
function stripJunk(l: string): string {
  let t = l;
  for (let k = 0; k < 4; k++) {
    const before = t;
    t = t
      .replace(/^(?:[^\p{L}\d\s½¼¾(]+|\p{L}(?=\s)|\p{L}{1,2}\)|\d\)|\(\d\))\s+(?=\S)/u, '')
      .replace(/\s+(?:[^\p{L}\d\s)%]+|\(\s*\.{2,}\s*\))$/u, '')
      // Icon-Rest als kurzes „Wort“ vor einer Kachelzeile: „ZEN Backpulver“, „Io Gute Prise“
      .replace(/^(\p{L}{1,3})\s+(?=\p{Lu}\p{Ll}{3,})/u, (m, w: string) => (SHORT_WORDS.has(w.toLowerCase()) ? m : ''))
      // einzelner Buchstabe am Ende – nicht nach einer Zahl („60 g“, „1 l“)
      .replace(/([^\d½¼¾\s])\s+\p{L}$/u, '$1')
      .trim();
    if (t === before) break;
  }
  return t;
}

/** Zeile ist echter Text (kein Zeichensalat aus Fotos oder Symbolen)? */
function isTextLine(l: string): boolean {
  if (AMOUNT_LINE.test(l) || WORD_AMOUNT_LINE.test(l)) return true;
  const chars = l.replace(/\s/g, '').replace(/(?:\.{2,}|…)$/, '');
  const letters = (chars.match(/[\p{L}\d½¼¾]/gu) ?? []).length;
  if (letters / Math.max(1, chars.length) < 0.75) return false;
  if (/^\d{5,}$/.test(chars)) return false;
  // Zeichensalat: einzelnes Wort ohne Vokal („TTTN“, „HRMBL“)
  if (/^\p{L}{3,}$/u.test(chars) && !/[aeiouyäöü]/i.test(chars)) return false;
  // mindestens ein Wort mit 4+ Buchstaben (oder eine kurze Zutat wie „Öl“, „Ei“ allein)
  // oder eine kurze Zutat wie „Öl“, „Ei“ – allein oder mit Menge („80 ml Öl“, „1 Ei“)
  return /\p{L}{4,}/u.test(l) || /^(?:(?:ca\.?\s*)?[\d½¼¾][\d.,/½¼¾–-]*\s*(?:g|kg|ml|l|el|tl|stück|stk)?\.?\s*)?(ei|öl|eis|tee|kiwi)$/i.test(l.trim());
}

/** Bedienelemente aus App-Screenshots (Bring! u. a.), die nie Rezeptinhalt sind – auch mit Symbolresten davor/dahinter */
const APP_BUTTONS = /(?:ausgewählte liste|\d+\s*artikel hinzufügen|alle artikel hinzufügen|(?:zur|auf die) (?:einkaufs)?liste hinzufügen|öffne website|website öffnen|artikel zur liste|rezept teilen|zur einkaufsliste)/i;
/** Bedienelemente aus Instagram, Pinterest, TikTok, Browsern und Notiz-Apps – nur als ganze Zeile */
const SOCIAL_UI = /^(?:[<‹←]\s*)?(?:zurück|fertig|bearbeiten|folgen|gefolgt|abonnieren|teilen|speichern|gespeichert|merken|senden|antworten|mehr anzeigen|weniger anzeigen|übersetzung anzeigen|original anzeigen|alle (?:\d+ )?kommentare (?:ansehen|anzeigen)|kommentar hinzufügen\S*.*|gefällt \S+(?: und \S+ weiteren)? ?(?:mal)?|\d[\d.,]*\s*(?:k|tsd\.?|mio\.?)?\s*(?:likes?|gefällt mir(?:-angaben)?|kommentare?|aufrufe|views|pins?)|(?:gesponsert|anzeige|werbung)|notizen|alle notizen|ordner|rezepte|zurück zu .{1,20})$/i;
/** Zähler am Zeilenende, auch mit Symbolresten davor („♡ 💬 ➤ Gefällt 1.234 Mal“) */
const SOCIAL_TAIL = /(?:gefällt [\d.,]+\s*(?:k|tsd\.?)?\s*mal|[\d.,]+\s*(?:k|tsd\.?)?\s*(?:likes|gefällt mir-angaben)|kommentare (?:ansehen|anzeigen))$/i;
/** Überschriften, die auch in Großbuchstaben echter Text sind */
const CAPS_OK = /^(zutaten|zubereitung|anleitung|portionen?|personen|tipps?|hinweis|ei|öl|tl|el|kg|ml|bio|tk)$/i;

/**
 * Zeichensalat aus Fotos: keine „echten“ Wörter – nur Großbuchstabenfolgen („BEER“, „RER“), Kurzwörter und Ziffern
 * („er 77 Sr BEER“, „RN N (4 EIER ie. hr“). Echte Zeilen haben mindestens ein normal geschriebenes Wort.
 */
export function isGibberish(l: string): boolean {
  const words = l.split(/\s+/).map((w) => w.replace(/^[^\p{L}\d½¼¾]+|[^\p{L}\d½¼¾]+$/gu, '')).filter(Boolean);
  if (words.length < 2) return false;
  const real = words.filter((w) => (/^\p{L}{4,}$/u.test(w) && (/^\p{Lu}?\p{Ll}{3,}$/u.test(w) || CAPS_OK.test(w)) && /[aeiouyäöü]/i.test(w)) || CAPS_OK.test(w) || SHORT_WORDS.has(w.toLowerCase()));
  const units = words.filter((w) => /^(g|kg|ml|l|el|tl|stück|prise|zehen?|bund)$/i.test(w) || /^\d+(?:[.,]\d+)?(?:g|ml)?$/.test(w));
  if (real.some((w) => w.length >= 4)) return false;
  // reine Mengenzeile einer Zutatenkachel („200 g“, „1 Zehe“)
  if (units.length === words.length && words.some((w) => /^\d/.test(w))) return false;
  // „1 EL Öl“, „200 g Mehl“: Mengen mit kurzer Zutat sind echt
  if (units.length && real.length) return false;
  return true;
}

/** Eine Zeile säubern; null = kein Rezeptinhalt (Statusleiste, Bedienelement, Zeichensalat) */
export function cleanLine(line: string): string | null {
  // „A Portionen“: die 4 im Portionswähler wird oft als A gelesen
  let l = fixOcrWords(fixOcr(stripJunk(line.replace(/\s+/g, ' ').trim().replace(/^A(?=\s+Portionen\b)/, '4'))));
  // Profilzeile („foodblog.beispiel · Folgen“), Kontoname/Webadresse, Hashtag-Zeile
  l = l.replace(/\s*[·•\-–]\s*(?:folgen|gefolgt|abonnieren|abonniert)$/i, '').trim();
  if (APP_BUTTONS.test(l) || SOCIAL_UI.test(l) || SOCIAL_TAIL.test(l) || /^(?:#[\p{L}\p{N}_]+\s*)+$/u.test(l)) return null;
  if (/^@?[a-z0-9][a-z0-9._-]{2,40}$/.test(l) && /[a-z0-9][._][a-z0-9]/.test(l) && /[a-z]{3,}/.test(l)) return null;
  // „4 Portionen C) &)“ – Portionsangabe aus dem Bedienelement behalten, Symbolreste weg
  const serv = l.match(/^(?:(?!für\s|ergibt\s)\S{0,3}\s)?(\d+\s*(?:Portionen|Personen|Portion|Stück|Stücke))\b/i);
  if (serv && !/\p{L}{4,}.*\p{L}{4,}/u.test(l.slice(serv[0].length))) l = serv[1];
  if (!(l.length > 1 || /^[\d½¼¾]$/.test(l))) return null;
  if (/^\d{1,2}[:.]\d{2}(\s|$)/.test(l)) return null;
  if (!/^[\d½¼¾]$/.test(l) && !isTextLine(l)) return null;
  if (isGibberish(l)) return null;
  return l;
}

/** Typische Bildschirmreste entfernen: Statusleiste, Zeichensalat, Symbolreste; Lesefehler bei Mengen korrigieren */
export function cleanOcr(t: string): string {
  const out: string[] = [];
  let afterList = false;
  for (const raw of t.split('\n')) {
    // Name der Einkaufsliste in der Zeile nach „Ausgewählte Liste“
    if (afterList && raw.trim() && raw.trim().split(/\s+/).length <= 4 && !/\d/.test(raw)) {
      afterList = false;
      continue;
    }
    afterList = /^\W*ausgewählte liste\W*$/i.test(raw.trim());
    const l = cleanLine(raw);
    if (l) out.push(l);
  }
  return out.join('\n').trim();
}

/**
 * Bereinigung mit den Sicherheitswerten der Texterkennung: Fotos und Illustrationen liefern Zeilen mit sehr
 * niedriger Sicherheit („er 77 Sr BEER“) – die fallen weg; unsichere Kurzwörter am Zeilenrand („SULEV Rindt 500g“,
 * „Io Salz“) ebenso. Sichere Textzeilen bleiben unverändert, auch wenn sie ungewöhnlich aussehen.
 */
export function cleanOcrLines(lines: OcrLine[]): string {
  const kept: string[] = [];
  for (const line of lines) {
    const words = line.words.filter((w) => w.text.trim());
    if (!words.length) continue;
    // feste Bring!-Überschrift auch bei unsicher gelesenen Einzelwörtern erhalten („Das hast. du vermutlich“)
    if (/\bdu\s+verm\p{L}*lich\b/iu.test(line.text) && words.length <= 5) {
      kept.push('Das hast du vermutlich');
      continue;
    }
    const weak = (w: { text: string; conf: number }) => {
      const t = w.text.replace(/[^\p{L}\d½¼¾]/gu, '');
      if (!t) return true;
      // unsicher gelesen, aber normal geschriebenes Wort in einer sicheren Zeile („veruutlich“) bleibt
      // ebenso ein bekanntes Lebensmittel in einer kurzen Kachelzeile („Spaghetti“)
      // ebenso ein bekanntes Lebensmittel hinter einer Menge („200 g Spaghetti“)
      if (w.conf < 40) return !(/^(?:\p{Ll}{4,}|\p{Lu}\p{Ll}{3,})$/u.test(t) && (line.conf >= 70 || (words.length <= 2 && /^\p{Lu}/u.test(t) && !!matchFood(t)) || (/^[\d½¼¾]/.test(words[0].text) && /^\p{Lu}/u.test(t) && !!matchFood(fixOcrWords(t)))));
      return w.conf < 60 && t.length <= 3 && !SHORT_WORDS.has(t.toLowerCase()) && !/^[\d½¼¾]/.test(t);
    };
    let a = 0;
    let b = words.length;
    while (a < b && weak(words[a])) a++;
    while (b > a && weak(words[b - 1])) b--;
    const rest = words.slice(a, b);
    if (!rest.length) continue;
    const avg = rest.reduce((s, w) => s + w.conf, 0) / rest.length;
    // Zeile überwiegend unsicher ⇒ Bildinhalt – außer einer kurzen Zeile mit einem normal geschriebenen Lebensmittel („Spaghetti“)
    // Lesefehler vorher korrigieren („bemüsebrühe“ ⇒ „Gemüsebrühe“), damit bekannte Zutaten nicht wegfallen
    const foodWord = rest.length <= 3 && rest.some((w) => { const t = fixOcrWords(w.text); return /^\p{Lu}\p{Ll}{3,}$/u.test(t) && !!matchFood(t); });
    if (avg < 50 && line.conf < 55 && !foodWord) continue;
    // nach dem Abschneiden bleibt nur eine Zahl aus einer unsicheren Zeile („4 ET u“) ⇒ Rest einer Illustration
    if (rest.length < words.length && rest.length === 1 && /^[\d½¼¾]+$/.test(rest[0].text) && line.conf < 70) continue;
    kept.push(rest.map((w) => w.text).join(' '));
  }
  return cleanOcr(kept.join('\n'));
}

const norm = (l: string) => l.toLowerCase().replace(/[^\p{L}\d]+/gu, '');
const bigrams = (s: string) => {
  const m = new Map<string, number>();
  for (let i = 0; i < s.length - 1; i++) m.set(s.slice(i, i + 2), (m.get(s.slice(i, i + 2)) ?? 0) + 1);
  return m;
};
/** Ähnlichkeit 0…1 (Dice über Buchstabenpaare) – verträgt einzelne Lesefehler */
export function similar(a: string, b: string): number {
  const x = norm(a);
  const y = norm(b);
  if (!x || !y) return 0;
  if (x === y) return 1;
  const A = bigrams(x);
  const B = bigrams(y);
  let hit = 0;
  for (const [k, n] of A) hit += Math.min(n, B.get(k) ?? 0);
  return (2 * hit) / Math.max(1, x.length - 1 + y.length - 1);
}

/**
 * Texte mehrerer Screenshots zusammenführen: Zeilen, die schon auf einem früheren Bild standen
 * (Überlappung beim Scrollen, wiederholte Kopfzeile), fallen weg – samt der Menge darunter.
 */
export function mergeShots(parts: string[]): string {
  const isAmount = (l?: string) => !!l && (AMOUNT_LINE.test(l) || WORD_AMOUNT_LINE.test(l) || /^[\d½¼¾]$/.test(l));
  // Zeilen bisheriger Bilder: Text, Position in out, ob eine Menge folgte
  const seen: { text: string; at: number; withAmount: boolean; part: number }[] = [];
  const out: (string | null)[] = [];
  parts.forEach((part, pi) => {
    const lines = part.split('\n').filter((l) => l && !APP_BUTTONS.test(l));
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      if (isAmount(l)) {
        out.push(l);
        continue;
      }
      const hasAmount = isAmount(lines[i + 1]);
      const prev = pi > 0 && norm(l).length >= 4 ? seen.find((x) => x.part < pi && similar(x.text, l) >= 0.72) : undefined;
      if (prev) {
        // am Bildrand abgeschnitten (ohne Menge) → die vollständige Zeile hier gewinnt
        if (!prev.withAmount && hasAmount) {
          out[prev.at] = null;
          prev.withAmount = true;
        } else {
          if (hasAmount) i++;
          continue;
        }
      }
      seen.push({ text: l, at: out.length, withAmount: hasAmount, part: pi });
      out.push(l);
    }
    if (pi < parts.length - 1) out.push('');
  });
  return out
    .filter((l): l is string => l !== null)
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Häufige Lesefehler bei Mengen: „%“ statt „½“, „9“ statt „g“ direkt nach einer Zahl am Zeilenende */
export function fixOcr(l: string): string {
  return l
    .replace(/(^|\s)%\s*(?=(TL|EL|Tasse|Bund|Stück|Dose|Prise|Pck|l\b|kg\b|g\b|$))/gi, '$1½ ')
    .replace(/(^|\s)(\d+)%(?=\s|$)/g, '$1$2½')
    .replace(/^[A-Z](?=\d+(?:[.,]\d+)?\s*(g|kg|ml|l|TL|EL|Stück)\b)/, '')
    // „1“ als A/I/l/| gelesen direkt vor TL/EL: „Honig ATL“ → „Honig 1 TL“
    .replace(/(^|\s)[AIl|]\s?(TL|EL)\b/g, (_m, sp: string, u: string) => `${sp}1 ${u}`)
    .replace(/(^|\s)(\d+(?:[.,]\d+)?)\s?q(?=\s*(,|$))/g, '$1$2 g')
    .replace(/(^|\s)(\d{2,3})9g(?=\s|$)/g, '$1$2 g')
    .replace(/(^|\s)(\d+(?:[.,]\d+)?)\s9(?=\s*(,|$))/g, '$1$2 g')
    .replace(/(\d)\s*[A-Za-z]?\s*(Portionen|Personen|Portion)\b/g, '$1 $2')
    .replace(/(^|\s)(\d{2,3})9$/g, (m, sp, n) => (Number(n) >= 1 ? `${sp}${n} g` : m))
    .replace(/(^|\s)(\d+(?:[.,]\d+)?)(g|kg|ml|TL|EL)(?=\s|$)/g, '$1$2 $3')
    // „g“ als „9“ und „ml“ als „mi“/„mI“ gelesen – nur zwischen Menge und Zutat („200 9 Mehl“, „400 mi Milch“)
    .replace(/^(\d{2,4})\s+9\s+(?=\p{Lu}\p{Ll})/u, '$1 g ')
    .replace(/^(\d+(?:[.,]\d+)?)\s*m[iIl1|]\s+(?=\p{Lu}\p{Ll})/u, '$1 ml ')
    // „1 l“ als „11“ gelesen – nur vor Flüssigkeiten („11 Gemüsebrühe“ ⇒ „1 l Gemüsebrühe“)
    .replace(/^([1-5])[1lI|]\s+(?=\S*(?:brühe|fond|milch|wasser|sahne|saft|wein|drink)\b)/i, '$1 l ');
}

/** Lesbarkeit eines Bildes – für gezielte Hinweise statt unbrauchbarem Text */
export interface PageQuality {
  /** gewichtete mittlere Sicherheit aller erkannten Wörter (0–100) */
  conf: number;
  /** erkannte Zeilen insgesamt / davon als Bild- oder Bedienrest verworfen */
  lines: number;
  dropped: number;
  /** Buchstaben im bereinigten Text */
  letters: number;
}

export function pageQuality(lines: OcrLine[], cleaned: string): PageQuality {
  let sum = 0;
  let n = 0;
  for (const l of lines)
    for (const w of l.words) {
      const k = w.text.replace(/[^\p{L}\d]/gu, '').length;
      sum += w.conf * k;
      n += k;
    }
  const kept = cleaned.split('\n').filter(Boolean).length;
  const all = lines.filter((l) => l.text.trim()).length;
  return { conf: n ? Math.round(sum / n) : 0, lines: all, dropped: Math.max(0, all - kept), letters: (cleaned.match(/\p{L}/gu) ?? []).length };
}

/** Bewertung für die Auswahl zwischen mehreren Leseversuchen (Drehung, Kontrast): sicher gelesene Buchstaben */
export function readScore(lines: OcrLine[]): number {
  let s = 0;
  for (const l of lines) for (const w of l.words) if (w.conf >= 60 && /\p{L}{2,}/u.test(w.text)) s += w.text.replace(/[^\p{L}\d]/gu, '').length * (w.conf / 100);
  return s;
}

/** unsicher gelesene Wörter (Sicherheit < 65), die im bereinigten Text stehen geblieben sind – zur gezielten Prüfung */
export function unsureWords(lines: OcrLine[], cleaned: string): string[] {
  const kept = new Set(cleaned.toLowerCase().split(/[^\p{L}\d]+/u).filter(Boolean));
  const out = new Set<string>();
  for (const l of lines)
    for (const w of l.words) {
      const t = w.text.replace(/[^\p{L}\d]/gu, '');
      if (w.conf < 65 && t.length >= 3 && /\p{L}/u.test(t) && kept.has(t.toLowerCase())) out.add(t);
    }
  return [...out];
}
