/**
 * End-to-End: Farbschema auf Login-/Registrierungsbildschirm – gegen die Firebase-Emulatoren.
 *
 *   EXPO_PUBLIC_FIREBASE_API_KEY=demo-key EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN=demo-prepmeup.firebaseapp.com \
 *   EXPO_PUBLIC_FIREBASE_PROJECT_ID=demo-prepmeup EXPO_PUBLIC_FIREBASE_APP_ID=1:1:web:1 \
 *   EXPO_PUBLIC_FIREBASE_EMULATOR_HOST=127.0.0.1 npx expo export --platform web --output-dir dist-emu
 *   firebase emulators:exec --project demo-prepmeup --only auth,firestore "node e2e/auth-theme.e2e.js"
 *
 * Prüft: Auswahl vor dem Login (lokal gespeichert), Übernahme bei Neuregistrierung, Profilschema
 * eines bestehenden Kontos auf einem neuen Gerät, bewusste Neuauswahl auf dem Login-Bildschirm,
 * Synchronisierung über Firestore.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const DIST = process.env.DIST || path.join(__dirname, '..', 'dist-emu');
const SHOTS = process.env.SHOTS || path.join(__dirname, 'screenshots');
const PROJECT = 'demo-prepmeup';
const HOST = '127.0.0.1';
fs.mkdirSync(SHOTS, { recursive: true });

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.ttf': 'font/ttf', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  let p = path.join(DIST, decodeURIComponent(req.url.split('?')[0]));
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(DIST, 'index.html');
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(res);
});

let failures = 0;
const check = (cond, msg) => {
  console.log(`${cond ? '✔' : '✘'} ${msg}`);
  if (!cond) failures++;
};
const OCEAN = 'rgb(91, 145, 191)';
const PINK = 'rgb(242, 117, 166)';
const EMAIL = 'theme-e2e@example.com';
const PASSWORD = 'Sicher123';

const owner = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };
async function profileDoc(uid) {
  const r = await fetch(`http://${HOST}:8080/v1/projects/${PROJECT}/databases/(default)/documents/users/${uid}/state/profile`, { headers: owner });
  if (!r.ok) return undefined;
  const d = await r.json();
  return JSON.parse(d.fields.v.stringValue);
}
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
  const base = `http://localhost:${server.address().port}/`;
  const browser = await chromium.launch();
  const errors = [];

  async function device() {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'de-DE' });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('dialog', (d) => d.accept());
    const id = (t) => page.locator(`[data-testid="${t}"]`);
    const html = () => page.content();
    const deviceTheme = () => page.evaluate(() => JSON.parse(localStorage.getItem('prepmeup-device') || '{}').state);
    return { ctx, page, id, html, deviceTheme };
  }

  // ── Gerät 1: Auswahl auf dem Login-Bildschirm, dann Neuregistrierung ──
  const a = await device();
  await a.page.goto(base);
  await a.id('auth-card').waitFor();
  check(await a.id('start-theme').isVisible(), 'Login: Farbschema-Umschalter vor der Anmeldung sichtbar');
  {
    const ids = ['start-theme', 'logo', 'claim-inline', 'brand-image', 'auth-email', 'auth-password', 'auth-to-reset', 'auth-login', 'auth-to-register'];
    const tops = await a.page.evaluate((list) => list.map((t) => document.querySelector(`[data-testid="${t}"]`).getBoundingClientRect().top), ids);
    check(tops.every((v, i) => i === 0 || v > tops[i - 1]), 'Login: Reihenfolge Look → Logo → Claim → Bild → E-Mail → Passwort → Vergessen → Einloggen → Konto erstellen');
    const box = await a.id('brand-image').boundingBox();
    check(box && Math.abs(box.width / box.height - 16 / 9) < 0.02, 'Login: Markenbild 16:9, unverzerrt');
    check((await a.html()).includes('Made for your everyday life.'), 'Login: Footer „Made for your everyday life.“');
  }
  check((await a.id('start-theme-candy').getAttribute('aria-checked')) === 'true', 'Login: Standard Candy Pink');
  check((await a.page.locator('text=Less planning. More living.').count()) > 0, 'Login: Claim vorhanden');
  await a.id('start-theme-harbor').click();
  await a.id('auth-card').waitFor();
  check((await a.id('start-theme-harbor').getAttribute('aria-checked')) === 'true' && (await a.html()).includes(OCEAN), 'Login: Harbor Blue sofort aktiv');
  check((await a.page.locator('text=Less planning. More living.').count()) > 0, 'Login: Claim bleibt im Harbor-Blue-Design');
  check((await a.deviceTheme())?.theme === 'harbor' && (await a.deviceTheme())?.pendingPick === true, 'Auswahl vor dem Login lokal auf dem Gerät gespeichert');
  await a.page.screenshot({ path: path.join(SHOTS, '00c-login-harbor.png') });

  await a.id('auth-to-register').click();
  await a.id('auth-name').waitFor();
  check(await a.id('brand-image').isVisible(), 'Registrierung: gleiches Markenbild');
  await a.id('auth-name').fill('Theo');
  await a.id('auth-email').fill(EMAIL);
  await a.id('auth-password').fill(PASSWORD);
  await a.id('auth-privacy').click();
  await a.id('auth-health').click();
  await a.id('auth-register').click();
  await a.id('verify-card').waitFor();
  check(await a.id('start-theme').isVisible(), 'Bestätigungsbildschirm: Umschalter ebenfalls verfügbar');
  // Bestätigungslink aus dem Emulator anwenden
  const code = await waitFor(async () => {
    const codes = (await (await fetch(`http://${HOST}:9099/emulator/v1/projects/${PROJECT}/oobCodes`)).json()).oobCodes ?? [];
    return codes.filter((c) => c.email === EMAIL && c.requestType === 'VERIFY_EMAIL').pop();
  });
  await fetch(`http://${HOST}:9099/identitytoolkit.googleapis.com/v1/accounts:update?key=demo-key`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ oobCode: code.oobCode }) });
  await a.id('verify-check').click();
  await a.id('welcome').waitFor({ timeout: 20000 });
  check((await a.id('start-theme-harbor').getAttribute('aria-checked')) === 'true' && (await a.html()).includes(OCEAN), 'Nach Registrierung: gewähltes Schema bleibt aktiv – kein zusätzlicher Pflichtschritt');
  const uid = await a.page.evaluate(() => Object.keys(localStorage).find((k) => k.startsWith('prepmeup-u-') && !k.includes('family'))?.slice('prepmeup-u-'.length));
  const p1 = await waitFor(async () => {
    const p = await profileDoc(uid);
    return p?.theme === 'harbor' ? p : undefined;
  });
  check(!!p1, 'Neuregistrierung: Harbor Blue automatisch ins Profil übernommen und synchronisiert');
  check((await a.deviceTheme())?.pendingPick === false, 'Auswahl nach Übernahme nicht mehr als offen markiert');

  // Profil als eingerichtet markieren (Onboarding wird im Haupt-E2E geprüft)
  await fetch(`http://${HOST}:8080/v1/projects/${PROJECT}/databases/(default)/documents/users/${uid}/state/profile?updateMask.fieldPaths=v`, {
    method: 'PATCH',
    headers: owner,
    body: JSON.stringify({ fields: { v: { stringValue: JSON.stringify({ ...p1, onboarded: true, name: 'Theo' }) } } }),
  });
  await a.id('today-screen').waitFor({ timeout: 15000 });
  check(true, 'Gerät 1: Profil synchronisiert → Dashboard');

  // ── Gerät 2 (neu, Standard Candy): bestehendes Konto lädt das Profilschema ──
  const b = await device();
  await b.page.goto(base);
  await b.id('auth-card').waitFor();
  check((await b.id('start-theme-candy').getAttribute('aria-checked')) === 'true', 'Gerät 2: vor dem Login Standard Candy Pink');
  await b.id('auth-email').fill(EMAIL);
  await b.id('auth-password').fill(PASSWORD);
  await b.id('auth-login').click();
  await b.id('today-screen').waitFor({ timeout: 20000 });
  check((await b.html()).includes(OCEAN) && !(await b.html()).includes(PINK), 'Bestehendes Konto: zuletzt im Profil gespeichertes Schema (Harbor Blue) nach Login geladen');
  check((await b.deviceTheme())?.theme === 'harbor', 'Gerät 2 merkt sich das Profilschema für den nächsten Login-Bildschirm');
  await b.page.screenshot({ path: path.join(SHOTS, '00d-login-profilschema.png') });

  // Abmelden → Login-Bildschirm im zuletzt genutzten Schema
  await b.id('tab-profil').click();
  await b.id('open-privacy').click();
  await b.id('logout').first().click();
  await b.id('auth-card').waitFor({ timeout: 15000 });
  check((await b.id('start-theme-harbor').getAttribute('aria-checked')) === 'true', 'Nach Abmelden: Login-Bildschirm im zuletzt genutzten Schema');

  // bewusste Neuauswahl auf dem Login-Bildschirm → wird übernommen und synchronisiert
  await b.id('start-theme-candy').click();
  await b.id('auth-email').fill(EMAIL);
  await b.id('auth-password').fill(PASSWORD);
  await b.id('auth-login').click();
  await b.id('tab-heute').waitFor({ timeout: 20000 });
  await b.page.screenshot({ path: path.join(SHOTS, '00e-login-neuauswahl.png') });
  check((await b.html()).includes(PINK), 'Neuauswahl auf dem Login-Bildschirm übernommen (Candy Pink)');
  const p2 = await waitFor(async () => ((await profileDoc(uid))?.theme === 'candy' ? true : undefined));
  check(!!p2, 'Neuauswahl im Profil gespeichert');
  // Gerät 1 folgt live
  const followed = await waitFor(async () => ((await a.html()).includes(PINK) ? true : undefined));
  check(!!followed, 'Gerät 1 übernimmt das neue Schema geräteübergreifend');

  // Änderung später in den Profileinstellungen
  await b.id('tab-profil').click();
  await b.id('row-design').click();
  await b.id('design-harbor').click();
  const p3 = await waitFor(async () => ((await profileDoc(uid))?.theme === 'harbor' ? true : undefined));
  check(!!p3, 'Profileinstellungen: Schema jederzeit änderbar und synchronisiert');

  // ── Rezeptfotos: im Konto gespeichert, auf anderen Geräten und nach erneuter Anmeldung vorhanden ──
  {
    const os = require('os');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pmu-photo-'));
    const png = Buffer.from(await a.page.evaluate(() => { const c = document.createElement('canvas'); c.width = 1200; c.height = 900; const g = c.getContext('2d'); g.fillStyle = '#c98b5a'; g.fillRect(0, 0, 1200, 900); g.fillStyle = '#5b3420'; for (let i = 0; i < 30; i++) g.fillRect((i * 113) % 1100, (i * 71) % 800, 80, 80); return c.toDataURL('image/png').split(',')[1]; }), 'base64');
    const file = path.join(dir, 'milchreis.png');
    fs.writeFileSync(file, png);
    const photoOk = (dev, sel) => dev.page.evaluate((sel) => { const el = document.querySelector(sel); const img = el && (el.tagName === 'IMG' ? el : el.querySelector('img')); return !!img && img.complete && img.naturalWidth > 0 && el.getAttribute('data-photo') === 'media'; }, sel);
    const openCard = async (dev) => {
      await dev.id('tab-rezepte').click();
      await dev.id('recipe-search').fill('Milchreis');
    };
    await a.id('tab-rezepte').click();
    await a.id('new-recipe').click();
    await a.id('import-recipe').click();
    await a.id('import-text-mode').click();
    await a.id('import-caption').fill('Milchreis\nFür 4 Portionen\n\nZutaten:\n- 1 l Milch\n- 200 g Milchreis\n- 40 g Zucker\n\nZubereitung:\n1. Alles aufkochen und 30 Minuten quellen lassen.');
    await a.id('import-draft').click();
    await a.id('import-review').waitFor();
    await a.id('import-save').click();
    await a.id('recipe-detail').waitFor();
    await a.id('recipe-edit').click();
    const [fc] = await Promise.all([a.page.waitForEvent('filechooser'), a.id('editor-photo-pick').click()]);
    await fc.setFiles(file);
    await a.id('editor-photo').waitFor({ timeout: 10000 });
    await a.id('editor-save').click();
    await a.id('recipe-detail').waitFor();
    const media = await waitFor(async () => {
      const r = await fetch(`http://${HOST}:8080/v1/projects/${PROJECT}/databases/(default)/documents/users/${uid}/media`, { headers: owner });
      const docs = (await r.json()).documents ?? [];
      return docs.length ? docs : undefined;
    }, 15000);
    check(!!media && media[0].fields.v.stringValue.startsWith('data:image/jpeg;base64,') && media[0].fields.v.stringValue.length < 900000, 'Foto verkleinert im Medienspeicher des Kontos (users/{uid}/media)');
    // Gerät 2 (gleiches Konto): Foto kommt über das Konto
    await openCard(b);
    const onB = await waitFor(async () => ((await photoOk(b, '[data-testid^="card-photo-"]')) ? true : undefined), 15000);
    check(!!onB, 'Gerätewechsel: Foto erscheint auf dem zweiten Gerät');
    await b.page.reload();
    await b.id('tab-rezepte').waitFor({ timeout: 20000 });
    await openCard(b);
    const afterReload = await waitFor(async () => ((await photoOk(b, '[data-testid^="card-photo-"]')) ? true : undefined), 15000);
    check(!!afterReload, 'Neuladen der Seite: Foto bleibt');
    // Abmelden und erneut anmelden
    await b.id('tab-profil').click();
    await b.id('open-privacy').click();
    await b.id('logout').first().click();
    await b.id('auth-card').waitFor({ timeout: 15000 });
    await b.id('auth-email').fill(EMAIL);
    await b.id('auth-password').fill(PASSWORD);
    await b.id('auth-login').click();
    await b.id('tab-heute').waitFor({ timeout: 20000 });
    await openCard(b);
    const afterLogin = await waitFor(async () => ((await photoOk(b, '[data-testid^="card-photo-"]')) ? true : undefined), 15000);
    check(!!afterLogin, 'Erneute Anmeldung: Foto weiterhin vorhanden');
    // ganz neues Gerät
    const n = await device();
    await n.page.goto(base);
    await n.id('auth-card').waitFor();
    await n.id('auth-email').fill(EMAIL);
    await n.id('auth-password').fill(PASSWORD);
    await n.id('auth-login').click();
    await n.id('tab-heute').waitFor({ timeout: 20000 });
    await openCard(n);
    const onNew = await waitFor(async () => ((await photoOk(n, '[data-testid^="card-photo-"]')) ? true : undefined), 15000);
    check(!!onNew, 'Neues Gerät: Foto nach der Anmeldung vorhanden');
    await n.page.locator('[data-testid^="recipe-r_"]').first().click();
    await n.id('recipe-detail').waitFor();
    const det = await waitFor(async () => ((await photoOk(n, '[data-testid="detail-photo"]')) ? true : undefined), 15000);
    check(!!det, 'Neues Gerät: Foto auch in der Detailansicht');
    await n.page.screenshot({ path: path.join(SHOTS, '17c-foto-neues-geraet.png') });
    // Fremdes Konto darf das Foto nicht lesen
    const foreign = await fetch(`http://${HOST}:8080/v1/projects/${PROJECT}/databases/(default)/documents/users/${uid}/media`);
    check(foreign.status === 403 || foreign.status === 401, 'Medienspeicher nur für das eigene Konto lesbar');

    // Ältere App-Version entfernt den Foto-Verweis beim Speichern → Foto bleibt, kein Hin und Her
    const recipesUrl = `http://${HOST}:8080/v1/projects/${PROJECT}/databases/(default)/documents/users/${uid}/recipes`;
    const rdoc = ((await (await fetch(recipesUrl, { headers: owner })).json()).documents ?? []).find((d) => JSON.parse(d.fields.v.stringValue).title === 'Milchreis');
    const rv = JSON.parse(rdoc.fields.v.stringValue);
    check(String(rv.photoUri).startsWith('media:'), 'Rezept im Konto verweist auf das Foto (media:…)');
    const { photoUri: _p, ...stripped } = rv;
    await fetch(`http://${HOST}:8080/v1/${rdoc.name}?updateMask.fieldPaths=v`, { method: 'PATCH', headers: owner, body: JSON.stringify({ fields: { v: { stringValue: JSON.stringify(stripped) } } }) });
    await new Promise((r) => setTimeout(r, 2500));
    check((await photoOk(n, '[data-testid="detail-photo"]')) && (await photoOk(b, '[data-testid^="card-photo-"]')), 'Ältere App-Version entfernt Verweis: Foto bleibt auf den Geräten');
    const t1 = (await (await fetch(`http://${HOST}:8080/v1/${rdoc.name}`, { headers: owner })).json()).updateTime;
    await new Promise((r) => setTimeout(r, 2500));
    const t2 = (await (await fetch(`http://${HOST}:8080/v1/${rdoc.name}`, { headers: owner })).json()).updateTime;
    check(t1 === t2, 'Kein Hin-und-Her-Schreiben zwischen den Versionen');

    // Regeln für den Medienspeicher noch nicht bereitgestellt → Foto im eigenen Kontobereich
    const rulesNow = fs.readFileSync(path.join(__dirname, '..', 'firestore.rules'), 'utf8');
    const oldRules = rulesNow.replace("'products', 'media']", "'products']").replace(/\n\s*&& \(col != 'media' \|\| validPhoto\(\)\);/, ';').replace(/\n\s*\/\/ Fotos der Familienrezepte[\s\S]*?match \/media\/\{id\} \{[\s\S]*?\n      \}/, '');
    const setRules = (content) => fetch(`http://${HOST}:8080/emulator/v1/projects/${PROJECT}:securityRules`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ rules: { files: [{ name: 'firestore.rules', content }] } }) });
    check((await setRules(oldRules)).ok && !oldRules.includes("'media'"), 'Emulator: alte Regeln ohne Medienspeicher aktiv');
    const file2 = path.join(dir, 'neu.png');
    fs.writeFileSync(file2, Buffer.from(await a.page.evaluate(() => { const c = document.createElement('canvas'); c.width = 800; c.height = 600; const g = c.getContext('2d'); g.fillStyle = '#2f6b2f'; g.fillRect(0, 0, 800, 600); return c.toDataURL('image/png').split(',')[1]; }), 'base64'));
    await a.id('recipe-edit').click();
    await a.id('editor-photo').waitFor({ timeout: 10000 });
    const oldSrc = await a.page.evaluate(() => document.querySelector('[data-testid="editor-photo"] img')?.getAttribute('src') ?? null);
    const [fc2] = await Promise.all([a.page.waitForEvent('filechooser'), a.id('editor-photo-pick').click()]);
    await fc2.setFiles(file2);
    // neues Foto wird ergänzt; antippen ⇒ Titelbild (altes Foto bleibt als weiteres Foto)
    await a.page.waitForFunction(() => document.querySelectorAll('[data-testid^="editor-photo-"][data-main]').length === 2, null, { timeout: 15000 });
    await a.page.locator('[data-testid="editor-photo-1"] [role="radio"]').click();
    await a.page.waitForFunction((old) => {
      const img = document.querySelector('[data-testid="editor-photo"] img');
      return !!img && img.getAttribute('src') !== old;
    }, oldSrc, { timeout: 15000 });
    await a.id('editor-save').click();
    await a.id('recipe-detail').waitFor();
    const fb = await waitFor(async () => {
      const r = await fetch(`http://${HOST}:8080/v1/projects/${PROJECT}/databases/(default)/documents/users/${uid}/state`, { headers: owner });
      return ((await r.json()).documents ?? []).find((d) => d.name.includes('/media_') && d.fields.img);
    }, 15000);
    check(!!fb, 'Ohne neue Regeln: Foto im freigegebenen Kontobereich gespeichert');
    const m = await device();
    await m.page.goto(base);
    await m.id('auth-card').waitFor();
    await m.id('auth-email').fill(EMAIL);
    await m.id('auth-password').fill(PASSWORD);
    await m.id('auth-login').click();
    await m.id('tab-heute').waitFor({ timeout: 20000 });
    await openCard(m);
    const onM = await waitFor(async () => ((await photoOk(m, '[data-testid^="card-photo-"]')) ? true : undefined), 15000);
    check(!!onM, 'Ohne neue Regeln: Foto trotzdem auf einem neuen Gerät');
    const stateClean = ((await (await fetch(`http://${HOST}:8080/v1/projects/${PROJECT}/databases/(default)/documents/users/${uid}/state`, { headers: owner })).json()).documents ?? []).some((d) => d.name.includes('/media_'));
    check(stateClean, 'Synchronisierung lässt das gespeicherte Foto unangetastet');
    await setRules(rulesNow);

    // Bewusstes Entfernen wirkt auf allen Geräten
    await a.id('recipe-edit').click();
    // alle Fotos entfernen (Titelbild löschen ⇒ nächstes Foto rückt nach)
    while (await a.id('editor-photo').count()) {
      await a.id('editor-photo-remove').click();
      await a.page.waitForTimeout(150);
    }
    await a.id('editor-save').click();
    await a.id('recipe-detail').waitFor();
    const goneOnM = await waitFor(async () => ((await m.page.locator('[data-testid^="card-photo-"]').count()) === 0 ? true : undefined), 15000);
    check(!!goneOnM, 'Foto bewusst entfernt: auf anderen Geräten ebenfalls entfernt');
  }

  // ── Konto von der Inhaberin/dem Inhaber angelegt (ohne Registrierungsformular): Einwilligung beim ersten Login ──
  const ADMIN_EMAIL = 'eingeladen-e2e@example.com';
  const su = await (await fetch(`http://${HOST}:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: ADMIN_EMAIL, password: PASSWORD, returnSecureToken: true }) })).json();
  await fetch(`http://${HOST}:9099/identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts:update`, { method: 'POST', headers: owner, body: JSON.stringify({ localId: su.localId, emailVerified: true }) });
  const c = await device();
  await c.page.goto(base);
  await c.id('auth-card').waitFor();
  await c.id('auth-email').fill(ADMIN_EMAIL);
  await c.id('auth-password').fill(PASSWORD);
  await c.id('auth-login').click();
  await c.id('consent-card').waitFor({ timeout: 20000 });
  check(true, 'Erster Login eines angelegten Kontos: Datenschutz-Abfrage erscheint');
  check((await c.id('welcome').count()) === 0 && (await c.id('onboarding').count()) === 0, 'Ohne Einwilligung kein Zugang zu Profil und Onboarding');
  check((await c.id('consent-accept').getAttribute('aria-disabled')) === 'true', 'Weiter erst nach beiden Häkchen');
  await c.id('consent-privacy').click();
  check((await c.id('consent-accept').getAttribute('aria-disabled')) === 'true', 'Nur Datenschutz reicht nicht – Gesundheitsdaten-Einwilligung nötig');
  await c.id('consent-read').click();
  check((await c.id('consent-card').innerText()).length > 1500, 'Datenschutzerklärung lässt sich direkt lesen');
  await c.id('consent-health').click();
  await c.page.screenshot({ path: path.join(SHOTS, '00e-einwilligung.png') });
  await c.id('consent-accept').click();
  await c.id('welcome').waitFor({ timeout: 10000 });
  check(true, 'Nach Zustimmung → Willkommen/Onboarding');
  const consentDoc = await waitFor(async () => {
    const r = await fetch(`http://${HOST}:8080/v1/projects/${PROJECT}/databases/(default)/documents/users/${su.localId}/state/consents`, { headers: owner });
    if (!r.ok) return undefined;
    const v = JSON.parse((await r.json()).fields.v.stringValue);
    return v.privacy && v.health && v.version ? v : undefined;
  });
  check(!!consentDoc, 'Einwilligung (Zeitpunkt + Version) im Konto gespeichert und synchronisiert');
  // zweites Gerät: keine erneute Abfrage
  const d = await device();
  await d.page.goto(base);
  await d.id('auth-card').waitFor();
  await d.id('auth-email').fill(ADMIN_EMAIL);
  await d.id('auth-password').fill(PASSWORD);
  await d.id('auth-login').click();
  await d.id('welcome').waitFor({ timeout: 20000 });
  check((await d.id('consent-card').count()) === 0, 'Weiteres Gerät: Einwilligung liegt vor, keine erneute Abfrage');
  // Registrierte Konten (Gerät 1/2 oben) wurden nie gefragt
  check((await b.id('consent-card').count()) === 0, 'Selbst registrierte Konten: keine zusätzliche Abfrage');

  check(errors.length === 0, `Keine Laufzeitfehler${errors.length ? ': ' + errors.join(' | ') : ''}`);
  await browser.close();
  server.close();
  console.log(failures ? `\n${failures} Prüfung(en) fehlgeschlagen` : '\nAlle Prüfungen bestanden');
  process.exit(failures ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
