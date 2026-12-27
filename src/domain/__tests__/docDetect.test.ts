import { Quad, findDocument, warpQuad } from '../docDetect';

/** Testbild: Karton-Hintergrund, schräger beschrifteter Zettel, daneben ein leeres weißes Blatt */
function scene(w = 600, h = 900) {
  const data = new Uint8ClampedArray(w * h * 4);
  const note: Quad = [{ x: 120, y: 160 }, { x: 470, y: 210 }, { x: 430, y: 560 }, { x: 80, y: 510 }];
  const inside = (q: Quad, x: number, y: number) => {
    let s = 0;
    for (let i = 0; i < 4; i++) {
      const a = q[i], b = q[(i + 1) % 4];
      const c = (b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x);
      s += c > 0 ? 1 : -1;
    }
    return Math.abs(s) === 4;
  };
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      let c = [150 + ((x * 7 + y * 3) % 17), 118, 86]; // Karton mit leichter Struktur
      if (y < 60) c = [5, 5, 5]; // dunkle Bedienleiste
      if (x > 260 && y > 640 && y < 860) c = [228, 228, 232]; // leeres weißes Blatt
      if (inside(note, x, y)) {
        c = [236, 232, 186]; // gelber Zettel
        // Schriftzeilen
        if ((y - 220) % 50 < 6 && ((x / 9) | 0) % 3 !== 0 && x > 140 && x < 400) c = [40, 40, 90];
      }
      // Kamerarauschen (fotografiertes Papier ist nie pixelgenau gleichmäßig)
      const n = ((x * 31 + y * 17) % 7) - 3;
      data.set([c[0] + n, c[1] + n, c[2] + n, 255], o);
    }
  return { data, width: w, height: h, note };
}

describe('Rezeptbereich im Foto', () => {
  it('findet den beschrifteten Zettel, nicht das leere Blatt oder den Hintergrund', () => {
    const s = scene();
    const d = findDocument(s)!;
    expect(d).toBeDefined();
    d.quad.forEach((p, i) => {
      expect(Math.abs(p.x - s.note[i].x)).toBeLessThan(30);
      expect(Math.abs(p.y - s.note[i].y)).toBeLessThan(30);
    });
    expect(d.confidence).toBeGreaterThan(0.5);
  });

  it('entzerrt das Viereck zu einem Rechteck (Ecken landen in den Ecken)', () => {
    const s = scene();
    const out = warpQuad(s, s.note, 100, 100);
    const px = (x: number, y: number) => Array.from(out.slice((y * 100 + x) * 4, (y * 100 + x) * 4 + 3));
    // alle vier Ecken liegen auf dem gelben Zettel
    for (const [x, y] of [[2, 2], [97, 2], [97, 97], [2, 97]]) expect(px(x, y)[2]).toBeLessThan(200);
    expect(px(50, 95)[0]).toBeGreaterThan(200);
  });

  it('Seite oder Screenshot füllt das Bild ⇒ kein Zuschnitt', () => {
    const w = 300, h = 400;
    const data = new Uint8ClampedArray(w * h * 4).fill(245);
    for (let y = 40; y < 360; y += 30) for (let x = 30; x < 260; x++) if (((x / 7) | 0) % 2) data.set([20, 20, 20, 255], ((y + (x % 3)) * w + x) * 4);
    expect(findDocument({ data, width: w, height: h })).toBeUndefined();
  });

  it('Screenshot einer App (pixelgenau gleichmäßige Flächen) ⇒ kein Zuschnitt, auch mit dunklen Leisten', () => {
    const w = 300, h = 600;
    const data = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        let c = y < 60 || y > 480 ? 10 : 250;
        if (y > 120 && y < 400 && (y - 120) % 30 < 5 && ((x / 6) | 0) % 2 && x > 30 && x < 250) c = 30;
        data.set([c, c, c, 255], (y * w + x) * 4);
      }
    expect(findDocument({ data, width: w, height: h })).toBeUndefined();
  });

  it('Bild ohne Dokument (Foto, Muster) ⇒ kein Zuschnitt', () => {
    const w = 300, h = 300;
    const data = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) data.set([120 + (i % 37), 80 + (i % 23), 60, 255], i * 4);
    expect(findDocument({ data, width: w, height: h })).toBeUndefined();
  });
});
