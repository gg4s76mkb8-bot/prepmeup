/**
 * Rezeptbereich im Foto finden (Zettel, Karte, Buchseite) – reine Bildanalyse ohne Plattform-APIs.
 *
 * Warum? Ein Foto zeigt meist mehr als das Rezept: Karton, Tisch, Schatten, ein zweites Blatt,
 * bei Screenshots aus der Fotomediathek auch Uhrzeit, Datum, Knöpfe und Vorschaubilder.
 * Liest die Texterkennung das ganze Bild, entstehen aus diesen Strukturen Buchstabenfolgen.
 *
 * Vorgehen:
 * 1. Bild verkleinern (Analyse auf ~360 px), Helligkeit je Pixel.
 * 2. Helle, gleichmäßige Flächen (Papier) mit Otsu-Schwelle trennen, schmale Brücken öffnen.
 * 3. Zusammenhängende Flächen; je Fläche „Tinte“ zählen = dunkle Striche, die vom Papier umschlossen sind.
 *    Ein leeres weißes Blatt oder eine Wand hat keine Tinte, der Rezeptzettel schon.
 * 4. Vier Ecken der besten Fläche (auch schräg fotografiert) ⇒ perspektivisch entzerren.
 */

export type Pt = { x: number; y: number };
/** Ecken im Uhrzeigersinn: oben links, oben rechts, unten rechts, unten links – in Bildpixeln */
export type Quad = [Pt, Pt, Pt, Pt];
export type Pixels = { data: Uint8ClampedArray | Uint8Array; width: number; height: number };

export type DocArea = {
  quad: Quad;
  /** Anteil der Bildfläche */
  coverage: number;
  /** 0–1: wie sicher es ein beschriftetes Dokument ist */
  confidence: number;
};

const ANALYSIS = 360;

function luma(px: Pixels, scale: number, w: number, h: number): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      // Mittel über den Block, damit feine Muster nicht als Kanten zählen
      let s = 0;
      let n = 0;
      const x0 = Math.floor(x * scale);
      const y0 = Math.floor(y * scale);
      const step = Math.max(1, Math.floor(scale / 2));
      for (let yy = y0; yy < Math.min(px.height, Math.floor((y + 1) * scale)); yy += step)
        for (let xx = x0; xx < Math.min(px.width, Math.floor((x + 1) * scale)); xx += step) {
          const i = (yy * px.width + xx) * 4;
          s += 0.299 * px.data[i] + 0.587 * px.data[i + 1] + 0.114 * px.data[i + 2];
          n++;
        }
      out[y * w + x] = n ? s / n : 0;
    }
  return out;
}

function otsu(v: Uint8Array, mask?: (i: number) => boolean): number {
  const hist = new Array(256).fill(0);
  let total = 0;
  for (let i = 0; i < v.length; i++) if (!mask || mask(i)) (hist[v[i]]++, total++);
  let sum = 0;
  for (let t = 0; t < 256; t++) sum += t * hist[t];
  let sumB = 0;
  let wB = 0;
  let best = 0;
  let thr = 128;
  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (!wB) continue;
    const wF = total - wB;
    if (!wF) break;
    sumB += t * hist[t];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) ** 2;
    if (between > best) {
      best = between;
      thr = t;
    }
  }
  return thr;
}

function morph(m: Uint8Array, w: number, h: number, r: number, grow: boolean): Uint8Array {
  // getrennt horizontal/vertikal (Quadrat als Strukturelement)
  const pass = (src: Uint8Array, dx: number, dy: number) => {
    const out = new Uint8Array(w * h);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        let v = grow ? 0 : 1;
        for (let k = -r; k <= r; k++) {
          const xx = x + k * dx;
          const yy = y + k * dy;
          const s = xx < 0 || yy < 0 || xx >= w || yy >= h ? 0 : src[yy * w + xx];
          if (grow ? s : !s) {
            v = grow ? 1 : 0;
            break;
          }
        }
        out[y * w + x] = v;
      }
    return out;
  };
  return pass(pass(m, 1, 0), 0, 1);
}

type Comp = { pixels: number[]; x0: number; y0: number; x1: number; y1: number };

function components(m: Uint8Array, w: number, h: number): Comp[] {
  const label = new Int32Array(w * h).fill(-1);
  const out: Comp[] = [];
  const stack: number[] = [];
  for (let i = 0; i < m.length; i++) {
    if (!m[i] || label[i] >= 0) continue;
    const c: Comp = { pixels: [], x0: w, y0: h, x1: 0, y1: 0 };
    label[i] = out.length;
    stack.push(i);
    while (stack.length) {
      const p = stack.pop()!;
      c.pixels.push(p);
      const x = p % w;
      const y = (p - x) / w;
      if (x < c.x0) c.x0 = x;
      if (x > c.x1) c.x1 = x;
      if (y < c.y0) c.y0 = y;
      if (y > c.y1) c.y1 = y;
      for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1])
        if (q >= 0 && m[q] && label[q] < 0) {
          label[q] = out.length;
          stack.push(q);
        }
    }
    out.push(c);
  }
  return out;
}

