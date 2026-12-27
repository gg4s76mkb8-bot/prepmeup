import { Platform } from 'react-native';
import { OcrLine, PageQuality, cleanOcr, cleanOcrLines, findColumns, pageQuality, readScore, unsureWords } from '../domain/ocrText';

export { cleanLine, cleanOcr, cleanOcrLines, fixOcr, isGibberish, mergeShots, similar } from '../domain/ocrText';
export type { OcrLine, PageQuality } from '../domain/ocrText';

/**
 * Texterkennung für Fotos und Screenshots (Web-Version): Tesseract (LSTM, deutsche Sprachdaten) liegt unter /ocr/
 * in der App selbst – es wird nichts an fremde Server geschickt.
 * Die iPhone-/iPad-App nutzt stattdessen „Live Text“ (Text im Bild markieren und kopieren).
 *
 * Ablauf je Bild: Größe normalisieren (kleine Screenshots vergrößern, große Kamerafotos verkleinern) →
 * örtlich binarisieren (ungleichmäßiges Licht, farbige Kacheln, Dunkelmodus) → lesen mit automatischer
 * Schräglagenkorrektur. Ist das Ergebnis schwach (Handschrift, blasser Druck, gedrehtes Bild), werden
 * weitere Leseversuche gemacht – feinere Kontrastschwelle, Originalbild, 90°/270° gedreht – und der Versuch mit
 * den meisten sicher gelesenen Buchstaben gewinnt. Bildinhalte (Fotos, Illustrationen, Muster) fallen über die
 * Sicherheitswerte weg.
 */
export const OCR_AVAILABLE = Platform.OS === 'web' && typeof document !== 'undefined';

type TessWord = { text: string; confidence: number; bbox?: { x0: number; y0: number; x1: number; y1: number } };
type TessLine = { text: string; confidence: number; words: TessWord[] };
type TessData = { text: string; blocks?: { paragraphs: { lines: TessLine[] }[] }[] | null };
type TesseractWorker = {
  recognize: (img: string, opts?: Record<string, unknown>, out?: Record<string, boolean>) => Promise<{ data: TessData }>;
  setParameters?: (p: Record<string, string>) => Promise<unknown>;
  terminate: () => Promise<unknown>;
};

/** Ergebnis je Bild: bereinigter Text (für die Vorschau), unveränderter Rohtext („Originaltext anzeigen“) und Lesbarkeit */
export interface OcrResult {
  text: string;
  raw: string;
  quality: PageQuality;
  /** unsicher gelesene Wörter im bereinigten Text */
  unsure: string[];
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

/** Vorbereitung eines Leseversuchs */
interface Variant {
  /** Drehung im Uhrzeigersinn */
  rotate?: 0 | 90 | 270;
  /** örtliche Binarisierung (Standard) oder nur Graustufen mit Kontrastdehnung */
  mode?: 'binarize' | 'faint' | 'gray';
}

const toLines = (data: TessData): OcrLine[] =>
  (data.blocks ?? []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines.map((l) => ({ text: l.text.trim(), conf: l.confidence, words: l.words.map((w) => ({ text: w.text, conf: w.confidence, box: w.bbox })) }))));

/** schwaches Ergebnis ⇒ weitere Leseversuche lohnen sich */
const weak = (lines: OcrLine[]) => {
  const q = pageQuality(lines, cleanOcrLines(lines));
  return q.letters < 40 || q.conf < 68;
};

/** Text aus mehreren Bildern lesen – in der gewählten Reihenfolge; onStep(i) vor jedem Bild */
export async function recognizeImages(uris: string[], onStep?: (i: number) => void): Promise<OcrResult[]> {
  const T = await loadLib();
  const b = base();
  const worker = await T.createWorker('deu', 1, { workerPath: b + 'worker.min.js', corePath: b, langPath: b, gzip: false, workerBlobURL: false });
  // feste Auflösung: Bilder werden auf Lesegröße gebracht, die Schätzung der Auflösung entfällt
  await worker.setParameters?.({ user_defined_dpi: '300' }).catch(() => undefined);
  try {
    const out: OcrResult[] = [];
    for (let i = 0; i < uris.length; i++) {
      onStep?.(i);
      const img = await loadImage(uris[i]);
      const read = async (v: Variant) => {
        const prep = prepareImage(img, v);
        const src = prep?.src ?? uris[i];
        const { data } = await worker.recognize(src, { rotateAuto: true }, { text: true, blocks: true });
        const lines = toLines(data);
        // Spaltensatz (Kochbuch): beide Spalten getrennt lesen, damit Zeilen nicht über die Spalten verschmelzen
        const cols = findColumns(lines);
        // nur für Tests: Zwischenergebnis der Layoutanalyse
        const dbg = (globalThis as { __ocrDebug?: unknown[] }).__ocrDebug;
        if (dbg) dbg.push({ cols, lines: lines.map((ln) => ({ t: ln.text, b: ln.words.map((w) => w.box && [w.box.x0, w.box.y0, w.box.x1, w.box.y1]) })) });
        if (!cols) return { data, lines };
        if (prep) cols.y1 = Math.min(cols.y1, prep.h);
        const region = async (left: number, width: number) =>
          toLines((await worker.recognize(src, { rotateAuto: true, rectangle: { left, top: cols.y0, width, height: cols.y1 - cols.y0 } }, { text: true, blocks: true })).data);
        const W = prep?.w ?? Math.max(...lines.flatMap((ln) => ln.words.map((w) => w.box?.x1 ?? 0))) + 1;
        const [l, r] = [await region(0, cols.x), await region(cols.x, Math.max(1, W - cols.x))];
        const mid = (ln: OcrLine) => {
          const ys = ln.words.filter((w) => w.box).map((w) => (w.box!.y0 + w.box!.y1) / 2);
          return ys.length ? ys.reduce((a, b) => a + b, 0) / ys.length : 0;
        };
        const above = lines.filter((ln) => mid(ln) < cols.y0);
        const below = lines.filter((ln) => mid(ln) > cols.y1);
        const all = [...above, ...l, ...r, ...below];
        return { data: { ...data, text: all.map((ln) => ln.text).join('\n') }, lines: all };
      };
      let best = await read({});
      if (img && weak(best.lines)) {
        // weitere Versuche nur bei schwachem Ergebnis: blasse Schrift/Handschrift, Fotos, gedrehte Bilder
        const tries: Variant[] = [{ mode: 'faint' }, { mode: 'gray' }, { rotate: 90 }, { rotate: 270 }];
        for (const v of tries) {
          const r = await read(v);
          if (readScore(r.lines) > readScore(best.lines) * 1.15) best = r;
          if (!weak(best.lines)) break;
        }
      }
      const text = best.lines.length ? cleanOcrLines(best.lines) : cleanOcr(best.data.text);
      out.push({ text, raw: best.data.text.trim(), quality: pageQuality(best.lines, text), unsure: unsureWords(best.lines, text) });
    }
    return out;
  } finally {
    void worker.terminate();
  }
}

