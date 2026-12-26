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
