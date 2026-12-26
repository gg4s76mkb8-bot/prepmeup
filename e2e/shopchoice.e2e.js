/**
 * End-to-End: intelligente Zutatenauswahl beim Einplanen („Was brauchst du noch?“), Einkaufsliste,
 * nachträgliche Änderung, Portionsänderung, Meine Küchenbasics, Neustart, iPad und Harbor Blue.
 *
 *   npx expo export --platform web && node e2e/shopchoice.e2e.js   # optional: SHOTS=/pfad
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
const FRIK = {
  id: 'r_frik',
  title: 'Frikadellen',
  servings: 4,
  ingredients: [
    ing('i1', 'Hackfleisch (Rind)', 500, 'g', 'rinderhack'),
    ing('i2', 'Ei', 1, 'Stück', 'ei'),
    ing('i3', 'Zwiebel', 1, 'Stück', 'zwiebel'),
    ing('i4', 'Knoblauch', 1, 'Zehe', 'knoblauch'),
    ing('i5', 'Senf', 1, 'EL', 'senf'),
    ing('i6', 'Salz', undefined, 'nach Gefühl', 'gewuerz'),
    ing('i7', 'Pfeffer', undefined, 'nach Gefühl', 'gewuerz'),
    ing('i8', 'Paprika (Gewürz)', undefined, 'nach Gefühl', 'gewuerz'),
    ing('i9', 'Paniermehl', 3, 'EL', 'weizenmehl', { rangeMin: 2 / 3 }),
    ing('i10', 'Olivenöl', 2, 'EL', 'olivenoel'),
  ],
  steps: ['Alles vermengen und Frikadellen formen.', 'Von beiden Seiten anbraten.'],
  category: 'Hauptgericht',
  mealTypes: ['dinner'],
  kinds: ['dinner'],
  tags: [],
  favorite: false,
  createdAt: 1,
  updatedAt: 1,
};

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
  const rowOf = (name) => page.locator('[data-testid^="shop-row-"]', { has: page.locator(`text="${name}"`) }).first();
  const isOn = async (name) => (await rowOf(name).getAttribute('aria-checked')) === 'true';
  const names = async (sec) => (await page.locator(`[data-testid="shop-choice-${sec}"] [data-testid^="shop-row-"]:not([data-testid^="shop-row-note"])`).allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').replace(/^[^\p{L}\d]+/u, '').trim());
  const confirmLabel = async () => ((await id('shop-choice-confirm').innerText()).match(/(\d+ Zutat(?:en)? zur Einkaufsliste|Ohne Einkauf einplanen|Nichts einkaufen)/) ?? [''])[0];
  const state = () => page.evaluate(() => JSON.parse(localStorage.getItem('prepmeup-v1')).state);
  const entryOf = async () => {
    const st = await state();
    for (const w of Object.values(st.weeks)) for (const p of [w.accepted, w.draft]) for (const e of p?.entries ?? []) if (e.recipeId === 'r_frik') return e;
  };
  const listText = async () => {
    await id('tab-einkauf').click();
    await id('sl-tab-list').click();
    await page.waitForTimeout(400);
    return (await page.locator('body').innerText()).replace(/\s+/g, ' ');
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


  await page.evaluate((r) => {
    const raw = JSON.parse(localStorage.getItem('prepmeup-v1'));
    raw.state.recipes[r.id] = r;
    // übernommener, noch leerer Wochenplan (kein automatischer Entwurf)
    const d = new Date();
    const mon = new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));
    const pad = (n) => String(n).padStart(2, '0');
    const w = `${mon.getFullYear()}-${pad(mon.getMonth() + 1)}-${pad(mon.getDate())}`;
    raw.state.weeks = { [w]: { accepted: { weekStart: w, entries: [], batches: [], createdAt: 1, auto: false } } };
    raw.state.profile = { ...raw.state.profile, people: 1 };
    // Vorrat: Zwiebeln reichen, Hackfleisch nur teilweise
    raw.state.pantry = [
      { foodKey: 'zwiebel', name: 'Zwiebel', amount: 2, unit: 'Stück', opened: false },
      { foodKey: 'rinderhack', name: 'Rinderhack', amount: 200, unit: 'g', opened: false },
    ];
    localStorage.setItem('prepmeup-v1', JSON.stringify(raw));
  }, FRIK);
  await page.reload();
  await id('today-screen').waitFor();

  // ── 1. Rezept einplanen ⇒ „Was brauchst du noch?“ ──
  await id('tab-woche').click();
  await page.waitForTimeout(300);
  await id('week-menu').click();
  await id('menu-add-meal').click();
  await id('picker-sheet').waitFor();
  await id('pick-slot-dinner').click();
  for (let i = 0; i < 6; i++) await id('picker-servings-plus').click();
  await id('picker-search').fill('Frikadellen');
  await page.waitForTimeout(200);
  await id('pick-r_frik').click();
  await id('shop-choice').waitFor();
  await page.waitForTimeout(700);
  check((await entryOf()) === undefined, 'Noch nicht eingeplant – erst die Bestätigung plant ein');
  const head = (await id('shop-choice-head').innerText()).replace(/\s+/g, ' ');
  check(/Was brauchst du noch\?/.test(await page.locator('body').innerText()) && /Frikadellen/.test(head) && /4 Portionen/.test(head), `Kopf: „Was brauchst du noch?“, Rezept und Portionen (${head})`);
  const need = await names('need');
  const home = await names('home');
  console.log('  Das brauchst du: ' + need.join(' · '));
  console.log('  Vielleicht zu Hause: ' + home.join(' · '));
  check(need.length === 4 && /300 g Hackfleisch \(Rind\) 200 g im Vorrat/.test(need[0]) && need.some((t) => /^1 Stück Ei$/.test(t)) && need.some((t) => /^1 Zehe Knoblauch$/.test(t)) && need.some((t) => /^2–3 EL Paniermehl$/.test(t)), 'Das brauchst du: Hackfleisch (nur fehlende 300 g), Ei, Knoblauch, 2–3 EL Paniermehl');
  check(['Senf', 'Salz', 'Pfeffer', 'Paprika (Gewürz)', 'Olivenöl'].every((n) => home.some((t) => t.includes(n))) && home.some((t) => /Zwiebel.*im Vorrat/.test(t)), 'Vielleicht zu Hause: Senf, Gewürze, Öl – Zwiebel tatsächlich im Vorrat');
  check((await isOn('Ei')) && (await isOn('Knoblauch')) && !(await isOn('Senf')) && !(await isOn('Salz')) && !(await isOn('Olivenöl')), 'Vorauswahl: reguläre Zutaten an, Küchenbasics aus');
  check((await rowOf('Zwiebel').getAttribute('aria-disabled')) === 'true', 'Vorrätige Zwiebel wird nicht gekauft');
  const countText = async () => (await id('shop-choice-count').innerText()).trim();
  check((await id('shop-choice-confirm').innerText()).includes('Einplanen & Einkaufsliste aktualisieren') && (await countText()) === '4 Zutaten kommen auf die Einkaufsliste', `Button „Einplanen & Einkaufsliste aktualisieren“ mit Zähler (${await countText()})`);
  const fb = await id('shop-choice-confirm').boundingBox();
  check(fb && fb.y + fb.height <= 844 && fb.y > 844 - 160, `Bestätigung bleibt unten sichtbar (${fb && Math.round(fb.y)})`);
  await shot('60-einkaufsauswahl');
  // ganze Zeile antippbar; Zähler aktualisiert sich
  await rowOf('Ei').click();
  await rowOf('Olivenöl').click();
  check(!(await isOn('Ei')) && (await isOn('Olivenöl')) && (await countText()) === '4 Zutaten kommen auf die Einkaufsliste', 'Ei abgewählt, Olivenöl gewählt – Zähler aktuell');
  await rowOf('Senf').click();
  check((await countText()) === '5 Zutaten kommen auf die Einkaufsliste', 'Zähler steigt mit der Auswahl');
  await rowOf('Senf').click();
  // Alle auswählen / Auswahl aufheben je Bereich
  await id('shop-choice-home-all').click();
  check((await isOn('Salz')) && (await isOn('Senf')), '„Alle auswählen“ im Bereich');
  await id('shop-choice-home-all').click();
  check(!(await isOn('Salz')) && !(await isOn('Olivenöl')), '„Auswahl aufheben“ im Bereich');
  await rowOf('Olivenöl').click();
  await shot('61-einkaufsauswahl-geaendert');
  await id('shop-choice-confirm').click();
  await page.waitForTimeout(400);
  const e1 = await entryOf();
  check(!!e1 && e1.servings === 4 && e1.shop.skip.includes('ei') && e1.shop.add.some((k) => /oliven/.test(k)), 'Eingeplant mit gespeicherter Auswahl');

  // ── 2. Einkaufsliste ──
  let t = await listText();
  check(/Rinderhack/.test(t) && /300 g/.test(t) && /Knoblauch/.test(t) && /Olivenöl/.test(t), 'Liste: Rinderhack 300 g (Vorrat abgezogen), Knoblauch, Olivenöl');
  const buyNames = (await page.locator('[data-testid^="sl-item-"], [data-testid^="item-row-"]').allInnerTexts()).join(' | ');
  await id('sl-hints-toggle').click();
  await page.waitForTimeout(200);
  check(/Senf/.test(await id('sl-basics').innerText()) && !/Olivenöl/.test(await id('sl-basics').innerText()), 'Senf & Gewürze nur „vermutlich zu Hause“ – nicht auf der Liste');
  check(/Ei/.test(await id('sl-skipped').innerText()), 'Ei: diesmal zu Hause (abgewählt)');
  await shot('62-einkaufsliste-auswahl');

  // ── 3. Portionen ändern ⇒ Mengen aktualisiert, Abwahl bleibt ──
  await id('tab-woche').click();
  await page.waitForTimeout(300);
  await page.locator('[data-testid^="more-"]').first().click();
  await id('entry-sheet').waitFor();
  for (let i = 0; i < 12 && (await id('entry-servings-value').innerText()).trim() !== '8'; i++) await id('entry-servings-plus').click();
  await id('sheet-close').click();
  await page.waitForTimeout(300);
  t = await listText();
  check(/800 g/.test(t), 'Doppelte Portionen: 800 g Rinderhack (1000 g − 200 g Vorrat)');
  check(/Ei/.test(await (async () => { if (!(await id('sl-skipped').count())) await id('sl-hints-toggle').click(); return id('sl-skipped').innerText(); })()), 'Abgewähltes Ei erscheint nicht ungefragt wieder');

  // ── 4. Nachträglich: Drei-Punkte-Menü → „Einkaufsauswahl bearbeiten“ ──
  await id('tab-woche').click();
  await page.waitForTimeout(300);
  await page.locator('[data-testid^="more-"]').first().click();
  await id('entry-shop').click();
  await id('shop-choice').waitFor();
  check(!(await isOn('Ei')) && (await isOn('Olivenöl')) && !(await isOn('Senf')), 'Auswahl bleibt gespeichert');
  check(/800 g Hackfleisch/.test((await names('need'))[0] ?? ''), `Mengen für 8 Portionen (${(await names('need'))[0]})`);
  await rowOf('Senf').click();
  await id('shop-choice-confirm').click();
  await page.waitForTimeout(300);
  t = await listText();
  check(/Senf/.test(buyNames) === false && /Senf/.test((await page.locator('body').innerText())), 'Senf nachträglich auf die Liste');
  const e2 = await entryOf();
  check(e2.shop.add.includes('senf') && e2.shop.skip.includes('ei'), 'Nachträgliche Änderung gespeichert');

  // ── 5. Meine Küchenbasics ──
  await id('sl-tab-pantry').click();
  await id('kitchen-basics').waitFor();
  check((await id('basic-haferflocken').count()) === 0, 'Rubrik standardmäßig eingeklappt');
  await id('kitchen-basics-toggle').click();
  check((await id('basic-gewuerz').getAttribute('aria-checked')) === 'true' || (await id('basic-gewuerz').getAttribute('aria-selected')) === 'true', 'Voreinstellung: Salz & Gewürze');
  await id('basic-paniermehl').click();
  await id('kitchen-basics-input').fill('Sojasauce');
  await id('kitchen-basics-add').click();
  await page.waitForTimeout(200);
  await shot('63-kuechenbasics');
  let st = await state();
  console.log('  Küchenbasics: ' + JSON.stringify(st.profile.kitchenBasics));
  check(st.profile.kitchenBasics.paniermehl === true && st.profile.kitchenBasics['name:sojasauce'] === true && st.profile.kitchenBasics.tamari === true, 'Küchenbasics im Profil gespeichert (wird mit dem Konto synchronisiert)');
  check(!(st.pantry.some((p) => /paniermehl|soja|salz|senf/i.test(p.foodKey))), 'Kein Vorratsbestand aus Annahmen');
  // bestätigte Auswahl bleibt; künftige Planung berücksichtigt die Küchenbasics
  t = await listText();
  check(/Weizenmehl|Paniermehl/.test(t), 'Bestätigte Auswahl bleibt unverändert (Paniermehl weiter auf der Liste)');
  await id('tab-woche').click();
  await page.waitForTimeout(300);
  await id('week-menu').click();
  await id('menu-add-meal').click();
  await id('picker-sheet').waitFor();
  await id('pick-slot-dinner').click();
  await id('day-0').click().catch(() => undefined);
  await id('picker-search').fill('Frikadellen');
  await page.waitForTimeout(200);
  await id('pick-r_frik').click();
  await id('shop-choice').waitFor();
  check((await names('home')).some((x) => /Paniermehl/.test(x)) && !(await isOn('Paniermehl')), 'Neue Planung: Paniermehl jetzt unter „vielleicht zu Hause“, nicht ausgewählt');
  await id('sheet-close').click();
  await page.waitForTimeout(300);
  check((await state()).weeks && Object.values((await state()).weeks).every((w) => (w.accepted?.entries ?? []).filter((e) => e.recipeId === 'r_frik').length <= 1), 'Schließen ohne Bestätigung plant nicht ein');

  // ── 6. Neustart: alles gespeichert ──
  await page.reload();
  await id('today-screen').waitFor();
  const e3 = await entryOf();
  check(e3.shop.add.includes('senf') && e3.shop.skip.includes('ei') && (await state()).profile.kitchenBasics.paniermehl, 'Nach dem Neustart: Auswahl und Küchenbasics erhalten');

  // ── 7. iPad + Harbor Blue ──
  await page.setViewportSize({ width: 1180, height: 820 });
  await id('tab-woche').click();
  await page.waitForTimeout(300);
  await page.locator('[data-testid^="more-"]').first().click();
  await id('entry-shop').click();
  await id('shop-choice').waitFor();
  await page.waitForTimeout(300);
  check(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'iPad: kein horizontales Scrollen');
  await shot('64-einkaufsauswahl-ipad');
  await id('sheet-close').click();
  await page.setViewportSize({ width: 390, height: 844 });
  await id('tab-profil').click();
  await id('row-design').waitFor();
  if (!(await id('design-card').count())) await id('row-design').click();
  await id('design-harbor').click();
  await page.waitForTimeout(300);
  await id('tab-woche').click();
  await page.waitForTimeout(300);
  await page.locator('[data-testid^="more-"]').first().click();
  await id('entry-shop').click();
  await id('shop-choice').waitFor();
  await page.waitForTimeout(300);
  const bg = await id('shop-choice-confirm').evaluate((e) => getComputedStyle(e).backgroundColor);
  check(!/242, 117, 166/.test(bg), `Harbor Blue: Akzentfarbe des Designs (${bg})`);
  await shot('65-einkaufsauswahl-harbor');

  check(errors.length === 0, `Keine Laufzeitfehler${errors.length ? ': ' + errors.join(' | ') : ''}`);
  await browser.close();
  server.close();
  console.log(failures ? `${failures} Prüfung(en) fehlgeschlagen` : 'Alle Prüfungen bestanden');
  process.exit(failures ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
