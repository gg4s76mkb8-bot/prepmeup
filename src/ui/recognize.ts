import { Platform } from 'react-native';
import { Pixels, Quad, findDocument, warpQuad, warpSize } from '../domain/docDetect';
import type { ScanPage } from '../domain/recipeScan';
import { VisionRecipe, visionToPage } from '../domain/visionRecipe';
import { AiTextRecipe, aiToText } from '../domain/textAi';
import { getBackend } from '../sync/firebase';
import { OCR_AVAILABLE, recognizeImages } from './ocr';

/**
 * Gemeinsame Bilderkennung für alle Rezeptquellen (Neues Rezept aus Foto, Entwurf ergänzen, Screenshot- und Bring!-Import).
 *
 * 1. Rezeptbereich finden (Zettel, Karte, Buchseite) und perspektivisch entzerren – Hintergrund, Bedienelemente der
 *    Fotomediathek und Vorschaubilder fallen weg. Der Ausschnitt lässt sich von Hand anpassen.
 * 2. Lesen:
 *    - KI-Bilderkennung (Server `EXPO_PUBLIC_VISION_URL`, nur angemeldet): das Modell liest den Ausschnitt selbst –
 *      auch Handschrift – und gliedert ihn. Der API-Schlüssel liegt nur auf dem Server.
 *    - sonst Texterkennung auf dem Gerät (Tesseract, Web) – gut für Druck und Screenshots, nicht für Handschrift.
 * 3. Beide Wege liefern Seiten für dieselbe Aufbereitung (recipeScan).
 */

export const VISION_URL = (process.env.EXPO_PUBLIC_VISION_URL ?? '').trim() || undefined;

export interface ScanImage {
  uri: string;
  width: number;
  height: number;
  /** gewählter Rezeptbereich (Bildpixel); fehlt ⇒ ganzes Bild */
  quad?: Quad;
  /** automatisch erkannt (für „Rezeptbereich erkannt“) */
  auto?: boolean;
}

export type Engine = 'ai' | 'ocr';

/** KI-Erkennung nutzbar? (Server eingerichtet und angemeldet) */
export function visionReady(): boolean {
  if (!VISION_URL) return false;
  try {
    return !!getBackend()?.auth.currentUser;
  } catch {
    return false;
  }
}

/** Bilderkennung überhaupt möglich (KI oder Texterkennung auf dem Gerät)? */
export const canRead = () => visionReady() || OCR_AVAILABLE;

const isWeb = Platform.OS === 'web' && typeof document !== 'undefined';

async function loadImg(uri: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.decoding = 'async';
  img.src = uri;
  await img.decode();
  return img;
}

function pixelsOf(img: HTMLImageElement, max: number): { px: Pixels; scale: number } {
  const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(img.naturalWidth * scale));
  c.height = Math.max(1, Math.round(img.naturalHeight * scale));
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(img, 0, 0, c.width, c.height);
  const d = g.getImageData(0, 0, c.width, c.height);
  return { px: { data: d.data, width: c.width, height: c.height }, scale };
}

/** Bild öffnen und Rezeptbereich automatisch erkennen */
export async function analyzeImage(uri: string, size?: { width?: number; height?: number }): Promise<ScanImage> {
  if (!isWeb) return { uri, width: size?.width ?? 0, height: size?.height ?? 0 };
  try {
    const img = await loadImg(uri);
    const { px, scale } = pixelsOf(img, 1400);
    const doc = findDocument(px);
    const quad = doc?.quad.map((p) => ({ x: p.x / scale, y: p.y / scale })) as Quad | undefined;
    return { uri, width: img.naturalWidth, height: img.naturalHeight, quad, auto: !!quad };
  } catch {
    return { uri, width: size?.width ?? 0, height: size?.height ?? 0 };
  }
}