const area = (q: Quad) => {
  let s = 0;
  for (let i = 0; i < 4; i++) s += q[i].x * q[(i + 1) % 4].y - q[(i + 1) % 4].x * q[i].y;
  return Math.abs(s) / 2;
};

/**
 * Bereich des Rezepts im Bild. `undefined`, wenn kein abgegrenztes Dokument erkennbar ist
 * oder es (fast) das ganze Bild füllt – dann wird das Bild unverändert gelesen.
 */
export function findDocument(px: Pixels): DocArea | undefined {
  const scale = Math.max(1, Math.max(px.width, px.height) / ANALYSIS);
  const w = Math.max(1, Math.round(px.width / scale));
  const h = Math.max(1, Math.round(px.height / scale));
  const L = luma(px, scale, w, h);
  // sehr dunkle Bereiche (Bedienleisten, Schatten) zählen nicht zur Schwellenwahl
  const thr = Math.max(110, otsu(L, (i) => L[i] > 40));
  let mask: Uint8Array = new Uint8Array(w * h);
  for (let i = 0; i < L.length; i++) mask[i] = L[i] > thr ? 1 : 0;
  // Schrift schließen (dunkle Striche im Papier), dann schmale Verbindungen zu anderen hellen Flächen öffnen
  const closed = morph(morph(mask, w, h, 2, true), w, h, 2, false);
  mask = morph(morph(closed, w, h, 3, false), w, h, 3, true);

  let best: (DocArea & { score: number }) | undefined;
  for (const c of components(mask, w, h)) {
    const a = c.pixels.length;
    if (a < w * h * 0.03) continue;
    // Tinte: dunkle Pixel innerhalb der Fläche (in der geschlossenen Maske hell, im Original dunkel)
    let ink = 0;
    let sum = 0;
    for (const p of c.pixels) sum += L[p];
    const mean = sum / a;
    for (const p of c.pixels) if (L[p] < mean - 38) ink++;
    const inkRatio = ink / a;
    let tl = c.pixels[0], tr = tl, br = tl, bl = tl;
    const sx = (p: number) => p % w;
    const sy = (p: number) => Math.floor(p / w);
    for (const p of c.pixels) {
      const x = sx(p), y = sy(p);
      if (x + y < sx(tl) + sy(tl)) tl = p;
      if (x + y > sx(br) + sy(br)) br = p;
      if (x - y > sx(tr) - sy(tr)) tr = p;
      if (x - y < sx(bl) - sy(bl)) bl = p;
    }
    const q: Quad = [tl, tr, br, bl].map((p) => ({ x: sx(p), y: sy(p) })) as Quad;
    const qa = area(q);
    const fill = qa ? Math.min(1, a / qa) : 0; // Viereck gut ausgefüllt = rechteckiges Blatt
    const coverage = a / (w * h);
    const inkScore = Math.min(1, inkRatio / 0.02);
    const score = a * (0.15 + inkScore) * fill * fill;
    const confidence = Math.min(1, inkScore * fill * (coverage > 0.06 ? 1 : coverage / 0.06));
    if (!best || score > best.score)
      best = {
        score,
        coverage,
        confidence,
        // Ecken leicht nach außen, damit Schrift am Rand nicht abgeschnitten wird
        quad: grow(q, 0.025).map((p) => ({ x: Math.max(0, Math.min(px.width, p.x * scale)), y: Math.max(0, Math.min(px.height, p.y * scale)) })) as Quad,
      };
  }
  if (!best || best.confidence < 0.35 || best.coverage > 0.82) return undefined;
  // Digitale Flächen (App-Oberfläche, Screenshot einer Website) sind pixelgenau gleichmäßig, fotografiertes Papier nie:
  // dann nicht zuschneiden – Screenshots werden als Ganzes gelesen.
  if (flatness(px, best.quad) > 0.65) return undefined;
  const { score: _score, ...doc } = best;
  return doc;
}

