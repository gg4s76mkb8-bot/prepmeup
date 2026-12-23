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
      const { data } = await worker.recognize(uris[i]);
      out.push(cleanOcr(data.text));
    }
    return out;
  } finally {
    void worker.terminate();
  }
}

/** Typische Bildschirmreste entfernen (Uhrzeit, Akku, einzelne Zeichen) */
export function cleanOcr(t: string): string {
  return t
    .split('\n')
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter((l) => l.length > 1 && !/^\d{1,2}[:.]\d{2}(\s|$)/.test(l) && !/^[^\p{L}\d]+$/u.test(l))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
