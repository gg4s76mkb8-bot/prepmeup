"""
Prepmeup – App-Icons in beiden Farbschemata erzeugen (einmalig bzw. nach Änderungen ausführen):
    python3 tools/icons/gen.py

Form, Schrift (Plus Jakarta Sans ExtraBold), Rundungen, Abstände und Proportionen sind für beide
Varianten identisch – nur die Akzentfarbe (Logofeld und Punkt) wechselt:
  candy  → Candy Pink #F275A6 (Standard-Dateinamen, z. B. icon-192.png)
  harbor → Ocean Blue #5B91BF (Suffix „-harbor“, z. B. icon-192-harbor.png)
Hintergrund und „p“ sind immer Harbor Navy #214669.
"""
from PIL import Image, ImageDraw, ImageFont
import os, sys

ROOT = sys.argv[1] if len(sys.argv) > 1 else os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
FONT = ROOT + '/node_modules/@expo-google-fonts/plus-jakarta-sans/800ExtraBold/PlusJakartaSans_800ExtraBold.ttf'
NAVY = (0x21, 0x46, 0x69)
ACCENTS = {'candy': (0xF2, 0x75, 0xA6), 'harbor': (0x5B, 0x91, 0xBF)}


def mark(size, accent, bg=NAVY, transparent=False, scale=1.0, mono=False):
    S = size * 4
    im = Image.new('RGBA', (S, S), (0, 0, 0, 0) if transparent else bg + (255,))
    d = ImageDraw.Draw(im)
    # abgerundetes Logofeld mit „p“ in Harbor Navy
    w = int(S * 0.56 * scale); x0 = (S - w) // 2; y0 = (S - w) // 2
    col = (255, 255, 255, 255) if mono else accent + (255,)
    d.rounded_rectangle([x0, y0, x0 + w, y0 + w], radius=int(w * 0.28), fill=col)
    f = ImageFont.truetype(FONT, int(w * 0.92))
    bb = d.textbbox((0, 0), 'p', font=f)
    tw = bb[2] - bb[0]; th = bb[3] - bb[1]
    tc = (0, 0, 0, 0) if mono else NAVY + (255,)
    d.text((x0 + (w - tw) / 2 - bb[0], y0 + (w - th) / 2 - bb[1] - w * 0.02), 'p', font=f, fill=tc)
    # kleiner Punkt (wie in der Wortmarke)
    r = int(w * 0.085)
    cx = x0 + w + int(w * 0.13); cy = y0 + w - r
    if cx + r < S:
        d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=col)
    return im.resize((size, size), Image.LANCZOS)


def out(path):
    p = os.path.join(ROOT, path)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    return p


for theme, accent in ACCENTS.items():
    sfx = '' if theme == 'candy' else '-harbor'
    # Web / PWA (Smartphone + iPad): Manifest-Icons, Apple-Touch-Icon, Favicon
    mark(192, accent).convert('RGB').save(out(f'public/icon-192{sfx}.png'))
    mark(512, accent, scale=0.82).convert('RGB').save(out(f'public/icon-512{sfx}.png'))
    mark(180, accent).convert('RGB').save(out(f'public/apple-touch-icon{sfx}.png'))
    mark(48, accent).save(out(f'public/favicon{sfx}.png'))
    # Native App (Expo): Standard-Icon
    mark(1024, accent).convert('RGB').save(out(f'assets/icon{sfx}.png'))
    if theme == 'candy':
        mark(48, accent).save(out('assets/favicon.png'))
        Image.new('RGB', (1024, 1024), NAVY).save(out('assets/android-icon-background.png'))
        mark(1024, accent, transparent=True, scale=0.62).save(out('assets/android-icon-foreground.png'))
        mark(1024, accent, transparent=True, scale=0.62, mono=True).save(out('assets/android-icon-monochrome.png'))
        mark(1024, accent, transparent=True, scale=0.5).save(out('assets/splash-icon.png'))
print('Icons erzeugt (candy + harbor).')
