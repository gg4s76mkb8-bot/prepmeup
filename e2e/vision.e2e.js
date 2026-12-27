/**
 * End-to-End: KI-Bilderkennung (angemeldet) – gegen die Firebase-Emulatoren und einen lokalen Ersatz des
 * Bilderkennungs-Servers (gleicher Vertrag wie tools/vision-worker, ohne echtes Modell, ohne API-Schlüssel).
 *
 *   npm run test:e2e-auth   (baut dist-emu mit EXPO_PUBLIC_VISION_URL=http://127.0.0.1:8788/ und startet diesen Test)
 *
 * Prüft: Anmelde-Token wird mitgeschickt, an den Server geht nur der automatisch ausgeschnittene und entzerrte
 * Rezeptzettel (kein Karton, keine Bedienelemente, keine Vorschaubilder), das Ergebnis wird zum Entwurf,
 * und fällt der Server aus, liest die Texterkennung auf dem Gerät weiter.
 * Ob ein echtes Modell einen bestimmten Zettel richtig liest, prüft dieser Test nicht (README → Abnahme).
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const DIST = process.env.DIST || path.join(__dirname, '..', 'dist-emu');
const SHOTS = process.env.SHOTS || path.join(__dirname, 'screenshots');
const CAVEAT = 'data:font/woff2;base64,' + fs.readFileSync(path.join(__dirname, 'fixtures', 'caveat-latin.woff2')).toString('base64');
const PROJECT = 'demo-prepmeup';
const HOST = '127.0.0.1';
const VISION_PORT = 8788;
const EMAIL = 'vision-e2e@example.com';
const PASSWORD = 'Sicher123';
fs.mkdirSync(SHOTS, { recursive: true });

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.ttf': 'font/ttf', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json', '.wasm': 'application/wasm' };
const server = http.createServer((req, res) => {
  let p = path.join(DIST, decodeURIComponent(req.url.split('?')[0]));
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(DIST, 'index.html');
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(res);
});

// ── Ersatz für den Bilderkennungs-Server ──
const requests = [];
let mode = 'ok';
const RESULT = {
  legible: true,
  title: 'Crêpes-Teig',
  servings: null,
  ingredients: [
    { amount: '250', unit: 'g', name: 'Mehl', note: null, unsure: false, original: '250 g Mehl' },
    { amount: '4', unit: null, name: 'Eier', note: null, unsure: false, original: '4 Eier' },
    { amount: '500', unit: 'ml', name: 'Milch', note: null, unsure: false, original: '500ml Milch' },
    { amount: '1', unit: 'Päckchen', name: 'Vanillezucker', note: null, unsure: true, original: '1 Päckchen Vanillezuck' },
    { amount: '50', unit: 'g', name: 'Butter', note: null, unsure: false, original: '50g Butter' },
  ],
  steps: [{ text: 'Butter schmelzen und unterrühren.', unsure: false }],
  info: [],
  notes: [],
  unreadable: [],
  transcription: 'Crepes Teig\n250 g Mehl\n4 Eier\n500ml Milch\n1 Päckchen Vanillezuck\n50g Butter\ngeschmolzen u. unterrühren',
};
const vision = http.createServer((req, res) => {
  const cors = { 'Access-Control-Allow-Origin': req.headers.origin || '*', 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'POST' };
  if (req.method === 'OPTIONS') return res.writeHead(204, cors).end();
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    const json = JSON.parse(body || '{}');
    requests.push({ auth: req.headers.authorization || '', images: json.images || [] });
    if (mode === 'down') return res.writeHead(503, { ...cors, 'Content-Type': 'application/json' }).end(JSON.stringify({ error: 'Bilderkennung gerade nicht erreichbar' }));
    res.writeHead(200, { ...cors, 'Content-Type': 'application/json' }).end(JSON.stringify({ result: RESULT, model: 'test', usage: {} }));
  });
});

let failures = 0;
const check = (cond, msg) => {
  console.log(`${cond ? '✔' : '✘'} ${msg}`);
  if (!cond) failures++;
};
const owner = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };
async function waitFor(fn, ms = 10000) {
  const t = Date.now();
  while (Date.now() - t < ms) {
    const v = await fn().catch(() => undefined);
    if (v) return v;
    await new Promise((r) => setTimeout(r, 200));
  }
  return undefined;
}

(async () => {
  await fetch(`http://${HOST}:8080/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
  await fetch(`http://${HOST}:9099/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });
  await new Promise((r) => server.listen(0, r));
  await new Promise((r) => vision.listen(VISION_PORT, HOST, r));
  const base = `http://localhost:${server.address().port}/`;
  const browser = await chromium.launch();
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'de-DE' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('dialog', (d) => d.accept());
  const id = (t) => page.locator(`[data-testid="${t}"]`);
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, `${n}.png`) });

  // Testbild: Screenshot eines Fotos aus der Fotomediathek – handschriftlicher Zettel schräg auf Karton,
  // leeres Blatt daneben, Uhrzeit, Datum, Knöpfe und Vorschaubilder (neutral nachgestellt, Kamerarauschen)
  const file = path.join(SHOTS, 'tmp-vision-zettel.png');
  {
    const p2 = await ctx.newPage();
    await p2.setViewportSize({ width: 390, height: 844 });
    await p2.setContent(`<html><head><style>@font-face{font-family:Caveat;src:url(${CAVEAT}) format('woff2')}body{margin:0}</style></head><body>
      <svg width="0" height="0" style="position:absolute"><filter id="n"><feTurbulence type="fractalNoise" baseFrequency="1.4" numOctaves="2" seed="7"/><feColorMatrix values="0 0 0 0 .5  0 0 0 0 .5  0 0 0 0 .5  0 0 0 .55 0"/></filter></svg>
      <div style="width:390px;height:844px;background:#000;position:relative;overflow:hidden;font-family:Arial,sans-serif">
        <div style="position:absolute;top:12px;left:28px;color:#fff;font-size:16px;font-weight:600">16:08</div>
        <div style="position:absolute;top:44px;left:0;right:0;text-align:center;color:#fff;font-size:15px;font-weight:600">Fotos<br><span style="font-weight:400;font-size:12px">1. November 14:47</span></div>
        <div style="position:absolute;top:150px;left:0;width:390px;height:560px;background:#8f6c4a">
          <div style="position:absolute;left:50px;top:60px;width:260px;height:290px;background:#efe9b8;transform:rotate(9deg);padding:20px;box-sizing:border-box;color:#232c7a;font-family:Caveat;font-size:27px;line-height:1.25">
            <div style="font-size:31px;border-bottom:2px solid #232c7a">Crepes Teig</div>
            250 g Mehl<br>4 Eier<br>500ml Milch<br>1 Päckchen Vanillezuck<br>50g Butter<br><span style="font-size:22px">geschmolzen u. unterrühren</span>
          </div>
          <div style="position:absolute;left:150px;top:410px;width:300px;height:200px;background:#e8e8ec;transform:rotate(-8deg)"></div>
        </div>
        <div style="position:absolute;top:730px;left:6px;display:flex;gap:4px">${['#3a6', '#a63', '#36a', '#aa3', '#6a3', '#a36', '#3aa'].map((c) => `<div style="width:48px;height:48px;background:${c}"></div>`).join('')}</div>
        <div style="position:absolute;inset:0;filter:url(#n);opacity:.5"></div>
      </div></body></html>`);
    await p2.evaluate(() => document.fonts.ready);
    await p2.screenshot({ path: file });
    await p2.close();
  }

  // ── Konto anlegen (wie im Auth-E2E), Profil als eingerichtet markieren ──
  await page.goto(base);
  await id('auth-card').waitFor();
  await id('auth-to-register').click();
  await id('auth-name').fill('Vera');
  await id('auth-email').fill(EMAIL);
  await id('auth-password').fill(PASSWORD);
  await id('auth-privacy').click();
  await id('auth-health').click();
  await id('auth-register').click();
  await id('verify-card').waitFor();
  const code = await waitFor(async () => {
    const codes = (await (await fetch(`http://${HOST}:9099/emulator/v1/projects/${PROJECT}/oobCodes`)).json()).oobCodes ?? [];
    return codes.filter((c) => c.email === EMAIL && c.requestType === 'VERIFY_EMAIL').pop();
  });
  await fetch(`http://${HOST}:9099/identitytoolkit.googleapis.com/v1/accounts:update?key=demo-key`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ oobCode: code.oobCode }) });
  await id('verify-check').click();
  await id('welcome').waitFor({ timeout: 20000 });
  const uid = await page.evaluate(() => Object.keys(localStorage).find((k) => k.startsWith('prepmeup-u-') && !k.includes('family'))?.slice('prepmeup-u-'.length));
  const prof = await waitFor(async () => {
    const r = await fetch(`http://${HOST}:8080/v1/projects/${PROJECT}/databases/(default)/documents/users/${uid}/state/profile`, { headers: owner });
    return r.ok ? JSON.parse((await r.json()).fields.v.stringValue) : undefined;
  });
  await fetch(`http://${HOST}:8080/v1/projects/${PROJECT}/databases/(default)/documents/users/${uid}/state/profile?updateMask.fieldPaths=v`, {
    method: 'PATCH',
    headers: owner,
    body: JSON.stringify({ fields: { v: { stringValue: JSON.stringify({ ...prof, onboarded: true, name: 'Vera' }) } } }),
  });
  await id('today-screen').waitFor({ timeout: 15000 });

  // ── Neues Rezept → Foto → KI-Bilderkennung ──
  const openScan = async () => {
    await id('tab-rezepte').click();
    await id('new-recipe').click();
    await id('add-own').click();
    await id('editor-sheet').waitFor();
    await id('editor-entry-scan').click();
  };
  const upload = async () => {
    const [fc] = await Promise.all([page.waitForEvent('filechooser'), id('editor-scan-library').click()]);
    await fc.setFiles([file]);
    await id('editor-scan-busy').waitFor({ timeout: 10000 }).catch(() => undefined);
    await id('editor-scan-library').waitFor({ timeout: 240000 });
    await page.waitForTimeout(400);
  };
  await openScan();
  check((await id('editor-scan').innerText()).includes('Handschrift liest die KI-Bilderkennung'), 'Angemeldet: Hinweis auf KI-Bilderkennung');
  await upload();
  check(requests.length === 1, `Eine Anfrage an die Bilderkennung (${requests.length})`);
  const req = requests[0];
  check(/^Bearer \S{20,}/.test(req?.auth ?? ''), 'Anmelde-Token wird mitgeschickt (kein API-Schlüssel in der App)');
  check(req?.images.length === 1 && req.images[0].type === 'image/jpeg', 'Ein JPEG-Bild gesendet');
  // gesendetes Bild untersuchen: nur der gelbe Zettel – kein Schwarz der Bedienleisten, kein Karton, keine Vorschaubilder
  const sent = await page.evaluate(async (b64) => {
    const im = new Image();
    im.src = 'data:image/jpeg;base64,' + b64;
    await im.decode();
    const c = document.createElement('canvas');
    c.width = im.naturalWidth;
    c.height = im.naturalHeight;
    const g = c.getContext('2d');
    g.drawImage(im, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    let paper = 0, dark = 0, n = 0;
    for (let i = 0; i < d.length; i += 16) {
      n++;
      if (d[i] > 200 && d[i + 1] > 195 && d[i + 2] < 215) paper++;
      if (d[i] + d[i + 1] + d[i + 2] < 60) dark++;
    }
    return { w: c.width, h: c.height, paper: paper / n, dark: dark / n };
  }, req.images[0].data);
  check(sent.paper > 0.6 && sent.dark < 0.02, `Gesendet wird nur der Rezeptzettel (Papieranteil ${Math.round(sent.paper * 100)} %, Schwarz ${Math.round(sent.dark * 100)} %)`);
  check(sent.w / sent.h > 0.75 && sent.w / sent.h < 1.3 && Math.max(sent.w, sent.h) <= 1568, `Entzerrt und auf Lesegröße (${sent.w}×${sent.h}, nicht das Hochformat des Screenshots)`);

  const e = await page.evaluate(() => {
    const q = (s) => [...document.querySelectorAll(s)];
    return {
      title: document.querySelector('[data-testid="editor-title"] input, input[data-testid="editor-title"]')?.value ?? '',
      ings: q('[data-testid^="ing-row-"]').map((a) => {
        const k = a.getAttribute('data-testid').slice(8);
        return `${a.innerText.trim().split('\n')[0]} | ${document.querySelector(`[data-testid="ing-label-${k}"]`)?.innerText.trim() ?? ''}`;
      }),
      steps: q('[data-testid^="step-"]').filter((x) => /^step-\d+$/.test(x.getAttribute('data-testid'))).map((x) => x.innerText.trim()),
    };
  });
  check(e.title === 'Crêpes-Teig', `Titel aus der KI-Erkennung (${e.title})`);
  check(e.ings.map((x) => x.split(' | ')[1].split('\n')[0]).join(',') === 'Mehl,Eier,Milch,Vanillezucker,Butter', `5 Zutaten (${e.ings.join(' / ')})`);
  check(e.ings.some((x) => /^1 Päckchen/.test(x) && /Vanillezucker/.test(x)) && e.ings.some((x) => /^4 Stück/.test(x)), 'Mengen und Einheiten: 1 Päckchen Vanillezucker, 4 Stück Eier');
  check(e.steps.length === 1 && /Butter schmelzen und unterrühren/.test(e.steps[0]), `Ein Schritt (${e.steps.join(' / ')})`);
  check(e.ings.some((x) => /Vanillezucker/.test(x) && /Unsicher gelesen/.test(x)), 'Unsicher gelesene Angabe direkt an der Zutat markiert');
  check((await id('editor-scan-review').innerText()).includes('mit KI-Bilderkennung gelesen'), '„Entwurf prüfen“ – mit KI-Bilderkennung gelesen');
  check(await id('editor-scan-detected').isVisible(), '„Rezeptbereich erkannt“');
  await shot('91-ki-handschrift-entwurf');

  // ── Server fällt aus ⇒ Texterkennung auf dem Gerät, verständlicher Hinweis ──
  await id('sheet-close').click();
  await page.waitForTimeout(300);
  if (await id('discard-confirm').count()) await id('discard-confirm').click();
  mode = 'down';
  await openScan();
  await upload();
  check(/Texterkennung auf dem Gerät verwendet/.test(await id('editor-scan-notice').innerText().catch(() => '')), 'Server nicht erreichbar: Hinweis und Texterkennung auf dem Gerät');

  check(errors.length === 0, `Keine Laufzeitfehler (${errors.join(' | ')})`);
  fs.rmSync(file, { force: true });
  await browser.close();
  server.close();
  vision.close();
  if (failures) {
    console.log(`\n${failures} Prüfung(en) fehlgeschlagen`);
    process.exit(1);
  }
  console.log('\nAlle Prüfungen bestanden');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
