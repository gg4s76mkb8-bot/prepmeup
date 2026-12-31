/**
 * End-to-End: „Essen fotografieren“ mit KI-Analyse (angemeldet) – gegen die Firebase-Emulatoren und einen lokalen
 * Ersatz des Bilderkennungs-Servers (gleicher Vertrag wie tools/vision-worker im Modus „meal“, ohne echtes Modell).
 *
 *   npm run test:e2e-auth
 *
 * Prüft: Anfrage mit Anmelde-Token, Modus „meal“, verkleinertes JPEG; Ladeanzeige; Ergebnis mit Bestandteilen und
 * Grammangaben; unsichtbares Bratöl nur als Vorschlag mit Rückfrage; erneute Analyse mit Hinweistext; „keine Mahlzeit
 * erkannt“ und Serverausfall mit verständlicher Meldung; Foto auf Wunsch dauerhaft gespeichert und synchronisiert.
 * Wie gut ein echtes Modell einen Teller erkennt, prüft dieser Test nicht (README → Abnahme).
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const DIST = process.env.DIST || path.join(__dirname, '..', 'dist-emu');
const SHOTS = process.env.SHOTS || path.join(__dirname, 'screenshots');
const PROJECT = 'demo-prepmeup';
const HOST = '127.0.0.1';
const VISION_PORT = 8788;
const EMAIL = 'meal-e2e@example.com';
const PASSWORD = 'Sicher123';
fs.mkdirSync(SHOTS, { recursive: true });

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.ttf': 'font/ttf', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json', '.wasm': 'application/wasm' };
const server = http.createServer((req, res) => {
  let p = path.join(DIST, decodeURIComponent(req.url.split('?')[0]));
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(DIST, 'index.html');
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(res);
});

/** gezeichneter Teller: Lachs, Kartoffeln, Brokkoli (eigene Illustration) */
const PLATE = `<html><body style="margin:0;background:#cdb9a6">
<div style="width:900px;height:675px;position:relative;background:repeating-linear-gradient(90deg,#c9b29c 0 40px,#c4ad96 40px 80px)">
  <div style="position:absolute;left:150px;top:40px;width:600px;height:600px;border-radius:50%;background:#f7f4ef;box-shadow:0 12px 30px rgba(0,0,0,.25)">
    <div style="position:absolute;left:70px;top:70px;width:460px;height:460px;border-radius:50%;background:#fbfaf7"></div>
    <div style="position:absolute;left:250px;top:120px;width:230px;height:120px;border-radius:30px 60px 40px 30px;background:linear-gradient(160deg,#f08a62,#e8734d);transform:rotate(-12deg);box-shadow:inset 0 -14px 0 #c95c3c"></div>
    ${[[130, 260], [200, 300], [150, 350], [220, 380]].map(([x, y]) => `<div style="position:absolute;left:${x}px;top:${y}px;width:80px;height:62px;border-radius:45%;background:#e9c873;box-shadow:inset -8px -8px 0 #d6ad4f"></div>`).join('')}
    ${[[330, 300], [380, 330], [420, 290], [360, 380], [430, 370]].map(([x, y]) => `<div style="position:absolute;left:${x}px;top:${y}px;width:70px;height:70px;border-radius:50%;background:radial-gradient(circle at 35% 35%,#6fa84a,#3d7a2a)"></div>`).join('')}
  </div>
</div></body></html>`;


