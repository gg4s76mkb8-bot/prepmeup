import { Platform } from 'react-native';
import { matchFood } from '../domain/foods';

/**
 * Texterkennung für Screenshots (nur Web-Version): Tesseract liegt unter /ocr/ in der App selbst
 * (inkl. deutscher Sprachdaten) – es wird nichts an fremde Server geschickt.
 * Die iPhone-/iPad-App nutzt stattdessen „Live Text“ (Text im Screenshot markieren und kopieren).
 */
export const OCR_AVAILABLE = Platform.OS === 'web' && typeof document !== 'undefined';

type TessWord = { text: string; confidence: number };
type TessLine = { text: string; confidence: number; words: TessWord[] };
type TessData = { text: string; blocks?: { paragraphs: { lines: TessLine[] }[] }[] | null };
type TesseractWorker = { recognize: (img: string, opts?: Record<string, unknown>, out?: Record<string, boolean>) => Promise<{ data: TessData }>; terminate: () => Promise<unknown> };

/** Ergebnis je Screenshot: bereinigter Text (für die Vorschau) und unveränderter Rohtext („Originaltext anzeigen“) */
export interface OcrResult {
  text: string;
  raw: string;
}

/** Erkannte Zeile mit Sicherheit (0–100) je Wort – Grundlage für das Aussortieren von Bildinhalten */
export interface OcrLine {
  text: string;
  conf: number;
  words: { text: string; conf: number }[];
}
type TesseractGlobal = { createWorker: (lang: string, oem: number, opts: Record<string, unknown>) => Promise<TesseractWorker> };

const base = () => new URL('ocr/', location.href.replace(/[?#].*$/, '').replace(/[^/]*$/, '')).toString();

let loading: Promise<TesseractGlobal> | undefined;
function loadLib(): Promise<TesseractGlobal> {
  const w = window as unknown as { Tesseract?: TesseractGlobal };
  if (w.Tesseract) return Promise.resolve(w.Tesseract);
  loading ??= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = base() + 'tesseract.min.js';
    s.onload = () => (w.Tesseract ? resolve(w.Tesseract) : reject(new Error('Texterkennung nicht verfügbar')));
    s.onerror = () => {
      loading = undefined;
      reject(new Error('Texterkennung konnte nicht geladen werden'));
    };
    document.head.appendChild(s);
  });
  return loading;
}

/** Text aus mehreren Bildern lesen – in der gewählten Reihenfolge; onStep(i) vor jedem Bild */
export async function recognizeImages(uris: string[], onStep?: (i: number) => void): Promise<OcrResult[]> {
  const T = await loadLib();
  const b = base();
  const worker = await T.createWorker('deu', 1, { workerPath: b + 'worker.min.js', corePath: b, langPath: b, gzip: false, workerBlobURL: false });
  try {
    const out: OcrResult[] = [];
    for (let i = 0; i < uris.length; i++) {
      onStep?.(i);
      const { data } = await worker.recognize(await prepare(uris[i]), {}, { text: true, blocks: true });
      const lines: OcrLine[] = (data.blocks ?? []).flatMap((b) =>
        b.paragraphs.flatMap((p) => p.lines.map((l) => ({ text: l.text.trim(), conf: l.confidence, words: l.words.map((w) => ({ text: w.text, conf: w.confidence })) }))),
      );
      out.push({ text: lines.length ? cleanOcrLines(lines) : cleanOcr(data.text), raw: data.text.trim() });
    }
    return out;
  } finally {
    void worker.terminate();
  }
}

/**
 * Bild für die Erkennung vorbereiten: auf ≥ 1600 px Breite vergrößern und örtlich binarisieren.
 * App-Screenshots mischen helle Schrift auf farbigen Kacheln, dunkle Schrift auf hellem Grund,
 * Dunkelmodus und graue Mengenangaben – entscheidend ist, ob sich ein Punkt von seiner Umgebung abhebt.
 */
export async function prepare(uri: string): Promise<string> {
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = uri;
    await img.decode();
    const scale = Math.min(3, Math.max(1, 1600 / img.naturalWidth));
    const w = Math.round(img.naturalWidth * scale);
    const h = Math.round(img.naturalHeight * scale);
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true });
    if (!g) return uri;
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, 0, 0, w, h);
    const px = g.getImageData(0, 0, w, h);
    binarizeLocal(px.data, w, h);
    g.putImageData(px, 0, 0);
    return c.toDataURL('image/png');
  } catch {
    return uri;
  }
}

/**
 * Örtliche Binarisierung (beide Polaritäten): Schrift = Punkte, die deutlich heller oder dunkler sind als
 * der Mittelwert ihrer Umgebung → schwarz auf weiß. Gleichmäßige Flächen (Kacheln, Hintergrund) werden weiß.
 */
