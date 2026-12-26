/**
 * End-to-End: geführter Bring!-Import über Screenshots (Screenshots → Text → Rezept → gespeichert).
 *
 *   npx expo export --platform web && node e2e/bring.e2e.js   # optional: SHOTS=/pfad
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const DIST = path.join(__dirname, '..', 'dist');
const SHOTS = process.env.SHOTS || path.join(__dirname, 'screenshots');
fs.mkdirSync(SHOTS, { recursive: true });
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.ttf': 'font/ttf', '.png': 'image/png', '.webp': 'image/webp', '.ico': 'image/x-icon', '.json': 'application/json' };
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
const num = (s) => Number(String(s).replace(/\./g, '').match(/(\d+(?:,\d+)?)/)[1].replace(',', '.'));


(async () => {
  await new Promise((r) => server.listen(0, r));
  const base = `http://localhost:${server.address().port}/`;
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'de-DE' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const id = (t) => page.locator(`[data-testid="${t}"]`);
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, `${n}.png`) });
  const protein = async () => num(await id('diary-protein-value').innerText());
  const kcal = async () => num(await id('diary-energy-value').innerText());
  const closeSheet = async () => {
    if (await id('diary-sheet').count()) await id('sheet-close').click();
    await page.waitForTimeout(500);
  };

  // ── kurzes Onboarding (lokal), danach Testdaten: Rezept heute mittags geplant, Kuchen ──
  await page.goto(base);
  await id('welcome-start').click();
  await id('onboarding').waitFor();
  await id('ob-name').fill('Alex');
  const pickItem = async (t, v) => {
    for (let k = 0; k < 4; k++) {
      await id(`${t}-item-${v}`).click();
      await page.waitForTimeout(500);
      if ((await id(t).getAttribute('data-value')) === String(v)) return;
    }
  };
  await id('ob-birth-open').click();
  await id('ob-birth-day').waitFor();
  await pickItem('ob-birth-year', 1990);
  await pickItem('ob-birth-month', 3);
  await pickItem('ob-birth-day', 14);
  await pickItem('ob-height', 175);
  await pickItem('ob-weight-kg', 70);
  for (let i = 0; i < 14 && !(await id('today-screen').count()); i++) {
    for (const t of ['goal-muscle', 'activity-moderate']) if ((await id(t).count()) && (await id(t).getAttribute('aria-checked')) !== 'true' && (await id(t).getAttribute('aria-selected')) !== 'true') await id(t).click();
    if (await id('ob-skip').count()) await id('ob-skip').click();
    else await id('ob-next').click();
    await page.waitForTimeout(500);
  }
  await id('today-screen').waitFor();
  await page.waitForTimeout(500);


  // nachgestellte Bring!-Screenshots (neutrale Gestaltung)
  const appShot = async (file, body) => {
    const p2 = await ctx.newPage();
    await p2.setViewportSize({ width: 390, height: 844 });
    await p2.setContent(`<body style="margin:0;font-family:-apple-system,Helvetica,Arial;background:#f4f4f4;color:#1d1d1f">
      <div style="display:flex;justify-content:space-between;padding:14px 26px;font-weight:600;font-size:16px"><span>13:13</span><span>LTE 80 %</span></div>
      <div style="padding:6px 18px;font-size:17px;color:#2b6cb0">‹ Zurück</div>${body}</body>`);
    await p2.screenshot({ path: file });
    await p2.close();
  };
  const row = (n, a) => `<div style="background:#fff;border-radius:12px;margin:8px 16px;padding:12px 16px"><div style="font-size:18px;font-weight:600">${n}</div><div style="font-size:15px;color:#6b6b6b;margin-top:2px">${a}</div></div>`;
  fs.mkdirSync(SHOTS, { recursive: true });
  const b1 = path.join(SHOTS, 'tmp-b1.png');
  const b2 = path.join(SHOTS, 'tmp-b2.png');
  const b3 = path.join(SHOTS, 'tmp-b3.png');
  await appShot(b1, `<div style="font-size:28px;font-weight:700;padding:10px 18px">Linsen-Bolognese</div>
    <div style="padding:4px 18px 10px;font-size:18px">2 Portionen</div>
    ${row('Rote Linsen', '150 g')}${row('Tomaten', '400 g')}${row('Zwiebel', '1')}${row('Spaghetti', '200 g')}`);
  await appShot(b2, `<div style="font-size:22px;font-weight:700;padding:10px 18px">Zubereitung</div>
    <div style="padding:8px 18px;font-size:18px;line-height:1.5">1. Zwiebel würfeln und anbraten.<br>2. Linsen und Tomaten zugeben und 15 Minuten köcheln.<br>3. Mit den Spaghetti servieren.</div>`);
  await appShot(b3, `<div style="padding:18px;font-size:20px">Werbung</div>`);

  const noHScroll = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
  const footerBtn = async (t) => {
    const b = await id(t).boundingBox();
    const vh = page.viewportSize().height;
    return !!b && b.y + b.height <= vh + 1 && b.y > vh - 160;
  };
  const progress = async () => {
    const out = {};
    for (const k of ['shots', 'text', 'recipe']) out[k] = (await id(`bring-progress-${k}`).getAttribute('aria-current')) === 'step';
    return out;
  };

  // ── Rezept hinzufügen → Bring! ──
  await id('tab-rezepte').click();
  await id('new-recipe').click();
  await id('import-bring-menu').click();
  await id('bring-step-shots').waitFor();
  await page.waitForTimeout(500);
  check((await id('import-link').count()) === 0, 'Kein Linkfeld beim Bring!-Import');
  check(JSON.stringify(await progress()) === JSON.stringify({ shots: true, text: false, recipe: false }), 'Fortschritt: Screenshots → Text → Rezept, Schritt 1 aktiv');
  const pBg = await id('bring-progress-shots').evaluate((e) => getComputedStyle(e).backgroundColor);
  check(pBg !== 'rgba(0, 0, 0, 0)', `Aktiver Schritt in der Akzentfarbe (${pBg})`);
  check((await id('import-read-shots').isDisabled()) && (await id('import-read-shots').innerText()).includes('Text aus Screenshots lesen'), 'Hauptbutton unten „Text aus Screenshots lesen“ (ohne Screenshots inaktiv)');
  check(await footerBtn('import-read-shots'), 'Hauptaktion in fixierter Leiste am unteren Rand');
  check((await page.locator('[data-testid="import-sheet"] [data-testid^="import-"][role="button"]').count()) <= 3, 'Keine überflüssigen Buttons');
  let [fc] = await Promise.all([page.waitForEvent('filechooser'), id('import-shot').click()]);
  check(fc.isMultiple(), 'Mehrere Screenshots gleichzeitig');
  await fc.setFiles([b1, b2, b3]);
  await id('import-shot-2').waitFor();
  await page.waitForTimeout(200);
  await shot('40-bring-screenshots');
  await id('import-shot-del-2').click();
  check((await page.locator('[data-testid^="import-shot-del-"]').count()) === 2, 'Screenshot über X entfernt');
  check(!(await id('import-read-shots').isDisabled()), 'Hauptbutton aktiv');

  // ── Schritt 2: Text ──
  await id('import-read-shots').click();
  await id('bring-step-text').waitFor({ timeout: 120000 });
  const txt = await id('import-caption').inputValue();
  check(/Linsen/.test(txt) && /servieren/.test(txt) && txt.indexOf('Linsen') < txt.indexOf('Zubereitung'), 'Nach dem Lesen öffnet sich automatisch „Text prüfen“ mit dem Text beider Screenshots in Reihenfolge');
  check(JSON.stringify(await progress()) === JSON.stringify({ shots: false, text: true, recipe: false }), 'Fortschritt: Schritt „Text“ aktiv');
  check((await id('import-draft').innerText()).includes('Text optimieren') && (await footerBtn('import-draft')), '„Text optimieren“ unten erreichbar – ohne Hochscrollen');
  const capB = await id('import-caption').boundingBox();
  const btnB = await id('import-draft').boundingBox();
  check(capB.y < btnB.y, '„Text optimieren“ unterhalb des Textes');
  // Korrektur: Text bleibt beim Zurück-Gehen erhalten
  await id('import-caption').fill(txt.replace(/Linsen-Bolognese/, 'Linsen-Bolognese mit Basilikum'));
  const y0 = await page.evaluate(() => document.querySelector('[data-testid="import-sheet"] [class*="scroll"], [data-testid="import-sheet"] div[style*="overflow"]')?.scrollTop ?? 0);
  await id('import-caption').press('End');
  await id('import-caption').type(' ');
  const y1 = await page.evaluate(() => document.querySelector('[data-testid="import-sheet"] [class*="scroll"], [data-testid="import-sheet"] div[style*="overflow"]')?.scrollTop ?? 0);
  check(Math.abs(y1 - y0) < 400, 'Kein Hochspringen beim Bearbeiten');
  await shot('41-bring-text');
  await id('bring-back').click();
  await id('bring-step-shots').waitFor();
  check((await page.locator('[data-testid^="import-shot-del-"]').count()) === 2, 'Zurück: Screenshots erhalten');
  await id('import-read-shots').click();
  await id('bring-step-text').waitFor();
  check((await id('import-caption').inputValue()).includes('mit Basilikum'), 'Korrigierter Text bleibt erhalten (nichts doppelt gelesen)');
  check(((await id('import-caption').inputValue()).match(/Spaghetti/g) || []).length <= 2, 'Text nicht doppelt angehängt');

  // ── Schritt 3: Rezept ──
  await id('import-draft').click();
  await id('import-review').waitFor();
  check(JSON.stringify(await progress()) === JSON.stringify({ shots: false, text: false, recipe: true }), 'Fortschritt: Schritt „Rezept“ aktiv');
  check((await id('import-title').inputValue()).startsWith('Linsen-Bolognese'), 'Titel aus dem optimierten Text');
  const ing = await id('import-ingredients').innerText();
  check(/150\s*g[\s\S]{0,30}Linsen/.test(ing) && /Spaghetti/.test(ing), 'Zutaten mit Mengen und Einheiten');
  check(/servieren/.test(await id('import-steps-list').innerText()), 'Zubereitung übernommen');
  check((await id('import-restart').count()) === 0 && (await id('import-link').count()) === 0, 'Kein Link-Bereich im Bring!-Ablauf');
  check(await footerBtn('import-save'), '„Rezept speichern“ unten erreichbar');
  const reviewTop = await id('bring-progress').boundingBox();
  check(reviewTop && reviewTop.y < 200, 'Neue Ansicht startet oben');
  await shot('42-bring-rezept');
  await id('bring-back').click();
  await id('bring-step-text').waitFor();
  check((await id('import-caption').inputValue()).includes('mit Basilikum'), 'Zurück vom Rezept: Text erhalten');
  await id('import-draft').click();
  await id('import-review').waitFor();
  if (!(await id('import-save').isEnabled())) {
    if (await id('import-kind-main').count()) await id('import-kind-main').click();
    if (await id('import-servings-ok').count()) await id('import-servings-ok').click();
  }
  check(await id('import-save').isEnabled(), 'Fehlende Angaben ergänzt – speichern möglich');

  // ── Schritt 4: gespeichert ──
  await id('import-save').click();
  await id('bring-saved').waitFor();
  check((await id('bring-saved').innerText()).includes('Dein Rezept wurde gespeichert!'), 'Bestätigung „Dein Rezept wurde gespeichert!“');
  await shot('43-bring-gespeichert');
  await id('recipe-detail').waitFor({ timeout: 5000 });
  check((await page.evaluate(() => document.body.innerText)).includes('Linsen-Bolognese mit Basilikum'), 'Gespeichertes Rezept öffnet sich');
  const stored = await page.evaluate(() => Object.values(JSON.parse(localStorage.getItem('prepmeup-v1')).state.recipes).find((r) => r.title.startsWith('Linsen-Bolognese')));
  check(stored?.importInfo?.from === 'bring', 'Als Bring!-Import gespeichert');

  // ── Zutaten: „1Ei“ trennen, Name unabhängig korrigieren, „Nach Gefühl“ ohne Zahl ──
  await id('back').click();
  await id('new-recipe').click();
  await id('import-bring-menu').click();
  await id('bring-skip-shots').click();
  await id('import-caption').fill('Feta-Omelett\n2 Portionen\nZutaten\n1Ei\n200gFeta\n3ZehenKnoblauch\nSalz\nOlivenöl\nZubereitung\n1. Eier verquirlen und mit Feta braten.');
  await id('import-draft').click();
  await id('import-review').waitFor();
  const ingRow = (t) => page.locator('[data-testid^="import-ing-"]', { hasText: t }).first();
  const rowId = async (t) => (await ingRow(t).getAttribute('data-testid')).replace('import-ing-', '');
  const eiId = await rowId(/^1 Stück/);
  check((await id(`import-amount-${eiId}`).innerText()).trim() === '1 Stück' && (await id(`import-name-${eiId}`).innerText()).trim().startsWith('Ei'), `„1Ei“ getrennt: Menge „1 Stück“, Zutat „Ei“`);
  const fetaId = await rowId('Feta');
  check((await id(`import-amount-${fetaId}`).innerText()).trim() === '200 g', '„200gFeta“ ⇒ 200 g Feta');
  check(/3 Zehen/.test(await ingRow('Knoblauch').innerText()), '„3ZehenKnoblauch“ ⇒ 3 Zehen Knoblauch');
  // Name unabhängig korrigieren – Menge bleibt
  await id(`import-name-${eiId}`).click();
  await id(`import-amount-name-${eiId}`).fill('Bio-Ei Größe M');
  await id(`import-amount-save-${eiId}`).click();
  await page.waitForTimeout(200);
  check((await id(`import-name-${eiId}`).innerText()).startsWith('Bio-Ei Größe M') && (await id(`import-amount-${eiId}`).innerText()).trim() === '1 Stück', 'Zutatenname überschrieben, Menge unverändert');
  // Menge ändern – Name bleibt
  await id(`import-amount-${eiId}`).click();
  await id(`import-amount-input-${eiId}`).fill('2');
  await id(`import-amount-save-${eiId}`).click();
  await page.waitForTimeout(200);
  check((await id(`import-name-${eiId}`).innerText()).startsWith('Bio-Ei Größe M') && (await id(`import-amount-${eiId}`).innerText()).trim() === '2 Stück', 'Menge geändert, Name unverändert');
  // Salz: „Nach Gefühl“ als Vorschlag
  const salzId = await rowId('Salz');
  check((await id(`import-amount-${salzId}`).innerText()).trim() === 'Menge fehlt' && (await id(`import-amount-editor-${salzId}`).count()) === 0, 'Fehlende Menge: kompakte Zeile mit Hinweis, Bearbeitung zunächst geschlossen');
  await id(`import-name-${salzId}`).click();
  check((await id(`import-amount-totaste-${salzId}`).count()) === 1, 'Salz: „Nach Gefühl“ wird vorgeschlagen');
  await id(`import-amount-totaste-${salzId}`).click();
  await page.waitForTimeout(200);
  check((await id(`import-amount-${salzId}`).innerText()).trim() === 'Nach Gefühl' && (await id(`import-name-${salzId}`).innerText()).startsWith('Salz'), 'Nach Gefühl · Salz');
  // Olivenöl: Einheit „nach Gefühl“ wählen ⇒ Zahlenfeld verschwindet, speichern ohne Zahl
  const oelId = await rowId('Olivenöl');
  await id(`import-name-${oelId}`).click();
  check((await id(`import-amount-input-${oelId}`).count()) === 1, 'Olivenöl: Mengenfeld vorhanden');
  await id(`import-amount-unit-${oelId}`).click();
  await id(`import-amount-unit-${oelId}-nach Gefühl`).click();
  check((await id(`import-amount-input-${oelId}`).count()) === 0, '„Nach Gefühl“ gewählt: Zahlenfeld ausgeblendet');
  await shot('46-nach-gefuehl');
  await id(`import-amount-save-${oelId}`).click();
  await page.waitForTimeout(200);
  check((await id(`import-amount-${oelId}`).innerText()).trim() === 'Nach Gefühl' && !(await id('import-check').innerText()).includes('Olivenöl'), 'Nach Gefühl · Olivenöl, ohne Fehlermeldung');
  // Knoblauch-Mengen etc. vollständig ⇒ speichern
  if (await id('import-servings-ok').count()) await id('import-servings-ok').click();
  if (!(await id('import-save').isEnabled()) && (await id('import-kind-breakfast').count())) await id('import-kind-breakfast').click();
  check((await page.locator('[data-testid^="import-amount-editor-"]').count()) === 0, 'Keine offene Mengenwarnung');
  await shot('47-zutaten-getrennt');
  check(await id('import-save').isEnabled(), 'Speichern ohne Zahlenangabe möglich');
  await id('import-save').click();
  await id('recipe-detail').waitFor({ timeout: 5000 });
  const omelett = await page.evaluate(() => Object.values(JSON.parse(localStorage.getItem('prepmeup-v1')).state.recipes).find((r) => r.title === 'Feta-Omelett'));
  const by = (n) => omelett.ingredients.find((i) => i.name === n);
  check(by('Salz')?.unit === 'nach Gefühl' && by('Salz').amount === undefined && by('Olivenöl')?.unit === 'nach Gefühl' && !('amount' in by('Olivenöl') && by('Olivenöl').amount !== undefined), 'Gespeichert: „nach Gefühl“ ohne Zahl (keine 0 oder 1)');
  check(by('Bio-Ei Größe M')?.amount === 2 && by('Bio-Ei Größe M').unit === 'Stück', 'Gespeichert: „Bio-Ei Größe M“, 2 Stück');
  const detail = await id('recipe-detail').innerText();
  check(/Salz – nach Gefühl/.test(detail) && /Olivenöl – nach Gefühl/.test(detail), 'Rezept: „Salz – nach Gefühl“, „Olivenöl – nach Gefühl“');
  check(/ca\./.test(await id('protein-per-serving').innerText()) || /unvollständig/.test(detail), 'Nährwerte als unvollständig gekennzeichnet (Öl nicht quantifiziert)');
  await shot('48-rezept-nach-gefuehl');
  // Editor: gleiche kompakte Zeilen – eine Zutat geöffnet, kein Zahlenfeld bei „nach Gefühl“, Name frei änderbar
  await id('recipe-edit').click();
  await id('ing-label-0').waitFor();
  const names = await page.locator('[data-testid^="ing-label-"]').evaluateAll((els) => els.map((e) => e.innerText.trim()));
  const si = names.indexOf('Salz');
  check(si >= 0 && (await id(`ing-row-${si}`).innerText()).trim() === 'Nach Gefühl' && (await page.locator('[data-testid^="ing-name-"]').count()) === 0, 'Editor: kompakte Zeilen, „Nach Gefühl · Salz“, keine offenen Eingabefelder');
  await id(`ing-row-${si}`).click();
  check((await id(`ing-amount-${si}`).count()) === 0 && (await id(`ing-unit-${si}`).innerText()).includes('nach Gefühl'), 'Editor: „nach Gefühl“ ohne Mengenfeld');
  const fi = names.indexOf('Feta');
  await id(`ing-row-${fi}`).click();
  check((await page.locator('[data-testid^="ing-edit-"]').count()) === 1, 'Editor: immer nur eine Zutat geöffnet');
  const scrollBefore = await page.evaluate(() => Math.max(...[...document.querySelectorAll('div')].map((d) => d.scrollTop)));
  await id(`ing-name-${fi}`).fill('Feta natur');
  check((await id(`ing-amount-${fi}`).inputValue()) === '200', 'Editor: Name ändern lässt Menge unverändert');
  await id(`ing-unit-${fi}`).click();
  await id(`unit-${fi}-nach Gefühl`).click();
  check((await id(`ing-amount-${fi}`).count()) === 0, 'Editor: „nach Gefühl“ blendet Mengenfeld aus');
  await id(`ing-done-${fi}`).click();
  const scrollAfter = await page.evaluate(() => Math.max(...[...document.querySelectorAll('div')].map((d) => d.scrollTop)));
  check(scrollAfter > 0 && Math.abs(scrollAfter - scrollBefore) < 400, `Editor: Scrollposition bleibt beim Bearbeiten erhalten (${scrollBefore} → ${scrollAfter})`);
  await id('editor-save').click();
  await id('recipe-detail').waitFor();
  const om2 = await page.evaluate(() => Object.values(JSON.parse(localStorage.getItem('prepmeup-v1')).state.recipes).find((r) => r.title === 'Feta-Omelett'));
  const f2 = om2.ingredients.find((i) => i.name === 'Feta natur');
  check(f2 && f2.unit === 'nach Gefühl' && f2.amount === undefined, 'Editor: gespeichert ohne Zahl');

  // ── Frikadellen: Rezeptfoto + Fließtext-Beschreibung + Bedienelemente, dann Zutatenübersicht mit „Das hast du vermutlich“ ──
  await id('back').click();
  const fk1 = path.join(SHOTS, 'tmp-fk1.png');
  const fk2 = path.join(SHOTS, 'tmp-fk2.png');
  {
    const dark = async (file, body) => {
      const p2 = await ctx.newPage();
      await p2.setViewportSize({ width: 390, height: 844 });
      await p2.setContent(`<body style="margin:0;font-family:-apple-system,Helvetica,Arial;background:#2f3a43;color:#fff">${body}</body>`);
      await p2.screenshot({ path: file });
      await p2.close();
    };
    // Fotobereich: zufällige Farbflecken und Linien (statt eines echten Fotos) – liefert typischen Zeichensalat
    const photo = `<canvas id="ph" width="390" height="300"></canvas><script>
      const g = document.getElementById('ph').getContext('2d'); let s = 7; const r = () => (s = (s * 9301 + 49297) % 233280) / 233280;
      g.fillStyle = '#3b2a1e'; g.fillRect(0, 0, 390, 300);
      for (let i = 0; i < 900; i++) { g.fillStyle = 'hsl(' + (20 + r() * 25) + ',' + (30 + r() * 40) + '%,' + (15 + r() * 55) + '%)'; g.beginPath(); g.ellipse(r() * 390, r() * 300, 2 + r() * 14, 2 + r() * 9, r() * 3, 0, 7); g.fill(); }
      for (let i = 0; i < 140; i++) { g.strokeStyle = r() > 0.5 ? '#f3e7d3' : '#120c08'; g.lineWidth = 1 + r() * 2; g.beginPath(); const x = r() * 390, y = r() * 300; g.moveTo(x, y); g.lineTo(x + r() * 18 - 9, y + r() * 12 - 6); g.stroke(); }
    </script>`;
    await dark(fk1, `${photo}
      <div style="text-align:center;font-size:30px;font-weight:700;margin:14px 0 8px">Frikadellen</div>
      <div style="text-align:center;font-size:16px;line-height:1.45;color:#d5dbe0;padding:0 20px">500g Hackfleisch (Rind) 1Ei1 Zwiebel 1 Koblauchzehe 1 Esslöffel Senf Salz, Pfeffer, Paprika Paniermehl 2-3 EL ( so dass die Masse gut zusammenhält) Alles vermengen und Frikadellen formen Die Frikadellen nochmal in Paniermehl wenden ( backt sich besser) Dann von beiden Seiten gut anbraten und dann so 20 bis 25 Minuten bei etwas weniger Hitze brutzeln...</div>
      <div style="display:flex;justify-content:center;gap:12px;margin:16px 0"><span style="background:#1d262d;border-radius:22px;padding:10px 22px;font-weight:600">🔗 Öffne Website</span><span style="background:#1d262d;border-radius:22px;padding:10px 14px">⇪</span></div>
      <div style="margin:0 16px;background:#1d262d;border-radius:14px;padding:14px 18px;display:flex;justify-content:space-between;font-size:22px;font-weight:700"><span>4 Portionen</span><span>⊖ ⊕</span></div>
      <div style="margin:14px 16px 0;display:flex;justify-content:space-between;align-items:center;color:#c7cdd2;font-size:16px"><span>Ausgewählte Liste</span><span style="background:#3a4651;border-radius:10px;padding:8px 12px;color:#fff;font-weight:600">Wocheneinkauf ⌄</span></div>
      <div style="margin:12px 16px;background:#3d7a6c;border-radius:24px;padding:14px;text-align:center;font-weight:600;font-size:18px">5 Artikel hinzufügen</div>`);
    const tile = (n, a, bg = '#7fb8ae') => `<div style="background:${bg};border-radius:8px;margin:6px 14px;padding:12px 18px 12px 110px"><div style="font-size:19px;font-weight:700">${n}</div>${a ? `<div style="font-size:16px;margin-top:2px">${a}</div>` : ''}</div>`;
    await dark(fk2, `<div style="height:10px"></div>${tile('Hackfleisch', 'Rindt 500g')}${tile('Ei', '1')}${tile('Zwiebeln', '1')}${tile('Senf', '1 EL')}${tile('Knoblauch', '1 Zehe')}
      <div style="font-size:24px;font-weight:700;margin:18px 16px 6px">Das hast du vermutlich</div>${tile('Salz', '', '#6d7a83')}${tile('Pfeffer', '', '#6d7a83')}`);
  }
  await id('new-recipe').click();
  await id('import-bring-menu').click();
  [fc] = await Promise.all([page.waitForEvent('filechooser'), id('import-shot').click()]);
  await fc.setFiles([fk1, fk2]);
  await id('import-shot-1').waitFor();
  await id('import-read-shots').click();
  await id('bring-step-text').waitFor({ timeout: 120000 });
  {
    const t = await id('import-caption').inputValue();
    const ls = t.split('\n');
    const sec = (h) => { const i = ls.indexOf(h); const out = []; for (let k = i + 1; k < ls.length && ls[k].trim(); k++) out.push(ls[k]); return out; };
    console.log('  Bereinigter Text:\n    ' + ls.join('\n    '));
    check(ls[0] === 'Frikadellen', 'Frikadellen: keine Zeichenfolgen aus dem Foto vor dem Titel');
    check(ls[1] === '4 Portionen', 'Frikadellen: „4 Portionen“ aus dem Bedienelement übernommen');
    check(!/Öffne Website|Ausgewählte Liste|Wocheneinkauf|Artikel hinzufügen/.test(t), 'Frikadellen: keine Bring!-Bedienelemente im Text');
    const ings = sec('Zutaten');
    check(JSON.stringify(ings) === JSON.stringify(['500 g Hackfleisch (Rind)', '1 Ei', '1 Zwiebel', '1 Zehe Knoblauch', '1 EL Senf', 'Salz nach Gefühl', 'Pfeffer nach Gefühl', 'Paprika (Gewürz) nach Gefühl', '2–3 EL Paniermehl (so dass die Masse gut zusammenhält)']), `Frikadellen: Beschreibung und Zutatenübersicht zusammengeführt – jede Zutat einmal (${ings.join(' · ')})`);
    check(sec('Zubereitung').length === 3 && sec('Zubereitung')[1] === '2. Die Frikadellen nochmal in Paniermehl wenden (backt sich besser).', 'Frikadellen: drei getrennte Zubereitungsschritte');
    check((await id('import-raw').count()) === 0 && (await id('import-raw-toggle').innerText()).includes('Originaltext anzeigen'), '„Originaltext anzeigen“ – standardmäßig eingeklappt');
    await id('import-raw-toggle').click();
    check(/Öffne Website/.test(await id('import-raw').innerText()), 'Originaltext (unbearbeitet) aufklappbar');
    await shot('49-bring-bereinigt');
    await id('import-raw-toggle').click();
  }
  await id('import-draft').click();
  await id('import-review').waitFor();
  {
    const names = (await page.locator('[data-testid^="import-name-"]').allInnerTexts()).map((x) => x.trim());
    check(names.length === 9 && new Set(names).size === 9, `Frikadellen: 9 Zutaten ohne Dubletten (${names.join(' · ')})`);
    const pid = (await page.locator('[data-testid^="import-ing-"]', { hasText: 'Paniermehl' }).first().getAttribute('data-testid')).replace('import-ing-', '');
    check((await id(`import-amount-${pid}`).innerText()).trim() === '2–3 EL', 'Mengenspanne „2–3 EL“ bleibt erhalten');
    const st = (await id('import-check').innerText()).trim();
    if (await id('import-check-toggle').count()) await id('import-check-toggle').click();
    const open = (await id('import-check').innerText()).replace(/\s+/g, ' ');
    check(!/Menge fehlt|Zuordnung prüfen/.test(open), `Nur tatsächlich unklare Angaben markiert („${st.replace(/\s+/g, ' ')}“)`);
    await id('import-ingredients').scrollIntoViewIfNeeded();
    await shot('50-bring-frikadellen-zutaten');
    if (!(await page.locator('[data-testid^="import-kind-"][aria-checked="true"]').count())) await id('import-kind-dinner').click();
  }
  await id('import-save').click();
  await id('bring-saved').waitFor();
  await id('recipe-detail').waitFor({ timeout: 5000 });
  {
    const fr = await page.evaluate(() => Object.values(JSON.parse(localStorage.getItem('prepmeup-v1')).state.recipes).find((r) => r.title === 'Frikadellen'));
    check(fr.servings === 4 && fr.ingredients.length === 9 && fr.steps.length === 3 && fr.minutes === undefined, 'Gespeichert: 4 Portionen, 9 Zutaten, 3 Schritte, 20–25 Min. nicht als Gesamtzeit');
    const pm = fr.ingredients.find((i) => i.name.startsWith('Paniermehl'));
    check(pm.amount === 3 && Math.abs(pm.rangeMin - 2 / 3) < 1e-6, 'Gespeichert: Paniermehl als Spanne');
    check(fr.ingredients.filter((i) => /hackfleisch/i.test(i.name)).length === 1, 'Hackfleisch nur einmal – Einkauf und Nährwerte nicht doppelt');
    check(/2–3 EL/.test(await id('recipe-detail').innerText()), 'Rezeptansicht zeigt „2–3 EL Paniermehl“');
  }
  for (const f of [fk1, fk2]) fs.rmSync(f, { force: true });

  // ── andere Importwege unverändert ──
  await id('back').click();
  await id('new-recipe').click();
  await id('import-recipe').click();
  check((await id('import-link').count()) === 1 && (await id('bring-progress').count()) === 0, 'Link-Import behält das Linkfeld');
  await id('sheet-close').click();
  await page.waitForTimeout(200);

  // ── iPad + Harbor Blue ──
  await page.setViewportSize({ width: 1180, height: 820 });
  await id('new-recipe').click();
  await id('import-bring-menu').click();
  [fc] = await Promise.all([page.waitForEvent('filechooser'), id('import-shot').click()]);
  await fc.setFiles([b1, b2]);
  await id('import-shot-1').waitFor();
  check(await noHScroll(), 'iPad: kein horizontales Scrollen');
  check(await footerBtn('import-read-shots'), 'iPad: Hauptaktion unten');
  await shot('44-bring-ipad');
  await id('sheet-close').click();
  await page.setViewportSize({ width: 390, height: 844 });
  await id('tab-profil').click();
  await id('row-design').waitFor();
  if (!(await id('design-card').count())) await id('row-design').click();
  await id('design-harbor').click();
  await page.waitForTimeout(300);
  await id('tab-rezepte').click();
  await id('new-recipe').click();
  await id('import-bring-menu').click();
  [fc] = await Promise.all([page.waitForEvent('filechooser'), id('import-shot').click()]);
  await fc.setFiles([b1, b2]);
  await id('import-shot-1').waitFor();
  await id('import-read-shots').click();
  await id('bring-step-text').waitFor({ timeout: 120000 });
  const pinkBg = await id('bring-progress-text').evaluate((e) => getComputedStyle(e).backgroundColor);
  check(pinkBg !== pBg, `Harbor Blue: Akzentfarbe des Designs (${pinkBg})`);
  check(await noHScroll(), 'Kein horizontales Scrollen');
  await shot('45-bring-harbor');

  for (const f of [b1, b2, b3]) fs.rmSync(f, { force: true });
  check(errors.length === 0, `Keine Laufzeitfehler${errors.length ? ': ' + errors.join(' | ') : ''}`);
  await browser.close();
  server.close();
  console.log(failures ? `${failures} Prüfung(en) fehlgeschlagen` : 'Alle Prüfungen bestanden');
  process.exit(failures ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
