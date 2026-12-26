/**
 * End-to-End: Rezeptplanung und Einkaufsliste verknüpft – Himbeerkuchen aus der Rezeptsammlung über das
 * Kalender-Icon für Sonntag einplanen (heute Freitag, Einkauf Samstag), Einkaufsauswahl, Wochenplan,
 * Einkaufsliste mit Einkaufstag und Herkunft, Rezepte der Folgewoche, Einkaufswagen-Icon ohne Wochenplan,
 * Löschen, eigene Artikel, Wochenwechsel ohne doppelten Einkauf, iPad und Harbor Blue.
 *
 *   npx expo export --platform web && node e2e/recipeplan.e2e.js   # optional: SHOTS=/pfad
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


const ing = (id, name, amount, unit, foodId, extra = {}) => ({ id, name, amount, unit, foodId, ...extra });
const base = { steps: ['Zubereiten.'], tags: [], favorite: false, createdAt: 1, updatedAt: 1 };
const HIMB = {
  ...base,
  id: 'r_himb',
  title: 'Himbeerkuchen',
  servings: 12,
  kinds: ['cake'],
  category: 'Kuchen',
  mealTypes: ['snack'],
  ingredients: [
    ing('h1', 'Himbeeren', 250, 'g', undefined),
    ing('h2', 'Eier', 3, 'Stück', 'ei'),
    ing('h3', 'Magerquark laktosefrei', 500, 'g', 'quark_lf'),
    ing('h4', 'Weizenmehl', 250, 'g', 'weizenmehl'),
    ing('h5', 'Zucker', 150, 'g', 'zucker'),
    ing('h6', 'Backpulver', 1, 'Päckchen', 'backpulver'),
    ing('h7', 'Rapsöl', 50, 'ml', 'rapsoel'),
    ing('h8', 'Salz', 1, 'Prise', 'gewuerz'),
    ing('h9', 'Wasser', 50, 'ml', 'wasser'),
  ],
};
const MUFF = {
  ...base,
  id: 'r_muff',
  title: 'Frühstücksmuffins',
  servings: 2,
  category: 'Frühstück',
  mealTypes: ['breakfast'],
  kinds: ['breakfast'],
  ingredients: [ing('m1', 'Eier', 3, 'Stück', 'ei'), ing('m2', 'Banane', 2, 'Stück', 'banane'), ing('m3', 'Haferflocken', 100, 'g', 'haferflocken')],
};
const DIP = {
  ...base,
  id: 'r_dip',
  title: 'Kräuterdip',
  servings: 4,
  category: 'Snack',
  mealTypes: ['snack'],
  kinds: ['dip'],
  ingredients: [ing('d1', 'Frischkäse', 200, 'g', 'frischkaese'), ing('d2', 'Schnittlauch', 1, 'Bund', undefined), ing('d3', 'Salz', 1, 'Prise', 'gewuerz')],
};
const CUR = '2026-12-28';
const NEXT = '2027-01-04';

(async () => {
  await new Promise((r) => server.listen(0, r));
  const base = `http://localhost:${server.address().port}/`;
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'de-DE' });
  const page = await ctx.newPage();
  // heute: Freitag, 1. Januar 2027
  await page.clock.setFixedTime(new Date('2027-01-01T10:00:00'));
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const id = (t) => page.locator(`[data-testid="${t}"]`);
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, `${n}.png`) });
  const rowOf = (name) => page.locator('[data-testid^="shop-row-"]', { has: page.locator(`text="${name}"`) }).first();
  const isOn = async (name) => (await rowOf(name).getAttribute('aria-checked')) === 'true';
  const secText = async (sec) => ((await id(`shop-choice-${sec}`).count()) ? (await id(`shop-choice-${sec}`).innerText()).replace(/\s+/g, ' ') : '');
  const state = () => page.evaluate(() => JSON.parse(localStorage.getItem('prepmeup-v1')).state);
  const body = async () => (await page.locator('body').innerText()).replace(/\s+/g, ' ');
  const openList = async () => {
    await id('tab-einkauf').click();
    await id('sl-tab-list').click();
    await page.waitForTimeout(400);
  };
  const itemRow = (name) => page.locator('[data-testid^="shop-"]:not([data-testid^="shop-row"]):not([data-testid^="shop-choice"]):not([data-testid^="shop-day"]):not([data-testid="shop-filter"])', { hasText: name }).first();
  const openRecipe = async (rid, q) => {
    await id('tab-rezepte').click();
    await page.waitForTimeout(300);
    if (await id('recipe-search').count()) await id('recipe-search').fill(q);
    await page.waitForTimeout(300);
    await id(`recipe-${rid}`).click();
    await id('recipe-detail').waitFor();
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


  await page.evaluate(({ recipes, CUR, NEXT }) => {
    const raw = JSON.parse(localStorage.getItem('prepmeup-v1'));
    for (const r of recipes) raw.state.recipes[r.id] = r;
    raw.state.profile = { ...raw.state.profile, people: 1, shopDays: [5], kitchenBasics: { weizenmehl: true } };
    const plan = (w, entries) => ({ accepted: { weekStart: w, entries, batches: [], createdAt: 1, auto: false } });
    raw.state.weeks = {
      [CUR]: plan(CUR, []),
      [NEXT]: plan(NEXT, [{ id: 'e_muff', day: 0, slot: 'breakfast', recipeId: 'r_muff', servings: 2, pinned: false }]),
    };
    raw.state.pantry = [];
    localStorage.setItem('prepmeup-v1', JSON.stringify(raw));
  }, { recipes: [HIMB, MUFF, DIP], CUR, NEXT });
  await page.reload();
  await id('today-screen').waitFor();

  // ── 1.–4. Himbeerkuchen aus der Rezeptsammlung über das Kalender-Icon einplanen ──
  await openRecipe('r_himb', 'Himbeer');
  check((await id('recipe-plan').count()) === 1 && (await id('recipe-cart').count()) === 1, 'Rezeptansicht: Kalender- und Einkaufswagen-Icon in der Icon-Leiste');
  await shot('70-rezept-icons');
  await id('recipe-plan').click();
  await id('plan-recipe').waitFor();
  await id('plan-date-2').click();
  const dateText = await id('plan-date-text').innerText();
  check(/Sonntag, 3\. Januar/.test(dateText), `Datum: Sonntag gewählt (${dateText})`);
  await id('plan-slot-snack').click();
  check((await id('plan-servings-value').innerText()).includes('12'), 'Rezeptmenge: ganzer Kuchen (12 Stücke)');
  await shot('71-rezept-einplanen');
  await id('plan-recipe-next').click();

  // ── 5.–7. Automatische Zutatenauswahl ──
  await id('shop-choice').waitFor();
  await page.waitForTimeout(700);
  const need = await secText('need');
  const home = await secText('home');
  console.log('  Muss eingekauft werden: ' + need);
  console.log('  Eventuell zu Hause: ' + home);
  check(/Himbeerkuchen/.test(await id('shop-choice-title').innerText()) && /So, 3\.1\./.test(await id('shop-choice-sub').innerText()), 'Auswahl: Rezept und Tag (So, 3.1.)');
  check(/Himbeer|Beeren/.test(need) && /Eier/.test(need) && /quark/i.test(need), 'Das brauchst du: Himbeeren, Eier, Quark (laktosefrei)');
  check(['Zucker', 'Weizenmehl', 'Backpulver', 'Rapsöl', 'Salz', 'Wasser'].every((n) => home.includes(n)) && !/Zucker|Backpulver|Rapsöl/.test(need), 'Vielleicht zu Hause: Zucker, Mehl (Küchenbasic), Backpulver, Öl, Salz, Wasser');
  check((await isOn('Eier')) && !(await isOn('Zucker')) && !(await isOn('Weizenmehl')) && !(await isOn('Backpulver')) && !(await isOn('Salz')), 'Reguläre Zutaten vorausgewählt, Küchenbasics nicht');
  check((await id('shop-choice-confirm').innerText()).includes('Einplanen & Einkaufsliste aktualisieren'), 'Ein Button: „Einplanen & Einkaufsliste aktualisieren“');
  await shot('72-himbeerkuchen-auswahl');
  // Backpulver ist leer – diesmal mitkaufen
  await rowOf('Backpulver').click();
  check(/4 Zutaten/.test(await id('shop-choice-count').innerText()), `Zähler: ${await id('shop-choice-count').innerText()}`);
  await id('shop-choice-confirm').click();
  await page.waitForTimeout(400);

  // ── 9. Himbeerkuchen im Wochenplan ──
  let st = await state();
  const e = st.weeks[CUR].accepted.entries.find((x) => x.recipeId === 'r_himb');
  check(!!e && e.day === 6 && e.slot === 'snack' && e.servings === 12 && e.shop.add.includes('backpulver'), 'Eingeplant: Sonntag, Snack, 12 Stücke, mit Einkaufsauswahl');
  await id('tab-woche').click();
  await page.waitForTimeout(300);
  await id('day-6').click();
  await page.waitForTimeout(300);
  check(/Himbeerkuchen/.test(await body()), 'Wochenplan zeigt den Himbeerkuchen am Sonntag');

  // ── 10. Sofort in der Einkaufsliste – Einkaufstag Samstag ──
  await openList();
  let t = await body();
  check(/Himbeer|Beeren/.test(t) && /Magerquark laktosefrei/.test(t) && /Backpulver/.test(t), 'Einkaufsliste: Himbeeren, Quark, Backpulver');
  check(/Für So\. · Himbeerkuchen/.test(t), 'Herkunft: „Für So. · Himbeerkuchen“');
  check(/Für nächsten Mo\. · Frühstücksmuffins/.test(t), 'Rezept der Folgewoche (Mo., vor dem nächsten Einkauf) steht schon auf dieser Liste');
  const eggs = (await itemRow('Eier').innerText()).replace(/\s+/g, ' ');
  check(/6/.test(eggs) && /Himbeerkuchen/.test(eggs) && /Frühstücksmuffins/.test(eggs), `Eier zusammengeführt: 6 Stück für beide Rezepte (${eggs})`);
  await id('sl-hints-toggle').click();
  check(/Zucker/.test(await id('sl-basics').innerText()), 'Zucker nur „vermutlich zu Hause“');
  await id('sl-hints-toggle').click();
  await shot('73-einkaufsliste-himbeerkuchen');
  await id('view-toggle').click();
  await id('view-day').click();
  await page.waitForTimeout(300);
  check((await id('shop-day-5').getAttribute('aria-selected')) === 'true' || (await id('shop-day-5').getAttribute('aria-checked')) === 'true' || /Sa/.test(await id('shop-days').innerText()), 'Meine Einkaufstage: Samstag');
  const sat = (await id('trip-5').innerText()).replace(/\s+/g, ' ');
  check(/Samstag/.test(sat) && /Magerquark/.test(sat) && /Eier/.test(sat), `Einkauf am Samstag enthält Quark und Eier`);
  check((await id('trip-4').count()) === 0, 'Kein Einkauf am Freitag nötig (Einkaufstag Samstag)');
  await shot('74-einkaufstag-samstag');
  // ohne Einkaufstage: sofort (heute) auf der Liste
  await id('shop-day-5').click();
  await page.waitForTimeout(300);
  check((await id('trip-4').count()) === 1 && (await id('trip-5').count()) === 0, 'Ohne Einkaufstag: alles sofort (heute, Fr.) auf der Liste');
  await id('shop-day-5').click();
  await page.waitForTimeout(300);
  await id('view-toggle').click();
  await id('view-aisle').click();

  // ── Einkaufswagen-Icon: direkt zur Einkaufsliste, ohne Wochenplan ──
  await openRecipe('r_dip', 'Kräuterdip');
  await id('recipe-cart').click();
  await id('shop-choice').waitFor();
  await page.waitForTimeout(500);
  check(/Ohne Wochenplan/.test(await id('shop-choice-sub').innerText()) && (await isOn('Frischkäse')) && !(await isOn('Salz')), 'Einkaufswagen: Auswahl ohne Wochenplan, Basics nicht vorausgewählt');
  await id('shop-choice-servings-plus').click().catch(() => undefined);
  await shot('75-einkaufswagen-auswahl');
  await id('shop-choice-confirm').click();
  await page.waitForTimeout(300);
  st = await state();
  check(!Object.values(st.weeks).some((w) => (w.accepted?.entries ?? []).some((x) => x.recipeId === 'r_dip')), 'Nicht im Wochenplan');
  await openList();
  t = await body();
  check(/Frischkäse/.test(t) && /Für Kräuterdip/.test(t) && (await id('sl-recipes').count()) === 1, 'Zutaten direkt auf der Liste („Für Kräuterdip“), Rezept als kleine Zeile');
  // eigener Artikel bleibt bei Planänderungen erhalten
  await id('add-item').click();
  await id('quick-add-input').fill('Küchenrolle');
  await id('quick-add-input').press('Enter');
  await page.waitForTimeout(300);

  // ── Abhaken: Eier eingekauft (auch für die Muffins der Folgewoche) ──
  await page.locator('[data-testid^="check-"]', { has: page.locator('text=""') }).count();
  const eggKey = (await itemRow('Eier').getAttribute('data-testid')).replace(/^shop-/, '');
  await id(`check-${eggKey}`).click();
  await page.waitForTimeout(300);
  st = await state();
  check(Object.keys(st.checked[NEXT] ?? {}).some((k) => k.startsWith('_carried:e_muff:')), 'Eingekauft für die Folgewoche vermerkt');

  // ── Löschen: Himbeerkuchen aus dem Plan ⇒ Liste aktualisiert, eigene Artikel bleiben ──
  await id('tab-woche').click();
  await page.waitForTimeout(300);
  await id('day-6').click();
  await page.waitForTimeout(300);
  await id('more-6-snack').click();
  await id('entry-remove').click();
  await page.waitForTimeout(300);
  await openList();
  t = await body();
  check(!/Himbeerkuchen/.test(t) && !/Magerquark/.test(t), 'Nach dem Löschen: Zutaten des Himbeerkuchens nicht mehr auf der Liste');
  check(/Küchenrolle/.test(t) && /Frischkäse/.test(t), 'Eigene Artikel und direkt hinzugefügte Rezepte bleiben');
  // Direkt hinzugefügtes Rezept bearbeiten und entfernen
  const rid = (await page.locator('[data-testid^="sl-recipe-si"]').first().getAttribute('data-testid')).replace('sl-recipe-', '');
  await id(`sl-recipe-${rid}`).click();
  await id('shop-choice').waitFor();
  check((await isOn('Frischkäse')), 'Einkauf ohne Wochenplan: Auswahl bleibt gespeichert');
  await id('sheet-close').click();
  await page.waitForTimeout(200);
  await id(`sl-recipe-remove-${rid}`).click();
  await page.waitForTimeout(300);
  check(!/Frischkäse/.test(await body()), 'Entfernt: Zutaten verschwinden von der Liste');

  // ── Wochenwechsel: Montag – Eier schon gekauft, Bananen noch nicht ──
  await page.clock.setFixedTime(new Date('2027-01-04T09:00:00'));
  await page.reload();
  await id('today-screen').waitFor();
  await openList();
  t = await body();
  check(/Banane/.test(t) && /Frühstücksmuffins/.test(t), 'Neue Woche: Muffin-Zutaten weiter auf der Liste');
  check(!(await itemRow('Eier').count()) || !/Frühstücksmuffins/.test(await itemRow('Eier').innerText()), 'Bereits eingekaufte Eier stehen nicht erneut auf der Liste');

  // ── iPad + Harbor Blue ──
  await page.clock.setFixedTime(new Date('2027-01-01T10:00:00'));
  await page.reload();
  await id('today-screen').waitFor();
  await page.setViewportSize({ width: 1180, height: 820 });
  await openRecipe('r_himb', 'Himbeer');
  await id('recipe-plan').click();
  await id('plan-recipe').waitFor();
  await id('plan-date-2').click();
  await id('plan-recipe-next').click();
  await id('shop-choice').waitFor();
  await page.waitForTimeout(500);
  check(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'iPad: kein horizontales Scrollen');
  await shot('76-himbeerkuchen-ipad');
  await id('sheet-close').click();
  await page.setViewportSize({ width: 390, height: 844 });
  await id('tab-profil').click();
  await id('row-design').waitFor();
  if (!(await id('design-card').count())) await id('row-design').click();
  await id('design-harbor').click();
  await page.waitForTimeout(300);
  await openRecipe('r_himb', 'Himbeer');
  await id('recipe-plan').click();
  await id('plan-date-2').click();
  await id('plan-recipe-next').click();
  await id('shop-choice').waitFor();
  await page.waitForTimeout(600);
  await shot('77-himbeerkuchen-harbor');

  check(errors.length === 0, `Keine Laufzeitfehler${errors.length ? ': ' + errors.join(' | ') : ''}`);
  await browser.close();
  server.close();
  console.log(failures ? `${failures} Prüfung(en) fehlgeschlagen` : 'Alle Prüfungen bestanden');
  process.exit(failures ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
