import { Platform } from 'react-native';

/**
 * Texterkennung für Screenshots (nur Web-Version): Tesseract liegt unter /ocr/ in der App selbst
 * (inkl. deutscher Sprachdaten) – es wird nichts an fremde Server geschickt.
 * Die iPhone-/iPad-App nutzt stattdessen „Live Text“ (Text im Screenshot markieren und kopieren).
 */
export const OCR_AVAILABLE = Platform.OS === 'web' && typeof document !== 'undefined';

type TesseractWorker = { recognize: (img: string) => Promise<{ data: { text: string } }>; terminate: () => Promise<unknown> };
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
export async function recognizeImages(uris: string[], onStep?: (i: number) => void): Promise<string[]> {
  const T = await loadLib();
  const b = base();
  const worker = await T.createWorker('deu', 1, { workerPath: b + 'worker.min.js', corePath: b, langPath: b, gzip: false, workerBlobURL: false });
  try {
    const out: string[] = [];
    for (let i = 0; i < uris.length; i++) {
      onStep?.(i);
      const { data } = await worker.recognize(await prepare(uris[i]));
      out.push(cleanOcr(data.text));
    }
    return out;
  } finally {
    void worker.terminate();
  }
}

/**
 * Bild für die Erkennung vorbereiten: auf ≥ 1600 px Breite vergrößern, Graustufen, Kontrast strecken.
 * Hellgraue, kleine Mengenangaben in App-Screenshots werden so deutlich zuverlässiger gelesen.
 */
async function prepare(uri: string): Promise<string> {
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
    const d = px.data;
    let lo = 255;
    let hi = 0;
    for (let i = 0; i < d.length; i += 4) {
      const y = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      d[i] = y;
      if (y < lo) lo = y;
      if (y > hi) hi = y;
    }
    // dunkler Hintergrund (Dunkelmodus): umkehren, damit Text dunkel auf hell steht
    let sum = 0;
    for (let i = 0; i < d.length; i += 64) sum += d[i];
    const dark = sum / (d.length / 64) < 110;
    const span = Math.max(1, hi - lo);
    for (let i = 0; i < d.length; i += 4) {
      let v = ((d[i] - lo) / span) * 255;
      // Dunkelmodus: umkehren; die nun hellgrauen Karten werden weiß, Text bleibt dunkel
      if (dark) v = Math.min(255, ((255 - v) * 255) / 175);
      // Gamma < 1 dunkelt Grautöne ab: graue Mengen werden kräftiger, weißer Hintergrund bleibt weiß
      v = 255 * Math.pow(v / 255, 1.8);
      d[i] = d[i + 1] = d[i + 2] = v;
    }
    g.putImageData(px, 0, 0);
    return c.toDataURL('image/png');
  } catch {
    return uri;
  }
}

/** Typische Bildschirmreste entfernen (Uhrzeit, Akku, einzelne Zeichen) */
export function cleanOcr(t: string): string {
  return t
    .split('\n')
    .map((l) => l.replace(/\s+/g, ' ').trim())
    // einzelne Ziffern/Brüche bleiben (Menge unter dem Zutatennamen, z. B. „1“)
    .filter((l) => (l.length > 1 || /^[\d½¼¾]$/.test(l)) && !/^\d{1,2}[:.]\d{2}(\s|$)/.test(l) && !/^[^\p{L}\d½¼¾]+$/u.test(l))
    .map(fixOcr)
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
    .replace(/(^|\s)(\d+(?:[.,]\d+)?)\s?q(?=\s*(,|$))/g, '$1$2 g')
    .replace(/(^|\s)(\d{2,3})9g(?=\s|$)/g, '$1$2 g')
    .replace(/(^|\s)(\d+(?:[.,]\d+)?)\s9(?=\s*(,|$))/g, '$1$2 g')
    .replace(/(\d)\s*[A-Za-z]?\s*(Portionen|Personen|Portion)\b/g, '$1 $2')
    .replace(/(^|\s)(\d{2,3})9$/g, (m, sp, n) => (Number(n) >= 1 ? `${sp}${n} g` : m))
    .replace(/(^|\s)(\d+(?:[.,]\d+)?)(g|kg|ml|TL|EL)(?=\s|$)/g, '$1$2 $3');
}