/** Anteil benachbarter Pixel mit (fast) identischer Farbe im Bereich – hoch bei digitalen Oberflächen */
export function flatness(px: Pixels, q: Quad): number {
  const xs = q.map((p) => p.x);
  const ys = q.map((p) => p.y);
  const x0 = Math.floor(Math.min(...xs) + (Math.max(...xs) - Math.min(...xs)) * 0.1);
  const x1 = Math.floor(Math.max(...xs) - (Math.max(...xs) - Math.min(...xs)) * 0.1);
  const y0 = Math.floor(Math.min(...ys) + (Math.max(...ys) - Math.min(...ys)) * 0.1);
  const y1 = Math.floor(Math.max(...ys) - (Math.max(...ys) - Math.min(...ys)) * 0.1);
  if (x1 - x0 < 4 || y1 - y0 < 4) return 0;
  let same = 0;
  let n = 0;
  const step = Math.max(1, Math.floor(Math.sqrt(((x1 - x0) * (y1 - y0)) / 4000)));
  for (let y = y0; y < y1; y += step)
    for (let x = x0; x < x1 - 1; x += step) {
      const i = (y * px.width + x) * 4;
      const d = Math.abs(px.data[i] - px.data[i + 4]) + Math.abs(px.data[i + 1] - px.data[i + 5]) + Math.abs(px.data[i + 2] - px.data[i + 6]);
      if (d <= 1) same++;
      n++;
    }
  return n ? same / n : 0;
}

function grow(q: Quad, f: number): Quad {
  const cx = q.reduce((s, p) => s + p.x, 0) / 4;
  const cy = q.reduce((s, p) => s + p.y, 0) / 4;
  return q.map((p) => ({ x: p.x + (p.x - cx) * f * 2, y: p.y + (p.y - cy) * f * 2 })) as Quad;
}

/** Homographie, die die Einheitsrechteck-Ecken (0,0),(1,0),(1,1),(0,1) auf das Viereck abbildet */
function unitToQuad(q: Quad): number[] {
  const [p0, p1, p2, p3] = q;
  const dx1 = p1.x - p2.x, dx2 = p3.x - p2.x, dx3 = p0.x - p1.x + p2.x - p3.x;
  const dy1 = p1.y - p2.y, dy2 = p3.y - p2.y, dy3 = p0.y - p1.y + p2.y - p3.y;
  const den = dx1 * dy2 - dx2 * dy1 || 1e-9;
  const g = (dx3 * dy2 - dx2 * dy3) / den;
  const hh = (dx1 * dy3 - dx3 * dy1) / den;
  return [p1.x - p0.x + g * p1.x, p3.x - p0.x + hh * p3.x, p0.x, p1.y - p0.y + g * p1.y, p3.y - p0.y + hh * p3.y, p0.y, g, hh];
}

/** Zielgröße des entzerrten Dokuments (mittlere Kantenlängen, höchstens `max` px) */
export function warpSize(q: Quad, max = 2000): { w: number; h: number } {
  const d = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
  let w = (d(q[0], q[1]) + d(q[3], q[2])) / 2;
  let h = (d(q[0], q[3]) + d(q[1], q[2])) / 2;
  const f = Math.min(1, max / Math.max(w, h));
  w = Math.max(1, Math.round(w * f));
  h = Math.max(1, Math.round(h * f));
  return { w, h };
}

/** Perspektivisch entzerren: Viereck aus `src` ⇒ Rechteck w×h (bilinear) */
export function warpQuad(src: Pixels, q: Quad, w: number, h: number): Uint8ClampedArray<ArrayBuffer> {
  const H = unitToQuad(q);
  const out = new Uint8ClampedArray(w * h * 4);
  const sw = src.width, sh = src.height, d = src.data;
  for (let y = 0; y < h; y++) {
    const v = (y + 0.5) / h;
    for (let x = 0; x < w; x++) {
      const u = (x + 0.5) / w;
      const z = H[6] * u + H[7] * v + 1;
      const fx = Math.min(sw - 1.001, Math.max(0, (H[0] * u + H[1] * v + H[2]) / z - 0.5));
      const fy = Math.min(sh - 1.001, Math.max(0, (H[3] * u + H[4] * v + H[5]) / z - 0.5));
      const x0 = fx | 0, y0 = fy | 0, ax = fx - x0, ay = fy - y0;
      const i00 = (y0 * sw + x0) * 4, i10 = i00 + 4, i01 = i00 + sw * 4, i11 = i01 + 4;
      const o = (y * w + x) * 4;
      for (let c = 0; c < 3; c++)
        out[o + c] = (d[i00 + c] * (1 - ax) + d[i10 + c] * ax) * (1 - ay) + (d[i01 + c] * (1 - ax) + d[i11 + c] * ax) * ay;
      out[o + 3] = 255;
    }
  }
  return out;
}

/** Ecken für die manuelle Auswahl: ganzes Bild mit kleinem Rand */
export const fullQuad = (w: number, h: number, inset = 0): Quad => [
  { x: inset * w, y: inset * h },
  { x: w - inset * w, y: inset * h },
  { x: w - inset * w, y: h - inset * h },
  { x: inset * w, y: h - inset * h },
];