/** Rezeptbereich als eigenes Bild (entzerrt) – Daten-URL */
export async function cropImage(s: ScanImage, opts: { max: number; type: 'image/jpeg' | 'image/png'; quality?: number }): Promise<string> {
  if (isWeb) {
    const img = await loadImg(s.uri);
    if (!s.quad) {
      const scale = Math.min(1, opts.max / Math.max(img.naturalWidth, img.naturalHeight));
      if (scale === 1 && opts.type === 'image/png') return s.uri;
      const c = document.createElement('canvas');
      c.width = Math.round(img.naturalWidth * scale);
      c.height = Math.round(img.naturalHeight * scale);
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
      return c.toDataURL(opts.type, opts.quality);
    }
    // Pixel in ausreichender Auflösung lesen, dann entzerren
    const { px, scale } = pixelsOf(img, Math.max(opts.max * 1.4, 1600));
    const q = s.quad.map((p) => ({ x: p.x * scale, y: p.y * scale })) as Quad;
    const { w, h } = warpSize(q, opts.max);
    const out = warpQuad(px, q, w, h);
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    c.getContext('2d')!.putImageData(new ImageData(out, w, h), 0, 0);
    return c.toDataURL(opts.type, opts.quality);
  }
  // App: rechteckiger Ausschnitt um das gewählte Viereck (die KI liest auch leicht schräge Aufnahmen)
  const IM = await import('expo-image-manipulator');
  const actions: import('expo-image-manipulator').Action[] = [];
  let w = s.width;
  let h = s.height;
  if (s.quad && s.width && s.height) {
    const xs = s.quad.map((p) => p.x);
    const ys = s.quad.map((p) => p.y);
    const x0 = Math.max(0, Math.floor(Math.min(...xs)));
    const y0 = Math.max(0, Math.floor(Math.min(...ys)));
    w = Math.min(s.width - x0, Math.ceil(Math.max(...xs)) - x0);
    h = Math.min(s.height - y0, Math.ceil(Math.max(...ys)) - y0);
    actions.push({ crop: { originX: x0, originY: y0, width: w, height: h } });
  }
  if (!w || Math.max(w, h) > opts.max) actions.push(w >= h || !w ? { resize: { width: opts.max } } : { resize: { height: opts.max } });
  const r = await IM.manipulateAsync(s.uri, actions, { compress: opts.quality ?? 0.85, format: IM.SaveFormat.JPEG, base64: true });
  return `data:image/jpeg;base64,${r.base64 ?? ''}`;
}

export class VisionError extends Error {}

async function readWithVision(images: ScanImage[]): Promise<ScanPage> {
  const user = getBackend()?.auth.currentUser;
  if (!VISION_URL || !user) throw new VisionError('Bilderkennung nicht verfügbar');
  // Bildgröße wie vom Modell empfohlen (lange Seite ≤ 1568 px), nur der Rezeptbereich verlässt das Gerät
  const payload = [];
  for (const s of images) {
    const url = await cropImage(s, { max: 1568, type: 'image/jpeg', quality: 0.85 });
    payload.push({ type: 'image/jpeg', data: url.slice(url.indexOf(',') + 1) });
  }
  const token = await user.getIdToken();
  let res: Response;
  try {
    res = await fetch(VISION_URL, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ images: payload }) });
  } catch {
    throw new VisionError('Bilderkennung nicht erreichbar – bitte Internetverbindung prüfen');
  }
  const body = (await res.json().catch(() => ({}))) as { result?: VisionRecipe; error?: string };
  if (!res.ok || !body.result) throw new VisionError(body.error || 'Bilderkennung gerade nicht erreichbar');
  return visionToPage(body.result);
}

/**
 * Eingefügten Rezepttext inhaltlich gliedern lassen (nur angemeldet, Server eingerichtet). Liefert einen einheitlich
 * gegliederten Text für die zentrale Analyse – oder wirft VisionError (dann gilt die Analyse auf dem Gerät).
 */
export async function analyzeTextWithAI(text: string, timeoutMs = 45000): Promise<string> {
  const user = getBackend()?.auth.currentUser;
  if (!VISION_URL || !user) throw new VisionError('Rezeptanalyse nicht verfügbar');
  const token = await user.getIdToken();
  const ctl = typeof AbortController !== 'undefined' ? new AbortController() : undefined;
  const timer = ctl ? setTimeout(() => ctl.abort(), timeoutMs) : undefined;
  let res: Response;
  try {
    res = await fetch(VISION_URL, { method: 'POST', signal: ctl?.signal, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ text: text.slice(0, 30000) }) });
  } catch {
    throw new VisionError('Rezeptanalyse nicht erreichbar');
  } finally {
    if (timer) clearTimeout(timer);
  }
  const body = (await res.json().catch(() => ({}))) as { result?: AiTextRecipe; error?: string };
  if (!res.ok || !body.result) throw new VisionError(body.error || 'Rezeptanalyse gerade nicht erreichbar');
  if (!body.result.recipe || !body.result.groups.some((g) => g.ingredients.length)) throw new VisionError('Kein Rezept erkannt');
  return aiToText(body.result);
}

