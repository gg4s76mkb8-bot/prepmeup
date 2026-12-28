/**
 * End-to-End: „Aus Text erstellen“ – Menü, Text einfügen (Zwischenablage), gemeinsame Rezeptanalyse
 * (ChatGPT-Markdown, Tabellen, Fließtext, Salat ohne Portionen), „Entwurf prüfen“ mit nur fehlenden Angaben,
 * Nährwertabgleich, Speichern, iPad und Harbor Blue.
 *
 *   npx expo export --platform web && node e2e/textimport.e2e.js   # optional: SHOTS=/pfad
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
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'de-DE', permissions: ['clipboard-read', 'clipboard-write'] });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const id = (t) => page.locator(`[data-testid="${t}"]`);
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, `${n}.png`) });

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
  const noHScroll = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
  const FX = (f) => fs.readFileSync(path.join(__dirname, '..', 'src', 'domain', '__fixtures__', 'text', f), 'utf8');
  const status = async () => (await id('import-check').innerText()).replace(/[^\p{L}\p{N}·.,„“ ]/gu, ' ').replace(/\s+/g, ' ').trim();
  const recipes = () => page.evaluate(() => Object.values(JSON.parse(localStorage.getItem('prepmeup-v1')).state.recipes));
  const openTextImport = async () => {
    await id('tab-rezepte').click();
    await id('new-recipe').click();
    await id('import-text-menu').waitFor();
  };

  // ── 1. Neue Importoption im Menü ──
  await openTextImport();
  const menu = await id('new-recipe-list').innerText();
  check(['Rezept selbst erstellen', 'Link', 'Bring!', 'Screenshots', 'Aus Text erstellen'].every((t) => menu.includes(t)), 'Menü: alle bisherigen Wege plus „Aus Text erstellen“');
  check((await id('import-text-menu').innerText()).includes('ChatGPT, Notizen & mehr'), 'Zusatz „ChatGPT, Notizen & mehr“');
  await page.waitForTimeout(500);
  await shot('60-menue-aus-text');
  await id('import-text-menu').click();

  // ── 2. Text einfügen ──
  await id('import-text-view').waitFor();
  const view = await id('import-sheet').innerText();
  check(view.includes('Rezept aus Text erstellen') && view.includes('Füge deinen Rezepttext ein. Prepmeup übernimmt den Rest.'), 'Überschrift und Hinweis');
  check((await id('import-text-paste').innerText()).includes('Aus Zwischenablage einfügen') && (await id('import-text-create').innerText()).includes('Rezept erstellen'), 'Buttons „Aus Zwischenablage einfügen“ und „Rezept erstellen“');
  check((await id('import-text-create').getAttribute('aria-disabled')) === 'true', '„Rezept erstellen“ erst mit Text aktiv');
  const createBox = await id('import-text-create').boundingBox();
  check(createBox.y + createBox.height > 844 - 120, 'Primärer Button am unteren Bildschirmrand');
  // kompletter ChatGPT-Text über die Zwischenablage
  await page.evaluate((t) => navigator.clipboard.writeText(t), FX('chatgpt-pancakes.md'));
  await id('import-text-paste').click();
  await page.waitForTimeout(300);
  check((await id('import-text-input').inputValue()).includes('## 🛒 Zutaten'), 'Gesamter Text aus der Zwischenablage eingefügt (Markdown, Emojis)');
  await shot('61-text-eingefuegt');
  await id('import-text-create').click();

  // ── 3. Entwurf prüfen: nur Fehlendes ──
  await id('import-review').waitFor();
  await page.waitForTimeout(300);
  check((await id('import-sheet').innerText()).includes('Entwurf prüfen'), 'Ansicht „Entwurf prüfen“');
  check((await id('import-title').inputValue()) === 'Protein-Pancakes', 'Rezeptname ohne Chat-Einleitung und Emoji');
  let st = await status();
  check(/^Rezept erkannt · 1 Angabe zu ergänzen$/.test(st), `Kompakte Zusammenfassung: „${st}“`);
  await id('import-check-toggle').click();
  const items = await id('import-check-list').innerText();
  check(/Glutenfrei.*laut Text.*prüfen/.test(items) && !/Portionen|Rezeptart|Menge fehlt/.test(items), 'Nur Unklares: „Glutenfrei“ laut Text prüfen (Backpulver) – Portionen, Kategorie, Mengen sind erkannt');
  const meta = (await id('import-meta').innerText()).replace(/\s+/g, ' ');
  check(meta.includes('2 Portionen') && meta.includes('20 Min.'), `2 Portionen und 20 Min. übernommen (${meta})`);
  check((await id('import-kind-breakfast').getAttribute('aria-checked')) === 'true' || (await id('import-kind-breakfast').getAttribute('aria-selected')) === 'true', 'Kategorie Frühstück übernommen');
  check((await id('import-ingredients-toggle').innerText()).includes('6 Zutaten erkannt') && (await page.locator('[data-testid^="import-name-"]').count()) === 0, 'Vollständige Zutaten: zugeklappt, „6 Zutaten erkannt“');
  check((await id('import-steps-toggle').innerText()).includes('5 Schritte erkannt') && (await id('import-step-0').count()) === 0, 'Zubereitung: zugeklappt, „5 Schritte erkannt“');
  check((await id('import-nutrition-fold-toggle').getAttribute('aria-expanded')) === 'false', 'Nährwerte standardmäßig eingeklappt');
  await shot('62-entwurf-pruefen');
  // Kennzeichnung bestätigen ⇒ Zusammenfassung aktualisiert sich sofort
  await id('import-diet-glutenFree').click();
  await page.waitForTimeout(200);
  st = await status();
  check(st === 'Rezept erkannt · bereit zum Speichern', `Nach Bestätigung: „${st}“`);
  // Zutaten aufklappen: Mengen, Einheiten, „nach Gefühl“
  await id('import-ingredients-toggle').click();
  const names = await page.locator('[data-testid^="import-name-"]').allInnerTexts();
  const amounts = await page.locator('[data-testid^="import-amount-"]').allInnerTexts();
  check(names.length === 6 && amounts.join('|').includes('150 g') && amounts.join('|').includes('200 ml') && amounts.some((a) => /Nach Gefühl/i.test(a)), `Zutaten getrennt nach Menge, Einheit, Name (${amounts.join(', ')})`);
  await id('import-steps-toggle').click();
  const step0 = await id('import-step-0').innerText();
  check(step0.startsWith('Mixen: Haferflocken') && !step0.includes('**'), 'Schritte ohne Markdown');
  check((await id('import-step-5').count()) === 0, 'Alternativen, Aufbewahrung, Tipps sind keine Schritte');
  // Zusatzinformationen aufklappbar
  await id('import-info-toggle').click();
  check((await id('import-description').inputValue()).startsWith('Fluffige Pancakes') && /2 Tage haltbar/.test(await id('import-storage').inputValue()), 'Beschreibung und Aufbewahrung übernommen');
  const infoTxt = await id('import-info').innerText();
  check(infoTxt.includes('Alternative: Statt Mandelmilch') && infoTxt.includes('Tipp: Für extra Protein'), 'Alternativen und Tipps als Hinweise');
  check((await id('import-presentation').innerText()).includes('ergänzt'), 'Anrichten übernommen');
  // Nährwerte: Abgleich, nicht ungeprüft übernommen
  await id('import-nutrition-fold-toggle').click();
  await page.waitForTimeout(200);
  const nc = await id('import-nutrition-check').innerText();
  await id('import-nutrition-check').scrollIntoViewIfNeeded();
  check(/Text 430 kcal/.test(nc) && /berechnet/.test(nc) && /Text 21 g/.test(nc), 'Nährwerte aus dem Text nur zum Abgleich mit der Berechnung');
  await shot('63-naehrwerte-abgleich');
  check(await noHScroll(), 'Kein horizontales Scrollen');

  // ── 4. Speichern ──
  await id('import-save').click();
  await id('recipe-detail').waitFor({ timeout: 5000 });
  const saved = (await recipes()).find((r) => r.title === 'Protein-Pancakes');
  check(!!saved && saved.servings === 2 && saved.minutes === 20 && saved.kinds.includes('breakfast') && saved.importInfo.from === 'text', 'Gespeichert: Portionen, Zeit, Kategorie, Herkunft „Text“');
  check(saved.ingredients.length === 6 && saved.steps.length === 5 && saved.ingredients.find((i) => /Kokosöl/.test(i.name)).unit === 'nach Gefühl', 'Gespeichert: 6 Zutaten, 5 Schritte, „nach Gefühl“ ohne Zahl');
  check(saved.description.startsWith('Fluffige') && /einfrieren/.test(saved.storage) && saved.notes.some((n) => n.startsWith('Alternative:')) && saved.catOverrides?.glutenFree === true && !saved.manualPerServing, 'Gespeichert: Beschreibung, Aufbewahrung, Alternativen, bestätigte Kennzeichnung; Nährwerte berechnet');
  check((await id('detail-description').innerText()).startsWith('Fluffige') && /einfrieren/.test(await id('detail-storage').innerText()), 'Rezeptansicht: Beschreibung und Lagerung');
  await shot('64-rezept-gespeichert');

  // ── 5. Salat mit Tabellen-freiem Text: alles erkannt ⇒ sofort speicherbar ──
  await id('back').click();
  await openTextImport();
  await id('import-text-menu').click();
  await id('import-text-input').fill(FX('salad-alts.txt'));
  await id('import-text-create').click();
  await id('import-review').waitFor();
  st = await status();
  check(st === 'Rezept erkannt · bereit zum Speichern' && (await id('import-save').getAttribute('aria-disabled')) !== 'true', `Salat: keine Portionszahl nötig (Rezeptmenge), sofort speicherbar („${st}“)`);
  check((await id('import-batch').count()) === 1 && (await id('import-servings').count()) === 0, 'Salat: feste Rezeptmenge statt Portionsabfrage');
  await id('import-save').click();
  await id('recipe-detail').waitFor({ timeout: 5000 });
  const salad = (await recipes()).find((r) => r.title === 'Griechischer Nudelsalat');
  check(salad.kinds.includes('salad') && salad.tags.includes('Meal Prep') && salad.notes.some((n) => /^Meal Prep:/.test(n)), 'Salat gespeichert: Kategorie, Meal-Prep-Hinweis');

  // ── 6. Fließtext ohne Portionsangabe: nur die fehlende Angabe wird abgefragt ──
  await id('back').click();
  await openTextImport();
  await id('import-text-menu').click();
  await id('import-text-input').fill(FX('prose-gnocchi.txt'));
  await id('import-text-create').click();
  await id('import-review').waitFor();
  st = await status();
  await id('import-check-toggle').click();
  const gi = await id('import-check-list').innerText();
  await id('import-ingredients-toggle').click();
  const gNames = (await page.locator('[data-testid^="import-name-"]').allInnerTexts()).join(', ');
  check(/Portionen festlegen/.test(gi), `Fließtext: Portionen werden abgefragt, nicht erfunden („${st}“)`);
  check(/Gnocchi/.test(gNames) && /Mozzarella/.test(gNames) && !/Blech|Abendessen/.test(gNames), `Fließtext: Zutaten aus den Sätzen, keine Geräte (${gNames})`);
  await shot('68-fliesstext');
  await id('import-servings-ok').click();
  await page.waitForTimeout(200);
  check(!/Portionen festlegen/.test(await id('import-sheet').innerText()), 'Nach Bestätigung verschwindet „Portionen festlegen“');
  await id('import-cancel').click();
  await page.waitForTimeout(300);

  // ── 7. iPad + Harbor Blue ──
  await id('tab-profil').click();
  await id('row-design').waitFor();
  if (!(await id('design-card').count())) await id('row-design').click();
  await id('design-harbor').click();
  await page.waitForTimeout(300);
  await page.setViewportSize({ width: 1180, height: 820 });
  await openTextImport();
  await page.waitForTimeout(500);
  await shot('65-menue-ipad-harbor');
  await id('import-text-menu').click();
  await id('import-text-input').fill(FX('table-curry.md'));
  await shot('66-text-ipad-harbor');
  await id('import-text-create').click();
  await id('import-review').waitFor();
  await page.waitForTimeout(300);
  check((await id('import-title').inputValue()) === 'Linsen-Curry mit Spinat' && (await id('import-ingredients-toggle').innerText()).includes('8 Zutaten'), 'iPad: Markdown-Tabellen erkannt (8 Zutaten)');
  check(await noHScroll(), 'iPad: kein horizontales Scrollen');
  await shot('67-entwurf-ipad-harbor');

  check(errors.length === 0, `Keine Laufzeitfehler${errors.length ? ': ' + errors.join(' | ') : ''}`);
  console.log(failures ? `${failures} Prüfung(en) fehlgeschlagen` : 'Alle Prüfungen bestanden');
  await browser.close();
  server.close();
  process.exit(failures ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