const it = (name, grams, o = {}) => ({ name, grams, grams_min: Math.round(grams * 0.85), grams_max: Math.round(grams * 1.15), preparation: null, cooked: true, role: 'beilage', visible: true, confidence: 'hoch', per100: { kcal: null, protein: null, carbs: null, fat: null, fiber: null }, ...o });
const MEAL = {
  recognized: true,
  reason: null,
  dish: 'Lachs mit Kartoffeln und Brokkoli',
  items: [
    it('Lachsfilet', 150, { preparation: 'gebraten', role: 'hauptbestandteil' }),
    it('Kartoffeln', 200, { preparation: 'gekocht' }),
    it('Brokkoli', 180, { preparation: 'gedünstet', role: 'gemuese', confidence: 'mittel' }),
    it('Bratöl', 5, { visible: false, confidence: 'niedrig', role: 'fett', cooked: false }),
  ],
  questions: ['Wurde der Lachs mit Öl gebraten?'],
};
const requests = [];
let mode = 'ok';
let delay = 0;
const vision = http.createServer((req, res) => {
  const cors = { 'Access-Control-Allow-Origin': req.headers.origin || '*', 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'POST' };
  if (req.method === 'OPTIONS') return res.writeHead(204, cors).end();
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    const json = JSON.parse(body || '{}');
    requests.push({ auth: req.headers.authorization || '', mode: json.mode, note: json.note, images: json.images || [] });
    const send = () => {
      if (mode === 'down') return res.writeHead(503, { ...cors, 'Content-Type': 'application/json' }).end(JSON.stringify({ error: 'Fotoanalyse gerade nicht erreichbar' }));
      const result = mode === 'nofood' ? { recognized: false, reason: 'Auf dem Bild ist ein Dokument zu sehen.', dish: null, items: [], questions: [] } : json.note ? { ...MEAL, items: [...MEAL.items.slice(0, 3), it('Olivenöl', 10, { visible: false, role: 'fett', cooked: false })], questions: [] } : MEAL;
      res.writeHead(200, { ...cors, 'Content-Type': 'application/json' }).end(JSON.stringify({ result, model: 'test', usage: {} }));
    };
    setTimeout(send, delay);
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
  const tile = async (k) => (await id(`meal-tile-${k}-value`).innerText()).trim();
  const num = (s) => Number(String(s).replace(/\./g, '').match(/(\d+(?:,\d+)?)/)[1].replace(',', '.'));
  const file = path.join(SHOTS, 'tmp-teller-ki.png');
  {
    const p = await browser.newPage({ viewport: { width: 900, height: 675 } });
    await p.setContent(PLATE);
    await p.screenshot({ path: file });
    await p.close();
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


  const pick = async () => {
    const [fc] = await Promise.all([page.waitForEvent('filechooser'), id('meal-gallery').click()]);
    await fc.setFiles([file]);
    await id('meal-photo-0').waitFor();
  };

  // ── Foto → Analysieren ──
  await id('diary-photo').click();
  await id('meal-pick').waitFor();
  check((await id('meal-unavailable').count()) === 0, 'Angemeldet: Fotoanalyse verfügbar');
  await pick();
  delay = 1200;
  await id('meal-analyze').click();
  check(await id('meal-analyzing').isVisible(), 'Ladeanzeige „Mahlzeit wird analysiert …“');
  await shot('117-analyse-laeuft');
  await id('meal-review').waitFor({ timeout: 20000 });
  delay = 0;
  const req = requests[0];
  check(requests.length === 1 && req.mode === 'meal', 'Eine Anfrage im Modus „meal“');
  check(/^Bearer \S{20,}/.test(req.auth), 'Anmelde-Token wird mitgeschickt (kein API-Schlüssel in der App)');
  const size = await page.evaluate(async (b64) => {
    const im = new Image();
    im.src = 'data:image/jpeg;base64,' + b64;
    await im.decode();
    return [im.naturalWidth, im.naturalHeight];
  }, req.images[0].data);
  check(req.images.length === 1 && req.images[0].type === 'image/jpeg' && Math.max(...size) <= 1568, `Verkleinertes JPEG gesendet (${size.join('×')})`);

  // ── Ergebnis ──
  check((await id('meal-dish').innerText()) === 'Lachs mit Kartoffeln und Brokkoli', 'Gericht erkannt');
  const shown = await page.waitForFunction(() => { const im = document.querySelector('[data-testid="meal-photo-0"] img'); return im && im.complete && im.naturalWidth > 0; }, null, { timeout: 8000 }).then(() => true).catch(() => false);
  check(shown, 'Foto der Mahlzeit wird angezeigt');
  check((await id('meal-item-Lachsfilet-grams').innerText()) === '150 g' && (await id('meal-item-Kartoffeln-grams').innerText()) === '200 g' && (await id('meal-item-Brokkoli-grams').innerText()) === '180 g', 'Bestandteile mit Grammangaben: Lachs 150 g, Kartoffeln 200 g, Brokkoli 180 g');
  check((await id('meal-item-Lachsfilet').innerText()).includes('gebraten'), 'Zubereitung erkannt');
  check((await tile('veg')) === 'ca. 180 g' && (await tile('fruit')) === 'ca. 0 g', 'Hauptwerte: Gemüse, Obst');
  check((await id('meal-item-Bratöl').count()) === 0 && (await id('meal-questions').innerText()).includes('Wurde der Lachs mit Öl gebraten?'), 'Bratöl nicht als sicher erkannt – Rückfrage statt Eintrag');
  await shot('118-ki-ergebnis');
  const k0 = num(await tile('kcal'));
  await id('meal-pending-yes-Bratöl').click();
  check(num(await tile('kcal')) > k0 + 30, 'Bestätigtes Bratöl wird mitgerechnet');

  // ── Hinweis ⇒ erneute KI-Analyse ──
  await id('meal-note').fill('Der Lachs wurde mit einem Esslöffel Olivenöl gebraten.');
  await id('meal-note-ai').click();
  await id('meal-review').waitFor();
  await waitFor(async () => (await id('meal-item-Olivenöl').count()) > 0);
  check(requests.at(-1).note === 'Der Lachs wurde mit einem Esslöffel Olivenöl gebraten.', 'Hinweistext geht bei „Mit KI neu analysieren“ mit');
  check((await id('meal-item-Olivenöl').count()) === 1 && (await id('meal-item-Bratöl').count()) === 0, 'Öl laut Hinweis genau einmal');

  // ── Foto speichern, eintragen ──
  await id('meal-keep-photo').click();
  await id('meal-save').click();
  await page.waitForTimeout(800);
  const doc = await waitFor(async () => {
    const r = await fetch(`http://${HOST}:8080/v1/projects/${PROJECT}/databases/(default)/documents/users/${uid}/diary?pageSize=50`, { headers: owner });
    const docs = (await r.json()).documents ?? [];
    return docs.map((d) => JSON.parse(d.fields.v.stringValue)).find((e) => e.kind === 'meal');
  }, 15000);
  check(!!doc && doc.meal.items.length === 4 && /^media:/.test(doc.meal.photos?.[0] ?? ''), 'Eintrag mit Bestandteilen und Foto synchronisiert');
  const media = doc && (await waitFor(async () => (await fetch(`http://${HOST}:8080/v1/projects/${PROJECT}/databases/(default)/documents/users/${uid}/media/${doc.meal.photos[0].slice(6)}`, { headers: owner })).ok, 15000));
  check(!!media, 'Foto im eigenen Konto gespeichert');
  check(!!doc && doc.extra?.veg === 180, 'Gemüse im Eintrag gespeichert');

  // ── keine Mahlzeit / Server nicht erreichbar ──
  mode = 'nofood';
  await id('diary-photo').click();
  await pick();
  await id('meal-analyze').click();
  await id('meal-error').waitFor({ timeout: 15000 });
  check(/keine Mahlzeit erkannt \(Auf dem Bild ist ein Dokument zu sehen\)/.test(await id('meal-error').innerText()), 'Keine Mahlzeit erkannt: verständliche Meldung mit Grund');
  mode = 'down';
  await id('meal-analyze').click();
  await waitFor(async () => /nicht erreichbar/.test(await id('meal-error').innerText()), 15000);
  check(/nicht erreichbar/.test(await id('meal-error').innerText()), 'Server nicht erreichbar: verständliche Meldung, nichts erfunden');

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
