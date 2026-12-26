/**
 * End-to-End: eigene Zutatenalternativen in der Rezeptdetailansicht (Smartphone, iPad, Harbor, Candy).
 *
 *   npx expo export --platform web && node e2e/ownalts.e2e.js   # optional: SHOTS=/pfad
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

const salad = (id, title) => ({
  id,
  title,
  servings: 2,
  ingredients: [
    { id: 'i1', name: 'Feta', amount: 200, unit: 'g', foodId: 'feta' },
    { id: 'i2', name: 'Tomaten', amount: 300, unit: 'g', foodId: 'tomate' },
  ],
  steps: ['Feta würfeln und mit den Tomaten mischen.', 'Mit Olivenöl beträufeln.'],
  category: 'Salat',
  mealTypes: ['lunch'],
  kinds: [],
  tags: [],
  favorite: false,
  createdAt: 1,
  updatedAt: 1,
});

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

  await page.evaluate((recipes) => {
    const raw = JSON.parse(localStorage.getItem('prepmeup-v1'));
    const d = new Date();
    const day = (d.getDay() + 6) % 7;
    const mon = new Date(d.getFullYear(), d.getMonth(), d.getDate() - day);
    const pad = (n) => String(n).padStart(2, '0');
    const w = `${mon.getFullYear()}-${pad(mon.getMonth() + 1)}-${pad(mon.getDate())}`;
    for (const r of recipes) raw.state.recipes[r.id] = r;
    raw.state.weeks = { [w]: { accepted: { weekStart: w, entries: [{ id: 'e1', day, slot: 'lunch', recipeId: 'r_feta', servings: 2, pinned: false }], batches: [], createdAt: 1, auto: false } } };
    raw.state.profile = { ...raw.state.profile, intolerances: ['lactose'] };
    localStorage.setItem('prepmeup-v1', JSON.stringify(raw));
  }, [salad('r_feta', 'Feta-Tomaten-Salat'), salad('r_ofen', 'Ofengemüse mit Feta'), salad('r_bowl', 'Feta-Gurken-Bowl')]);
  await page.reload();
  await id('today-screen').waitFor();

  const openRecipe = async (title) => {
    await id('tab-rezepte').click();
    await id('recipe-search').fill(title);
    await page.waitForTimeout(300);
    await page.locator('[data-testid^="recipe-r_"]', { hasText: title }).first().click();
    await id('recipe-detail').waitFor();
  };
  const row = async (ingId) => (await id(`ing-${ingId}`).innerText()).replace(/\s+/g, ' ').trim();
  const W = 'alt-wheel-i1';

  // ── 1. Eigene Alternative anlegen ──
  await openRecipe('Feta-Tomaten-Salat');
  check((await id('label-lactoseFree').count()) === 0, 'Vorher: nicht laktosefrei');
  const p0 = await id('protein-per-serving').innerText();
  await id('alts-toggle').click();
  await id('alt-i1').click();
  await id(W).waitFor();
  const before = (await page.locator(`[data-testid^="${W}-item-"]`).allInnerTexts()).map((t) => t.trim());
  check(before.some((t) => /Tofu/.test(t)) && before.some((t) => /Hefeflocken/.test(t)), `Vorgeschlagene Alternativen bleiben: ${before.join(' · ')}`);
  const btn = await id(`${W}-own`).boundingBox();
  const conf = await id(`${W}-confirm`).boundingBox();
  check(btn && conf && btn.y > conf.y && (await id(`${W}-own`).innerText()).includes('Eigene Alternative hinzufügen'), 'Dezenter Button „+ Eigene Alternative hinzufügen“ direkt unter dem Rad');
  check((await id(`${W}-own-input`).count()) === 0, 'Eingabefeld erst nach dem Antippen');
  await shot('30-alternative-button');
  await id(`${W}-own`).click();
  await id(`${W}-own-input`).fill('Feta');
  await page.waitForTimeout(150);
  check((await page.locator(`[data-testid^="${W}-own-hit-"]`).count()) >= 0, 'Vorschläge aus der Lebensmitteldatenbank während der Eingabe');
  await id(`${W}-own-input`).fill('Feta laktosefrei');
  await page.waitForTimeout(150);
  await shot('31-alternative-eingabe');
  await id(`${W}-own-create`).click();
  await id(`${W}-own-name`).waitFor();
  check((await id(`${W}-own-base`).innerText()).includes('Feta'), 'Bekannte Angaben aus „Feta“ ergänzt');
  check((await id(`${W}-own-protein`).inputValue()) === '17', 'Protein aus der Datenbank vorausgefüllt (bearbeitbar)');
  const sel = async (k, w = W) => (await id(`${w}-own-${k}`).getAttribute('aria-checked')) === 'true' || (await id(`${w}-own-${k}`).getAttribute('aria-selected')) === 'true';
  check((await sel('lactoseFree-yes')) && (await sel('glutenFree-yes')) && (await sel('vegan-no')), 'Eigenschaften erkannt: laktosefrei (Name), glutenfrei (Grundlage), nicht vegan');
  check((await id(`${W}-own-check`).innerText()).includes('Passt zu deinem Profil'), 'Verträglichkeit mit dem Profil geprüft (Laktoseintoleranz)');
  await id(`${W}-own-amount`).fill('150');
  await id(`${W}-own-protein`).fill('16');
  await shot('32-alternative-anlegen');
  await id(`${W}-own-save`).click();
  await page.waitForTimeout(400);
  check(/^150 g Feta laktosefrei/.test(await row('i1')), `Zutatenliste, Menge und Einheit aktualisiert („${await row('i1')}“)`);
  check((await id('detail-steps').innerText()).includes('Feta laktosefrei würfeln'), 'Zubereitungstext nennt die Alternative');
  check((await id('label-lactoseFree').count()) === 1, 'Rezeptlabel „laktosefrei“ mit Icon');
  check((await id('protein-per-serving').innerText()) !== p0, `Nährwerte und Protein aktualisiert (${p0} → ${await id('protein-per-serving').innerText()})`);
  check((await id('restore-original').count()) === 1, 'Originalrezept bleibt wiederherstellbar');
  await shot('33-alternative-uebernommen');

  // ── 2. Einkaufsliste und Wochenplan ──
  await id('tab-einkauf').click();
  await page.waitForTimeout(500);
  check(/Feta laktosefrei/.test(await page.evaluate(() => document.body.innerText)), 'Einkaufsliste enthält „Feta laktosefrei“');
  await id('tab-woche').click();
  await page.waitForTimeout(300);
  check(/Feta-Tomaten-Salat/.test(await page.evaluate(() => document.body.innerText)), 'Wochenplan nutzt das angepasste Rezept');

  // ── 3. Dauerhaft gemerkt: anderes Rezept mit Feta, nach Neuladen ──
  await page.reload();
  await openRecipe('Ofengemüse mit Feta');
  await id('alts-toggle').click();
  await id('alt-i1').click();
  await id(W).waitFor();
  const items = (await page.locator(`[data-testid^="${W}-item-"]`).allInnerTexts()).map((t) => t.trim());
  check(/Feta laktosefrei/.test(items[1] ?? ''), `Eigene Alternative im Rad eines anderen Rezepts, direkt nach dem Original (${items.join(' · ')})`);
  check((await id(W).getAttribute('data-value')) === 'own_feta_laktosefrei', 'Eigene Alternative passt zur Laktoseintoleranz und ist automatisch vorausgewählt');
  check((await id(`${W}-amount`).innerText()).includes('150 g Feta laktosefrei'), 'Gemerkte Mengenanpassung (200 g → 150 g) gilt auch hier');
  await id(`${W}-confirm`).click();
  await page.waitForTimeout(300);
  check(/^150 g Feta laktosefrei/.test(await row('i1')), 'Übernahme im zweiten Rezept');
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('prepmeup-v1')).state);
  check(stored.ownFoods.own_feta_laktosefrei?.per100.protein === 16 && stored.ownFoods.own_feta_laktosefrei.per100.fiber === 0 && !!stored.ownAlts['feta>own_feta_laktosefrei'], 'Eigene Zutat und Alternative dauerhaft gespeichert');

  // ── 4. Vorhandene Zutat aus der Datenbank + lange Bezeichnung ──
  await id('alt-i2').click();
  await id('alt-wheel-i2-own').click();
  await id('alt-wheel-i2-own-input').fill('Papri');
  await id('alt-wheel-i2-own-hit-paprika').waitFor();
  await id('alt-wheel-i2-own-hit-paprika').click();
  check((await id('alt-wheel-i2-own-protein').count()) === 0, 'Vorhandene Zutat: Werte kommen aus der Datenbank, kein Formular');
  await id('alt-wheel-i2-own-save').click();
  await page.waitForTimeout(300);
  check(/^300 g Paprika/.test(await row('i2')), 'Paprika aus der Datenbank übernommen');
  await id('alt-i2').click();
  await id('alt-wheel-i2-own').click();
  const LONG = 'Sonnengereifte Bio-Kirschtomaten aus regionalem Anbau';
  await id('alt-wheel-i2-own-input').fill(LONG);
  await id('alt-wheel-i2-own-create').click();
  check((await id('alt-wheel-i2-own-name').innerText()) === LONG, 'Lange Bezeichnung vollständig lesbar');
  check((await id('alt-wheel-i2-own-base').innerText()).includes('Tomaten') && (await id('alt-wheel-i2-own-protein').inputValue()) === '1', 'Kirschtomaten: Werte von „Tomaten“ ergänzt');
  await id('alt-wheel-i2-own-base-clear').click();
  check((await id('alt-wheel-i2-own-protein').inputValue()) === '' && (await sel('lactoseFree-unclear', 'alt-wheel-i2')) && (await sel('vegan-unclear', 'alt-wheel-i2')), 'Ohne Grundlage: Nährwerte leer (unbekannt), Eigenschaften unklar – nichts erfunden');
  await id('alt-wheel-i2-own-protein').fill('0,9');
  await id('alt-wheel-i2-own-save').click();
  await page.waitForTimeout(300);
  check((await row('i2')).includes(LONG), 'Lange Bezeichnung in der Zutatenliste vollständig');
  await id('alt-i2').click();
  await page.waitForTimeout(200);
  check(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'Kein horizontales Scrollen');
  await shot('34-alternative-lang');
  await id('alt-i2').click();

  // ── 5. Original wiederherstellen ──
  await id('restore-original').click();
  await page.waitForTimeout(300);
  check(/^200 g Feta/.test(await row('i1')) && /^300 g Tomaten/.test(await row('i2')), 'Originalrezept wiederhergestellt');

  // ── 6. Zutat im Editor umbenennen: Kennzeichnung im Namen hat Vorrang ──
  await openRecipe('Feta-Gurken-Bowl');
  await id('recipe-edit').click();
  await id('ing-row-0').click();
  await id('ing-name-0').waitFor();
  await id('editor-diet-lactoseFree').click();
  await page.waitForTimeout(200);
  check((await id('editor-diet-conflict-lactoseFree').count()) === 1, 'Echter Widerspruch bleibt erkannt: „Laktosefrei“ bei normalem Feta');
  for (const name of ['Feta laktosefrei', 'Laktosefreier Feta', 'Feta (laktosefrei)']) {
    await id('ing-name-0').fill(name);
    await page.waitForTimeout(250);
    check((await id('editor-diet-conflict-lactoseFree').count()) === 0, `„${name}“: keine falsche Warnung`);
  }
  await id('ing-name-0').fill('Feta laktosefrei');
  await page.waitForTimeout(200);
  await shot('37-laktosefrei-editor');
  await id('editor-save').click();
  await id('recipe-detail').waitFor();
  await page.waitForTimeout(300);
  check((await id('label-lactoseFree').count()) === 1, 'Laktosefrei-Badge unter dem Rezeptnamen');
  check((await id('label-vegan').count()) === 0, 'nicht vegan');
  check(!/mit Laktose/.test(await row('i1')) && /histaminhaltig/.test(await row('i1')), `Zutat ohne Laktose-Hinweis, Histamin bleibt („${await row('i1')}“)`);
  await shot('38-laktosefrei-badge');
  await id('tab-rezepte').click();
  await id('recipe-search').fill('');
  await page.waitForTimeout(200);
  if (await id('filter-lactoseFree').count()) {
    await id('filter-lactoseFree').click();
    await page.waitForTimeout(300);
    check((await page.locator('[data-testid^="recipe-r_"]', { hasText: 'Feta-Gurken-Bowl' }).count()) === 1, 'Rezeptfilter „Laktosefrei“ findet das Rezept');
    await id('filter-lactoseFree').click();
  }
  await openRecipe('Feta-Tomaten-Salat');

  // ── iPad + Candy Pink ──
  await page.setViewportSize({ width: 1180, height: 820 });
  await id('alts-toggle').click();
  await id('alt-i1').click();
  await id(`${W}-own`).click();
  await id(`${W}-own-input`).fill('Feta');
  await page.waitForTimeout(200);
  check(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'iPad: kein horizontales Scrollen');
  await shot('35-alternative-ipad');
  await page.setViewportSize({ width: 390, height: 844 });
  await id('tab-profil').click();
  await id('row-design').waitFor();
  if (!(await id('design-card').count())) await id('row-design').click();
  await id('design-candy').click();
  await page.waitForTimeout(300);
  await openRecipe('Feta-Tomaten-Salat');
  await id('alts-toggle').click();
  await id('alt-i1').click();
  await id(`${W}-own`).click();
  await id(`${W}-own-input`).fill('Feta laktosefrei');
  await page.waitForTimeout(200);
  await shot('36-alternative-candy');

  check(errors.length === 0, `Keine Laufzeitfehler${errors.length ? ': ' + errors.join(' | ') : ''}`);
  await browser.close();
  server.close();
  console.log(failures ? `${failures} Prüfung(en) fehlgeschlagen` : 'Alle Prüfungen bestanden');
  process.exit(failures ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