/**
 * Bilder lesen. Mit KI: alle Bilder eines Rezepts in einer Anfrage (gemeinsam ausgewertet) ⇒ eine Seite.
 * Ohne KI (oder wenn sie ausfällt, im Web): je Bild eine Seite aus der Texterkennung auf dem Gerät.
 */
export async function readImages(images: ScanImage[], onStep?: (i: number) => void): Promise<{ pages: ScanPage[]; engine: Engine; notice?: string }> {
  let notice: string | undefined;
  if (visionReady()) {
    try {
      onStep?.(0);
      return { pages: [await readWithVision(images)], engine: 'ai' };
    } catch (e) {
      if (!OCR_AVAILABLE) throw e;
      notice = `${e instanceof Error ? e.message : 'Bilderkennung nicht verfügbar'} – Texterkennung auf dem Gerät verwendet.`;
    }
  }
  if (!OCR_AVAILABLE) throw new VisionError('Bilderkennung ist in der App nur angemeldet verfügbar – oder Text mit „Live Text“ kopieren und einfügen.');
  // Texterkennung auf dem Gerät: nur den Rezeptbereich lesen
  const uris: string[] = [];
  for (const s of images) uris.push(s.quad ? await cropImage(s, { max: 2400, type: 'image/png' }) : s.uri);
  return { pages: await recognizeImages(uris, onStep), engine: 'ocr', notice };
}

/**
 * Mahlzeitenfoto von der KI-Bilderkennung analysieren lassen (nur angemeldet, Server eingerichtet).
 * Es verlassen nur die verkleinerten Fotos (lange Seite ≤ 1568 px) und der optionale Hinweis das Gerät;
 * der Server speichert nichts. Nährwerte rechnet die App selbst (mealPhoto).
 */
export async function analyzeMeal(images: ScanImage[], note?: string, timeoutMs = 60000): Promise<import('../domain/mealPhoto').AiMeal> {
  const user = getBackend()?.auth.currentUser;
  if (!VISION_URL) throw new VisionError('Die Fotoanalyse ist in dieser Version noch nicht eingerichtet.');
  if (!user) throw new VisionError('Für die Fotoanalyse bitte anmelden – die KI-Bilderkennung läuft über dein Prepmeup-Konto.');
  const payload = [];
  for (const s of images) {
    const url = await cropImage(s, { max: 1568, type: 'image/jpeg', quality: 0.82 });
    payload.push({ type: 'image/jpeg', data: url.slice(url.indexOf(',') + 1) });
  }
  const token = await user.getIdToken();
  const ctl = typeof AbortController !== 'undefined' ? new AbortController() : undefined;
  const timer = ctl ? setTimeout(() => ctl.abort(), timeoutMs) : undefined;
  let res: Response;
  try {
    res = await fetch(VISION_URL, { method: 'POST', signal: ctl?.signal, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ mode: 'meal', images: payload, note: note?.trim() || undefined }) });
  } catch {
    throw new VisionError('Die Fotoanalyse ist gerade nicht erreichbar – bitte Internetverbindung prüfen und erneut versuchen.');
  } finally {
    if (timer) clearTimeout(timer);
  }
  const body = (await res.json().catch(() => ({}))) as { result?: import('../domain/mealPhoto').AiMeal; error?: string };
  if (res.status === 401) throw new VisionError('Deine Anmeldung ist abgelaufen – bitte neu anmelden und erneut versuchen.');
  if (res.status === 413) throw new VisionError('Die Fotos sind zu groß – bitte weniger oder kleinere Fotos wählen.');
  if (!res.ok || !body.result) throw new VisionError(body.error || 'Die Fotoanalyse ist gerade nicht erreichbar.');
  return body.result;
}