export function binarizeLocal(d: Uint8ClampedArray, w: number, h: number, radius = 60, minDiff = 28) {
  const y = new Float32Array(w * h);
  for (let i = 0, j = 0; j < y.length; i += 4, j++) y[j] = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
  // Integralbild für den Umgebungsmittelwert
  const W = w + 1;
  const integ = new Float64Array(W * (h + 1));
  for (let r = 0; r < h; r++) {
    let row = 0;
    for (let c = 0; c < w; c++) {
      row += y[r * w + c];
      integ[(r + 1) * W + c + 1] = integ[r * W + c + 1] + row;
    }
  }
  const box = (I: Float64Array, r0: number, r1: number, c0: number, c1: number) => I[r1 * W + c1] - I[r0 * W + c1] - I[r1 * W + c0] + I[r0 * W + c0];
  // 1. Durchgang: Punkte, die deutlich vom Umgebungsmittel abweichen, sind vermutlich Schrift
  const bgSum = new Float64Array(W * (h + 1));
  const bgCnt = new Float64Array(W * (h + 1));
  for (let r = 0; r < h; r++) {
    const r0 = Math.max(0, r - radius);
    const r1 = Math.min(h, r + radius + 1);
    let rs = 0;
    let rc = 0;
    for (let c = 0; c < w; c++) {
      const c0 = Math.max(0, c - radius);
      const c1 = Math.min(w, c + radius + 1);
      const mean = box(integ, r0, r1, c0, c1) / ((r1 - r0) * (c1 - c0));
      const v = y[r * w + c];
      if (Math.abs(v - mean) <= minDiff) {
        rs += v;
        rc++;
      }
      bgSum[(r + 1) * W + c + 1] = bgSum[r * W + c + 1] + rs;
      bgCnt[(r + 1) * W + c + 1] = bgCnt[r * W + c + 1] + rc;
    }
  }
  // 2. Durchgang: Abstand zum Hintergrund (Mittel ohne Schriftpunkte) – keine grauen Höfe neben dunkler Schrift,
  // helle Schrift auf farbigen Kacheln wird genauso dunkel wie dunkle Schrift auf hellem Grund
  for (let r = 0; r < h; r++) {
    const r0 = Math.max(0, r - radius);
    const r1 = Math.min(h, r + radius + 1);
    for (let c = 0; c < w; c++) {
      const c0 = Math.max(0, c - radius);
      const c1 = Math.min(w, c + radius + 1);
      const cnt = box(bgCnt, r0, r1, c0, c1);
      const bg = cnt > 0 ? box(bgSum, r0, r1, c0, c1) / cnt : box(integ, r0, r1, c0, c1) / ((r1 - r0) * (c1 - c0));
      // weich statt hart: Kantenglättung der Schrift bleibt erhalten (Tesseract binarisiert selbst)
      const v = 255 - Math.min(255, Math.max(0, Math.abs(y[r * w + c] - bg) - minDiff / 2) * (255 / (minDiff * 2.5)));
      const k = (r * w + c) * 4;
      d[k] = d[k + 1] = d[k + 2] = v;
      d[k + 3] = 255;
    }
  }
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
  return /\p{L}{4,}/u.test(l) || /^(ei|öl|eis|tee|kiwi)$/i.test(l.trim());
}

/** Bedienelemente aus App-Screenshots (Bring! u. a.), die nie Rezeptinhalt sind – auch mit Symbolresten davor/dahinter */
const APP_BUTTONS = /(?:ausgewählte liste|\d+\s*artikel hinzufügen|alle artikel hinzufügen|(?:zur|auf die) (?:einkaufs)?liste hinzufügen|öffne website|website öffnen|artikel zur liste|rezept teilen|zur einkaufsliste)/i;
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
  let l = fixOcr(stripJunk(line.replace(/\s+/g, ' ').trim().replace(/^A(?=\s+Portionen\b)/, '4')));
  if (APP_BUTTONS.test(l)) return null;
  // „4 Portionen C) &)“ – Portionsangabe aus dem Bedienelement behalten, Symbolreste weg
  const serv = l.match(/^(?:\S{0,3}\s)?(\d+\s*(?:Portionen|Personen|Portion|Stück|Stücke))\b/i);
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
      if (w.conf < 40) return !(/^(?:\p{Ll}{4,}|\p{Lu}\p{Ll}{3,})$/u.test(t) && (line.conf >= 70 || (words.length <= 2 && /^\p{Lu}/u.test(t) && !!matchFood(t))));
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
    const foodWord = rest.length <= 3 && rest.some((w) => /^\p{Lu}\p{Ll}{3,}$/u.test(w.text) && !!matchFood(w.text));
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
    .replace(/(^|\s)(\d+(?:[.,]\d+)?)(g|kg|ml|TL|EL)(?=\s|$)/g, '$1$2 $3');
}
