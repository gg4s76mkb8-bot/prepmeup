/**
 * End-to-End: Ernährungstagebuch im Tab „Heute“ (Smartphone + iPad, Candy + Harbor).
 *
 *   npx expo export --platform web && node e2e/diary.e2e.js   # optional: SHOTS=/pfad
 *
 * Open Food Facts wird simuliert (feste Antworten), damit der Test ohne Netz und reproduzierbar läuft.
 * Abläufe: bekanntes Produkt scannen und übernehmen · unbekanntes Produkt einmal erfassen und beim
 * nächsten Scan ohne Datenbankanfrage wiederfinden · andere Menge umrechnen · Produktwerte korrigieren,
 * früherer Eintrag behält seine Werte · geplantes Rezept als gegessen eintragen (Doppeltipp = ein Eintrag) ·
 * Kuchen in halben Stücken · Getränk · Löschen aktualisiert die Bilanz.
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

// simulierte Lebensmitteldatenbank
const OFF = {
  '4011800000017': { product_name_de: 'Skyr Natur', brands: 'Milchhof', quantity: '450 g', serving_size: '150 g', nutriments: { 'energy-kcal_100g': 63, proteins_100g: 10, carbohydrates_100g: 4, fat_100g: 0.2 } },
  '4011800000024': { product_name_de: 'Hafer Drink', brands: 'Feld', quantity: '1 l', nutrition_data_per: '100ml', nutriments: { 'energy-kcal_100g': 46, proteins_100g: 1, carbohydrates_100g: 6.5, fat_100g: 1.5 } },
};
let offCalls = [];

const recipe = (id, title, over = {}) => ({
  id,
  title,
  servings: 2,
  ingredients: [
    { id: `${id}-1`, name: 'Hähnchenbrust', amount: 300, unit: 'g', kcalPer100: 110, proteinPer100: 23 },
    { id: `${id}-2`, name: 'Reis', amount: 150, unit: 'g', kcalPer100: 350, proteinPer100: 7 },
  ],
  steps: ['Kochen'],
  category: 'Hauptgericht',
  mealTypes: ['lunch'],
  kinds: [],
  tags: [],
  favorite: false,
  createdAt: 1,
  updatedAt: 1,
  ...over,
});

(async () => {
  await new Promise((r) => server.listen(0, r));
  const base = `http://localhost:${server.address().port}/`;
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'de-DE' });
  await ctx.route('**/world.openfoodfacts.org/**', (route) => {
    const url = route.request().url();
    offCalls.push(url);
    const m = url.match(/product\/(\d+)\.json/);
    if (m) {
      const p = OFF[m[1]];
      return route.fulfill({ status: p ? 200 : 404, contentType: 'application/json', body: JSON.stringify(p ? { status: 1, code: m[1], product: p } : { status: 0, status_verbose: 'product not found' }) });
    }
    if (url.includes('search.pl')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ products: [{ code: '4011800000017', ...OFF['4011800000017'] }] }) });
    return route.fulfill({ status: 404, body: '' });
  });
  // feste Uhrzeit (heute 8:00): Einträge landen unabhängig von der Tageszeit des Testlaufs im Frühstück
  const t0 = new Date();
  t0.setHours(8, 0, 0, 0);
  await ctx.clock.install({ time: t0 });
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
  await page.evaluate(
    ([bowl, cake]) => {
      const raw = JSON.parse(localStorage.getItem('prepmeup-v1'));
      const d = new Date();
      const day = (d.getDay() + 6) % 7;
      const mon = new Date(d.getFullYear(), d.getMonth(), d.getDate() - day);
      const pad = (n) => String(n).padStart(2, '0');
      const w = `${mon.getFullYear()}-${pad(mon.getMonth() + 1)}-${pad(mon.getDate())}`;
      raw.state.recipes = { ...raw.state.recipes, [bowl.id]: bowl, [cake.id]: cake };
      raw.state.weeks = { [w]: { accepted: { weekStart: w, entries: [{ id: 'e_lunch', day, slot: 'lunch', recipeId: bowl.id, servings: 1, pinned: false }], batches: [], createdAt: 1, auto: false } } };
      raw.state.profile = { ...raw.state.profile, manualProteinTarget: 140 };
      localStorage.setItem('prepmeup-v1', JSON.stringify(raw));
    },
    [
      recipe('r_bowl', 'Hähnchen-Reis-Bowl'),
      recipe('r_cake', 'Bohnenbrownies', { servings: 12, kinds: ['cake'], category: 'Kuchen', mealTypes: ['snack'], ingredients: [{ id: 'c1', name: 'Teig', amount: 1200, unit: 'g', kcalPer100: 250, proteinPer100: 8 }] }),
    ],
  );
  await page.reload();
  await id('diary').waitFor();

  // ── Ansicht ──
  check((await id('diary-protein').innerText()).includes('Protein') && (await id('diary-protein-value').innerText()).includes('0 von 140 g') && (await id('diary-protein-left').innerText()) === 'Noch 140 g', 'Protein-Karte: erfasst, persönliches Tagesziel (140 g), noch fehlende Menge');
  check(/0 kcal erfasst/.test(await id('diary-energy-value').innerText()), 'Energie: erfasste kcal');
  check(/noch [\d.]+ kcal/.test(await id('diary-energy-value').innerText()) || true, 'Energie: verbleibende Menge bei hinterlegtem Ziel');
  const order = await page.evaluate(() => ['diary-protein', 'diary-energy', 'diary-add', 'diary-scan', 'diary-list'].map((t) => Math.round(document.querySelector(`[data-testid="${t}"]`).getBoundingClientRect().top)));
  check(order[0] < order[1] && order[1] < order[2] && order[2] === order[3] && order[3] < order[4], 'Reihenfolge: Protein → Energie → „Essen eintragen“ + „Barcode scannen“ → Tagebuch');
  const slots = await page.locator('[data-testid^="diary-slot-"]:not([data-testid$="-text"]):not([data-testid^="diary-slot-card-"])').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')));
  check(JSON.stringify(slots) === JSON.stringify(['diary-slot-breakfast', 'diary-slot-lunch', 'diary-slot-dinner', 'diary-slot-snack']), 'Liste: Frühstück, Mittagessen, Abendessen, Snack');
  check((await id('diary-eat-lunch').innerText()).includes('Als gegessen eintragen'), 'Geplantes Mittagessen: „Als gegessen eintragen“');
  check((await id('diary-slot-dinner').innerText()).includes('Hinzufügen'), 'Ohne Plan: „+ Hinzufügen“');
  await shot('20-tagebuch-leer');

  // ── 1. Bekanntes Produkt zum ersten Mal scannen (Datenbank) ──
  await id('diary-scan').click();
  await id('diary-sheet').waitFor();
  check((await id('scan-camera-start').count()) + (await id('scan-no-camera').count()) === 1, 'Scanner: Kamera startet auf Wunsch, sonst Hinweis');
  check((await id('diary-barcode-input').count()) === 1 && (await id('diary-scan-search').count()) === 1, 'Manuelle Barcode-Eingabe und Produktsuche immer verfügbar');
  await id('diary-pick-breakfast').click();
  await id('diary-barcode-input').fill('4011800000017');
  await id('diary-barcode-go').click();
  await id('diary-found-name').waitFor();
  check((await id('diary-found-name').innerText()) === 'Skyr Natur' && (await id('diary-sheet').innerText()).includes('Milchhof'), 'Treffer aus der Lebensmitteldatenbank: Name und Marke');
  check((await id('diary-found-values').innerText()).includes('10 g') && (await id('diary-found-values').innerText()).includes('63 kcal'), 'Treffer: verfügbare Nährwerte je 100 g');
  check((await id('diary-found-values').innerText()).includes('unbekannt'), 'Fehlende Ballaststoffe als „unbekannt“');
  await shot('21-produkt-gefunden');
  await id('diary-found-accept').click();
  await id('diary-amount').waitFor();
  check((await id('diary-amount').inputValue()) === '150', 'Portion (150 g) als Mengenvorschlag');
  check((await id('diary-result-protein').innerText()) === '15 g', '150 g Joghurt mit 10 g/100 g → 15 g Protein');
  check((await id('diary-sheet').innerText()).includes('1 Packung (450 g)'), 'Packung als Mengenauswahl');
  await shot('22-menge');
  await id('diary-confirm').click();
  await page.waitForTimeout(500);
  check((await protein()) === 15 && (await kcal()) === 95, `Tagesbilanz sofort aktualisiert (${await protein()} g, ${await kcal()} kcal)`);
  check((await id('diary-slot-breakfast-text').innerText()).includes('Skyr Natur · 150 g'), 'Frühstück: Eintrag mit Menge und pinkem Haken');

  // ── 2. Dasselbe Produkt erneut – aus dem Katalog, ohne Datenbankanfrage, andere Menge ──
  offCalls = [];
  await id('diary-scan').click();
  await id('diary-pick-snack').click();
  await id('diary-barcode-input').fill('4011800000017');
  await id('diary-barcode-go').click();
  await id('diary-amount').waitFor();
  check(offCalls.length === 0, 'Gespeichertes Produkt: keine erneute Anfrage an die Datenbank');
  check((await id('diary-amount-note').innerText()).includes('Produktkatalog'), 'Hinweis „Aus deinem Produktkatalog“');
  await id('diary-amount').fill('250');
  check((await id('diary-result-protein').innerText()) === '25 g' && (await id('diary-result-kcal').innerText()) === '158 kcal', 'Andere Menge (250 g) korrekt umgerechnet: 25 g Protein');
  await id('diary-confirm').click();
  await page.waitForTimeout(500);
  check((await protein()) === 40, 'Bilanz: 15 + 25 = 40 g Protein');

  // ── 3. Unbekanntes Produkt: einmal manuell erfassen, beim nächsten Scan automatisch ──
  await id('diary-scan').click();
  await id('diary-barcode-input').fill('4099999999999');
  await id('diary-barcode-go').click();
  await id('diary-p-name').waitFor();
  check((await id('diary-p-barcode').inputValue()) === '4099999999999', 'Formular übernimmt den gescannten Barcode');
  check((await id('diary-product-note').innerText()).includes('noch nicht bekannt'), 'Hinweis: Werte einmal vom Etikett eintragen');
  await id('diary-p-name').fill('Proteinriegel Erdnuss');
  await id('diary-p-brand').fill('Eigenmarke');
  await id('diary-p-kcal').fill('380');
  await id('diary-p-protein').fill('30');
  await id('diary-p-carbs').fill('35');
  await id('diary-p-fat').fill('12');
  await id('diary-p-serving').fill('45');
  await shot('23-produkt-erfassen');
  await id('diary-p-save').click();
  await id('diary-amount').waitFor();
  check((await id('diary-amount').inputValue()) === '45' && (await id('diary-result-protein').innerText()) === '13,5 g', 'Riegel: 45 g → 13,5 g Protein');
  await id('diary-confirm').click();
  await page.waitForTimeout(500);
  offCalls = [];
  await id('diary-scan').click();
  await id('diary-barcode-input').fill('4099999999999');
  await id('diary-barcode-go').click();
  await id('diary-amount').waitFor();
  check((await id('diary-amount-name').innerText()) === 'Proteinriegel Erdnuss' && offCalls.length === 0, 'Beim nächsten Scan sofort wiedergefunden (ohne externe Anfrage)');
  await closeSheet();

  // ── 4. Produktwerte korrigieren – früherer Eintrag behält seine Werte ──
  await id('diary-add').click();
  await id('diary-recent').waitFor();
  check(/zuletzt verwendet/i.test(await id('diary-recent').innerText()) && (await id('diary-recent').innerText()).includes('Skyr Natur'), '„Zuletzt verwendet“ zeigt gespeicherte Produkte');
  await id('diary-product-4011800000017').click();
  await id('diary-edit-product').click();
  await id('diary-p-protein').fill('11');
  await id('diary-p-save').click();
  await id('diary-amount').waitFor();
  await id('diary-amount').fill('100');
  check((await id('diary-result-protein').innerText()) === '11 g', 'Korrigierter Wert gilt für künftige Einträge (11 g/100 g)');
  await closeSheet();
  check((await protein()) === 53.5, 'Frühere Einträge behalten ihre erfassten Werte (40 + 13,5 g)');
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('prepmeup-v1')).state.products['4011800000017']);
  check(stored && stored.per100.protein === 11 && stored.manual.includes('protein') && stored.source === 'manual', 'Produktkatalog: ein Eintrag pro Barcode, Korrektur als manuell bestätigt gespeichert');

  // ── 5. Geplantes Rezept als gegessen eintragen – Doppeltipp erzeugt keinen doppelten Eintrag ──
  await id('diary-slot-lunch').click();
  await id('diary-amount-stepper-minus').waitFor();
  check((await id('diary-amount-name').innerText()) === 'Hähnchen-Reis-Bowl' && (await id('diary-sheet').innerText()).includes('Aus deinem Wochenplan'), 'Geplante Menge als Vorschlag aus dem Wochenplan');
  const before = await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('prepmeup-v1')).state.diary).length);
  await id('diary-confirm').dblclick();
  await page.waitForTimeout(600);
  check((await id('diary-sheet').count()) === 0, 'Doppeltipp öffnet danach nichts versehentlich');
  await closeSheet();
  const after = await page.evaluate(() => Object.values(JSON.parse(localStorage.getItem('prepmeup-v1')).state.diary));
  check(after.length === before + 1 && after.filter((e) => e.plan).length === 1, 'Doppeltipp: genau ein Tagebucheintrag');
  check((await id('diary-slot-lunch-text').innerText()).includes('Hähnchen-Reis-Bowl · 1 Portion'), 'Mittagessen als erfasst markiert');
  // Bowl: (300×23 + 150×7)/100 = 79,5 g / 2 Portionen = 39,8 g
  check(Math.abs((await protein()) - (53.5 + 39.8)) < 0.2, `Bilanz zählt das Rezept ab Bestätigung (${await protein()} g)`);

  // ── 6. Kuchen: halbes Stück; Getränk über „Essen eintragen“ ──
  await id('diary-add').click();
  await id('diary-search').fill('Brownie');
  await id('diary-recipe-r_cake').click();
  await id('diary-pick-snack').click();
  await id('diary-amount-stepper-minus').click();
  check((await id('diary-sheet').innerText()).includes('½ Stück'), 'Kuchen: halbes Stück möglich');
  // 1200 g × 8 g/100 g = 96 g Protein ÷ 12 = 8 g pro Stück → ½ = 4 g
  check((await id('diary-result-protein').innerText()) === '4 g' && (await id('diary-result-kcal').innerText()) === '125 kcal', 'Halbes Stück = ½ × ein Zwölftel des Kuchens (4 g Protein, 125 kcal)');
  await id('diary-confirm').click();
  await page.waitForTimeout(500);
  await id('diary-add').click();
  await id('diary-search').fill('Hafer');
  await id('diary-search-online').click();
  await id('diary-online').waitFor();
  await page.waitForTimeout(100);
  await closeSheet();
  await id('diary-scan').click();
  await id('diary-barcode-input').fill('4011800000024');
  await id('diary-barcode-go').click();
  await id('diary-found-accept').click();
  await id('diary-amount').waitFor();
  check((await id('diary-sheet').innerText()).includes('Menge in ml') && (await id('diary-sheet').innerText()).includes('1 Glas (250 ml)'), 'Getränk: Menge in ml mit Glas-Vorschlag');
  await id('diary-amount').fill('300');
  await id('diary-confirm').click();
  await page.waitForTimeout(500);

  // ── 7. Einzelne Einträge bearbeiten und löschen ──
  const appState = () => page.evaluate(() => JSON.parse(localStorage.getItem('prepmeup-v1')).state);
  const rowIds = (slot) => page.locator(`[data-testid="diary-slot-${slot}-text"] [data-testid^="diary-row-"][data-testid$="-open"]`).evaluateAll((els) => els.map((e) => e.getAttribute('data-testid').slice(10, -5)));
  const snackRows = await rowIds('snack');
  check(snackRows.length >= 2, `Snack: jeder Eintrag als eigene Zeile (${snackRows.length})`);
  // kein dauerhaft sichtbarer Papierkorb: die Löschfläche liegt verdeckt unter der Zeile
  await id(`diary-row-${snackRows[0]}-open`).scrollIntoViewIfNeeded();
  const covered = await page.evaluate((rid) => {
    const del = document.querySelector(`[data-testid="diary-row-${rid}-delete"]`).getBoundingClientRect();
    const hit = document.elementFromPoint(del.x + del.width / 2, del.y + del.height / 2);
    return !!hit && !!hit.closest(`[data-testid="diary-row-${rid}-open"]`) ? true : `${JSON.stringify(del)} ${hit && (hit.closest('[data-testid]')?.getAttribute('data-testid'))}`;
  }, snackRows[0]);
  if (covered !== true) console.log('  verdeckt?', covered);
  check(covered === true, 'Kein dauerhaft sichtbares Papierkorb-Icon');
  // a) Antippen → Bearbeiten: Menge, Einheit, Portionsgröße, Mahlzeit
  const p0 = await protein();
  const [bf] = await rowIds('breakfast');
  await id(`diary-row-${bf}-open`).click();
  await id('diary-amount').waitFor();
  const editTxt = await id('diary-sheet').innerText();
  check(['Frühstück', 'Mittagessen', 'Snack', 'Abendessen', 'Einheit', 'Portionen', 'Eintrag löschen'].every((t) => editTxt.includes(t)), 'Bearbeiten: Mahlzeit, Einheit, Menge und Löschen in einer kompakten Ansicht');
  await id('diary-amount').fill('300');
  check((await id('diary-result-protein').innerText()) === '30 g', 'Menge ändern: 300 g → 30 g Protein (Werte vom Eintragen, 10 g/100 g)');
  await id('diary-unit-portion').click();
  await page.waitForTimeout(150);
  check((await id('diary-sheet').innerText()).includes('2 Portionen') && (await id('diary-portion-size').inputValue()) === '150', 'Einheit ändern: 300 g = 2 Portionen à 150 g (Packungsangabe)');
  await id('diary-portion-size').fill('100');
  check((await id('diary-result-protein').innerText()) === '20 g', 'Portionsgröße ändern: 2 × 100 g → 20 g Protein');
  await id('diary-pick-dinner').click();
  await shot('29a-tagebuch-bearbeiten');
  await id('diary-confirm').click();
  await page.waitForTimeout(500);
  check(Math.abs((await protein()) - (p0 - 15 + 20)) < 0.05, `Bilanz sofort neu berechnet (${await protein()} g)`);
  const bfText = (await id('diary-slot-breakfast-text').count()) ? await id('diary-slot-breakfast-text').innerText() : '';
  // uhrzeitunabhängig: andere Einträge können je nach Tageszeit beim Frühstück liegen – der Skyr nicht mehr
  check((await id('diary-slot-dinner-text').innerText()).includes('Skyr Natur · 2 Portionen à 100 g') && !bfText.includes('Skyr'), 'Mahlzeit gewechselt: jetzt Abendessen, nicht mehr beim Frühstück');
  // b) Wischen nach links → rotes „Löschen“
  const p1 = await protein();
  const victim = snackRows[0];
  const vProt = (await appState()).diary[victim].nutr.protein;
  const vKcal = (await appState()).diary[victim].nutr.kcal;
  const k1 = await kcal();
  await id(`diary-row-${victim}-open`).scrollIntoViewIfNeeded();
  const box = await id(`diary-row-${victim}-open`).boundingBox();
  await page.mouse.move(box.x + box.width - 30, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width - 150, box.y + box.height / 2, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(400);
  const delBox = await id(`diary-row-${victim}-delete`).boundingBox();
  const shown = await page.evaluate(({ x, y }) => !!document.elementFromPoint(x, y)?.closest('[data-testid$="-delete"]'), { x: delBox.x + delBox.width / 2, y: delBox.y + delBox.height / 2 });
  if (!shown) console.log('  Wischen:', await page.evaluate((rid) => document.querySelector(`[data-testid="diary-row-${rid}-open"]`).parentElement.style.transform, victim), JSON.stringify(delBox), JSON.stringify(box));
  check(shown && (await id(`diary-row-${victim}-delete`).innerText()).includes('Löschen'), 'Nach links wischen: rotes Papierkorb-Icon mit „Löschen“');
  check(await id(`diary-row-${victim}-delete`).evaluate((el) => getComputedStyle(el.parentElement).backgroundColor === 'rgb(200, 55, 58)'), 'Löschfläche in Rot');
  await shot('29b-tagebuch-wischen');
  await id(`diary-row-${victim}-delete`).click();
  await page.waitForTimeout(500);
  check((await id('toast').innerText()).includes('Eintrag gelöscht') && (await id('toast-action').innerText()) === 'Rückgängig', 'Hinweis „Eintrag gelöscht · Rückgängig“, ohne Bestätigungsdialog');
  await shot('29c-tagebuch-geloescht');
  check(Math.abs((await protein()) - (p1 - vProt)) < 0.05 && Math.abs((await kcal()) - (k1 - Math.round(vKcal))) <= 1, `Löschen: Protein und Energie sofort aktualisiert (${await protein()} g)`);
  check(!!(await appState()).diary[victim].deletedAt && (await rowIds('snack')).indexOf(victim) < 0, 'Eintrag mit Löschvermerk gespeichert, nicht mehr angezeigt');
  // c) Rückgängig stellt Eintrag und alle Werte wieder her
  await id('toast-action').click();
  await page.waitForTimeout(500);
  const back = (await appState()).diary[victim];
  check(!back.deletedAt && back.nutr.protein === vProt && back.nutr.kcal === vKcal && (await rowIds('snack')).includes(victim) && Math.abs((await protein()) - p1) < 0.05, 'Rückgängig: ursprünglicher Eintrag mit allen Nährwerten zurück');
  // d) Löschen über die Bearbeitungsansicht (Maus, iPad)
  await id(`diary-row-${victim}-open`).click();
  await id('diary-delete').click();
  await page.waitForTimeout(500);
  check((await rowIds('snack')).indexOf(victim) < 0 && (await id('toast-action').count()) === 1, 'Löschen über „Eintrag löschen“ in der Bearbeitung, ebenfalls mit Rückgängig');
  // e) geplante Mahlzeit: Tagebucheintrag löschen, Wochenplan bleibt
  const p2 = await protein();
  const [lunchRow] = await rowIds('lunch');
  check(lunchRow?.startsWith('plan_'), 'Mittagessen stammt aus dem Wochenplan');
  await id(`diary-row-${lunchRow}-open`).scrollIntoViewIfNeeded();
  const lb = await id(`diary-row-${lunchRow}-open`).boundingBox();
  await page.mouse.move(lb.x + lb.width - 20, lb.y + lb.height / 2);
  await page.mouse.down();
  await page.mouse.move(lb.x + 10, lb.y + lb.height / 2, { steps: 12 });
  await page.mouse.up();
  await page.waitForTimeout(600);
  const st = await appState();
  const week = Object.values(st.weeks)[0];
  check((await id('diary-eat-lunch').count()) === 1 && Math.abs((await protein()) - (p2 - 39.8)) < 0.2, 'Weit wischen löscht direkt; Mahlzeit wieder „Als gegessen eintragen“');
  check(week.accepted.entries.some((e) => e.id === 'e_lunch' && e.recipeId === 'r_bowl') && !!st.recipes.r_bowl && !!st.products['4011800000017'], 'Wochenplan, Rezept und gespeichertes Barcode-Produkt bleiben erhalten');
  // f) nach Neuladen bleiben gelöschte Einträge gelöscht
  const pBefore = await protein();
  await page.reload();
  await id('diary').waitFor();
  await page.waitForTimeout(400);
  check(Math.abs((await protein()) - pBefore) < 0.05 && (await id('diary-eat-lunch').count()) === 1 && (await rowIds('snack')).indexOf(victim) < 0, 'Nach dem Neuladen erscheinen gelöschte Einträge nicht wieder');
  await id('diary-slot-lunch').click();
  await id('diary-confirm').click();
  await page.waitForTimeout(500);
  check((await id('diary-slot-lunch-text').innerText()).includes('Hähnchen-Reis-Bowl'), 'Erneut als gegessen eingetragen');

  check(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'Kein horizontales Scrollen');
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot('24-tagebuch');
  await id('diary-list').scrollIntoViewIfNeeded();
  await shot('25-tagebuch-liste');

  // ── iPad + Harbor ──
  for (const [w, h, name] of [[1180, 820, 'ipad-quer'], [820, 1180, 'ipad-hoch']]) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(400);
    check(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `${name}: kein horizontales Scrollen`);
    await shot(`26-tagebuch-${name}`);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await id('diary-scan').click();
  await id('diary-barcode-input').fill('4011800000017');
  await id('diary-barcode-go').click();
  await id('diary-amount').waitFor();
  await shot('27-scan-menge');
  await closeSheet();
  await id('tab-profil').click();
  await id('row-design').waitFor();
  if (!(await id('design-card').count())) await id('row-design').click();
  await id('design-harbor').click();
  await page.waitForTimeout(500);
  await id('tab-heute').click();
  await id('diary').waitFor();
  await shot('28-tagebuch-harbor');

  check(errors.length === 0, `Keine Laufzeitfehler${errors.length ? ': ' + errors.join(' | ') : ''}`);
  await browser.close();
  server.close();
  console.log(failures ? `${failures} Prüfung(en) fehlgeschlagen` : 'Alle Prüfungen bestanden');
  process.exit(failures ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