async function loadImage(uri: string): Promise<HTMLImageElement | undefined> {
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = uri;
    await img.decode();
    return img;
  } catch {
    return undefined;
  }
}

/** Bild für einen Leseversuch vorbereiten (Größe, Drehung, Kontrast) – als PNG-Daten-URL */
function prepareImage(img: HTMLImageElement | undefined, v: Variant): { src: string; w: number; h: number } | undefined {
  if (!img) return undefined;
  try {
    // Lesegröße: kleine Screenshots ≥ 1600 px breit, große Kamerafotos höchstens 2400 px (schneller, weniger Rauschen)
    const nw = img.naturalWidth;
    const nh = img.naturalHeight;
    const scale = nw < 1600 ? Math.min(3, 1600 / nw) : Math.min(1, 2400 / Math.max(nw, nh * 0.75));
    const w = Math.round(nw * scale);
    const h = Math.round(nh * scale);
    const rot = v.rotate ?? 0;
    const c = document.createElement('canvas');
    c.width = rot ? h : w;
    c.height = rot ? w : h;
    const g = c.getContext('2d', { willReadFrequently: true });
    if (!g) return undefined;
    g.imageSmoothingQuality = 'high';
    if (rot) {
      g.translate(c.width / 2, c.height / 2);
      g.rotate((rot * Math.PI) / 180);
      g.drawImage(img, -w / 2, -h / 2, w, h);
      g.setTransform(1, 0, 0, 1, 0, 0);
    } else g.drawImage(img, 0, 0, w, h);
    const px = g.getImageData(0, 0, c.width, c.height);
    if (v.mode === 'gray') stretchGray(px.data);
    else if (v.mode === 'faint') binarizeLocal(px.data, c.width, c.height, 40, 14);
    else binarizeLocal(px.data, c.width, c.height);
    g.putImageData(px, 0, 0);
    return { src: c.toDataURL('image/png'), w: c.width, h: c.height };
  } catch {
    return undefined;
  }
}

/** Bild für die Erkennung vorbereiten (Standardversuch) – für Tests und bestehende Aufrufer */
export async function prepare(uri: string): Promise<string> {
  return prepareImage(await loadImage(uri), {})?.src ?? uri;
}

/** Graustufen mit Kontrastdehnung (1.–99. Perzentil) – für Fotos, bei denen die Binarisierung Schrift zerreißt */
export function stretchGray(d: Uint8ClampedArray) {
  const hist = new Uint32Array(256);
  const n = d.length / 4;
  const y = new Uint8ClampedArray(n);
  for (let i = 0, j = 0; j < n; i += 4, j++) {
    y[j] = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    hist[y[j]]++;
  }
  let lo = 0;
  let hi = 255;
  for (let acc = 0; lo < 255 && (acc += hist[lo]) < n * 0.01; lo++);
  for (let acc = 0; hi > 0 && (acc += hist[hi]) < n * 0.01; hi--);
  const span = Math.max(1, hi - lo);
  // überwiegend dunkel ⇒ helle Schrift auf dunklem Grund: umkehren
  let mean = 0;
  for (let j = 0; j < n; j++) mean += y[j];
  const invert = mean / n < 110;
  for (let i = 0, j = 0; j < n; i += 4, j++) {
    let v = ((y[j] - lo) * 255) / span;
    if (invert) v = 255 - v;
    d[i] = d[i + 1] = d[i + 2] = v;
    d[i + 3] = 255;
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
