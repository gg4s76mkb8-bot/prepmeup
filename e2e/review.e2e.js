/**
 * End-to-End: kompakte Prüfansicht „Entwurf prüfen“ (Bring!-Import, Editor) – Zutaten/Schritte-Erkennung,
 * Verschieben in beide Richtungen, „Rückgängig“, dynamische offene Angaben, „Nach Gefühl“, Rezeptarten, Ernährungs-Chips,
 * eingeklappte Nährwerte, Scrollposition, Speichern (Daten, Notizen), iPad und Harbor Blue.
 *
 *   npx expo export --platform web && node e2e/review.e2e.js   # optional: SHOTS=/pfad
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
  const noHScroll = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
  // Scrollbereich des Blatts (größter scrollTop)
  const sheetScroll = () => page.evaluate(() => Math.max(...[...document.querySelectorAll('[data-testid$="-sheet"] div')].map((d) => d.scrollTop)));
  const rowId = async (t) => (await page.locator('[data-testid^="import-ing-"]', { hasText: t }).first().getAttribute('data-testid')).replace('import-ing-', '');
  const ingNames = () => page.locator('[data-testid^="import-name-"]').allInnerTexts();
  const stepTexts = async () => {
    const out = [];
    for (let i = 0; (await id(`import-step-${i}`).count()) > 0; i++) {
      const el = id(`import-step-${i}`);
      out.push((await el.evaluate((e) => (e.tagName === 'TEXTAREA' || e.tagName === 'INPUT' ? e.value : e.innerText))).trim());
    }
    return out;
  };
  const openCount = async () => {
    const t = (await id('import-check').innerText()).trim();
    if (/Dein Rezept ist bereit/.test(t)) return 0;
    return Number(t.match(/(\d+) Angabe/)?.[1] ?? -1);
  };

  const TEXT = [
    'Frikadellen',
    '4 Portionen',
    '30 Min.',
    'Zutaten',
    '500 g Hackfleisch (Rind)',
    '1Ei',
    '1 Zwiebel, fein gewürfelt',
    '1 EL Senf',
    '100 g Feta laktosefrei',
    'Petersilie',
    'Salz nach Gefühl',
    'Zwiebel würfeln',
    'Alle Zutaten in einer Schüssel miteinander vermengen.',
    'Aus der Masse kleine Frikadellen formen.',
    '2 EL Olivenöl in einer Pfanne erhitzen.',
    'Die Frikadellen von beiden Seiten goldbraun',
    'anbraten.',
    'Tipp: Schmeckt auch kalt.',
  ].join('\n');

  // ── 1. Bring!-Import: Text optimieren ──
  await id('tab-rezepte').click();
  await id('new-recipe').click();
  await id('import-bring-menu').click();
  await id('bring-skip-shots').click();
  await id('import-caption').fill(TEXT);
  await id('import-draft').click();
  await id('import-review').waitFor();
  await page.waitForTimeout(300);
  await shot('50-entwurf-pruefen');

  // Zutaten und Schritte unterschieden
  const names = (await ingNames()).map((n) => n.trim());
  check(names.length === 7, `7 Zutaten erkannt (${names.join(' · ')})`);
  check(!names.some((n) => /erhitzen|vermengen|formen|anbraten/i.test(n)), 'Keine Handlungssätze als Zutat – auch nicht mit Mengenangabe');
  check(names.some((n) => n.startsWith('Zwiebel, fein gewürfelt')), '„1 Zwiebel, fein gewürfelt“ bleibt Zutat');
  let steps = await stepTexts();
  check(steps.includes('2 EL Olivenöl in einer Pfanne erhitzen.'), '„2 EL Olivenöl in einer Pfanne erhitzen.“ als Zubereitungsschritt');
  check(steps.includes('Die Frikadellen von beiden Seiten goldbraun anbraten.'), 'Umbrochener Satz zu einem Schritt zusammengeführt');
  check(steps.length === 4, `4 Schritte erkannt (${steps.length})`);
  check(/7 Zutaten erkannt/.test(await id('import-ingredients-toggle').innerText()) && /4 Schritte erkannt/.test(await id('import-steps-toggle').innerText()), 'Bereiche „7 Zutaten erkannt“ und „4 Schritte erkannt“');
  check((await id('import-unclear-0').innerText()).includes('Zwiebel würfeln'), 'Nicht eindeutige Zeile „Zwiebel würfeln“: „Zuordnung prüfen“');
  // sonstige Rezeptinformationen liegen im aufklappbaren Bereich „Beschreibung & Hinweise“
  check(/1 übernommen/.test(await id('import-info-toggle').innerText()) && (await id('import-note-0').count()) === 0, 'Hinweise eingeklappt („1 übernommen“)');
  await id('import-info-toggle').click();
  check((await id('import-info').innerText()).includes('Tipp: Schmeckt auch kalt.'), 'Sonstige Rezeptinformation erkannt (Tipp)');
  await id('import-info-toggle').click();
  const eiId = await rowId(/1 Stück\s*Ei/);
  check((await id(`import-amount-${eiId}`).innerText()).trim() === '1 Stück', '„1Ei“ ⇒ 1 Stück Ei');
  // kompakt: keine offenen Eingabefelder, keine Nährwerttexte in der Liste
  check((await page.locator('[data-testid^="import-amount-editor-"]').count()) === 0, 'Zutaten kompakt – keine geöffneten Bearbeitungsfelder');
  check(!/Protein\/100|Nährwerte:/.test(await id('import-ingredients').innerText()), 'Keine Nährwerttexte unter den Zutaten');
  check((await id('import-nutrition').count()) === 0 && (await id('import-nutrition-fold-toggle').getAttribute('aria-expanded')) === 'false', '„Nährwerte & Berechnung“ standardmäßig geschlossen');
  check((await id('import-presentation-toggle').getAttribute('aria-expanded')) === 'false', '„Anrichten & Präsentieren“ aufklappbar, geschlossen');
  // Reihenfolge: Status → Titel → Meta → Rezeptart → Ernährung → Zutaten → Zubereitung → Anrichten → Nährwerte
  const ys = [];
  for (const t of ['import-check', 'import-title', 'import-meta', 'import-kinds', 'import-diet', 'import-ingredients', 'import-steps-list', 'import-presentation', 'import-nutrition-fold']) ys.push((await id(t).boundingBox()).y);
  check(ys.every((y, i) => i === 0 || y > ys[i - 1]), 'Reihenfolge wie in der Vorlage');

  // Rezeptarten, Genussmomente, Ernährungskennzeichnung
  const kinds = ['breakfast', 'lunch', 'dinner', 'snack', 'salad', 'cake', 'dip', 'platter', 'dessert', 'pastry', 'drink', 'side', 'finger', 'lunchbox'];
  check((await Promise.all(kinds.map((k) => id(`import-kind-${k}`).count()))).every((n) => n === 1), 'Alle Rezeptarten weiterhin auswählbar');
  check((await id('import-moments-picker').count()) === 0, 'Genussmomente-Unterkategorien nur bei Bedarf');
  await id('import-moments').click();
  check((await Promise.all(['christmas', 'easter', 'girls', 'babyshower', 'birthday'].map((m) => id(`moment-${m}`).count()))).every((n) => n === 1), 'Genussmomente: Weihnachten, Ostern, Mädelsabend, Babyparty, Geburtstag');
  check((await id('moment-add-types').count()) === 1, 'Eigene Rezeptart hinzufügen bleibt möglich');
  await id('moment-birthday').click();
  await id('import-moments').click();
  check((await id('import-moments-picker').count()) === 0, 'Unterkategorien wieder ausgeblendet');
  await id('import-moments').click();
  for (const d of ['glutenFree', 'lactoseFree', 'vegan']) check((await id(`import-diet-${d}`).count()) === 1, `Ernährungskennzeichnung „${d}“ sichtbar`);
  check((await id('import-diet-lactoseFree').getAttribute('aria-checked')) === 'true', '„Feta laktosefrei“ zählt als laktosefrei – Laktosefrei automatisch erkannt');
  check((await id('import-diet-vegan').getAttribute('aria-checked')) === 'false', 'Nicht vegan (Hackfleisch, Ei)');
  const diet = await id('import-diet').boundingBox();
  const chips = await Promise.all(['glutenFree', 'lactoseFree', 'vegan'].map((d) => id(`import-diet-${d}`).boundingBox()));
  check(chips[0].y === chips[1].y, 'Glutenfrei und Laktosefrei kompakt nebeneinander');
  check(chips.every((c) => c.x + c.width <= diet.x + diet.width + 1), 'Kein Überlauf der Kennzeichnungen');

  // ── 2. offene Angaben: kompakt, auffindbar, dynamisch ──
  check((await openCount()) === 2, `„2 Angaben noch zu prüfen“ (Petersilie ohne Menge, Zuordnung) – ${await openCount()}`);
  const pid = await rowId('Petersilie');
  check((await id(`import-amount-${pid}`).innerText()).trim() === 'Menge fehlt' && (await id(`import-ing-${pid}`).innerText()).includes('!'), 'Hinweissymbol direkt in der Zutatenzeile');
  await id('import-check-toggle').click();
  await id(`import-check-item-ing-${pid}`).click();
  await page.waitForTimeout(700);
  check((await id(`import-amount-editor-${pid}`).count()) === 1, 'Offene Angabe antippen ⇒ Bearbeitung der Zutat geöffnet');
  const box = await id(`import-amount-editor-${pid}`).boundingBox();
  check(box.y >= 0 && box.y < page.viewportSize().height, 'Direkt zur Stelle gesprungen');
  await id(`import-amount-totaste-${pid}`).click();
  await page.waitForTimeout(200);
  check((await openCount()) === 1 && (await id(`import-amount-${pid}`).innerText()).trim() === 'Nach Gefühl', '„Nach Gefühl“ ohne Zahl gültig – Anzahl sofort aktualisiert');
  await id('import-unclear-0-step').click();
  await page.waitForTimeout(200);
  steps = await stepTexts();
  check(steps.length === 5 && steps[4] === 'Zwiebel würfeln', 'Zeile als Zubereitungsschritt übernommen (vollständiger Text)');
  check((await openCount()) === 0 && (await id('import-check-ready').innerText()).includes('Dein Rezept ist bereit.'), '„Dein Rezept ist bereit.“');
  await shot('51-rezept-bereit');

  // ── 3. Zutat ⇄ Zubereitung verschieben, Rückgängig ──
  const senf = await rowId('Senf');
  const before = await sheetScroll();
  await id(`import-name-${senf}`).click();
  await page.waitForTimeout(200);
  const opened = await sheetScroll();
  check(Math.abs(opened - before) < 2, `Scrollposition bleibt beim Öffnen erhalten (${before} → ${opened})`);
  check((await page.locator('[data-testid^="import-amount-editor-"]').count()) === 1, 'Immer nur eine Zutat geöffnet');
  await shot('52-zutat-bearbeiten');
  await id(`import-amount-to-steps-${senf}`).click();
  await page.waitForTimeout(200);
  steps = await stepTexts();
  check(!(await ingNames()).some((n) => n.startsWith('Senf')) && steps[steps.length - 1] === '1 EL Senf', 'Zur Zubereitung verschoben: Zeile entfernt, Originaltext als Schritt');
  check((await id('import-undo').innerText()).includes('Zur Zubereitung verschoben'), 'Dezenter Hinweis mit „Rückgängig“ – kein Bestätigungsdialog');
  await id('import-undo-undo').click();
  await page.waitForTimeout(200);
  steps = await stepTexts();
  check((await ingNames()).some((n) => n.startsWith('Senf')) && !steps.includes('1 EL Senf'), 'Rückgängig: Zutat zurück, nichts doppelt');

  // Schritt → Zutat: Menge, Einheit und Name erneut erkannt, zur Bestätigung geöffnet
  const oi = steps.indexOf('2 EL Olivenöl in einer Pfanne erhitzen.');
  await id(`import-step-${oi}`).click();
  await id(`import-steps-sort-to-ing-${oi}`).click();
  await page.waitForTimeout(300);
  const oil = (await page.locator('[data-testid^="import-amount-editor-"]').getAttribute('data-testid')).replace('import-amount-editor-', '');
  check((await id(`import-amount-input-${oil}`).inputValue()) === '2' && (await id(`import-amount-unit-${oil}`).innerText()).includes('EL') && (await id(`import-amount-name-${oil}`).inputValue()).startsWith('Olivenöl'), 'Zu den Zutaten verschoben: 2 · EL · Olivenöl … erkannt und geöffnet');
  check((await stepTexts()).length === 4, 'Schritt aus der Zubereitung entfernt');
  await id(`import-amount-name-${oil}`).fill('Olivenöl');
  await id(`import-amount-save-${oil}`).click();
  await page.waitForTimeout(200);
  check((await id(`import-amount-${oil}`).innerText()).trim() === '2 EL' && (await id(`import-name-${oil}`).innerText()).startsWith('Olivenöl'), 'Zutatenname manuell korrigiert: 2 EL Olivenöl');
  await id('import-nutrition-fold-toggle').click();
  await page.waitForTimeout(200);
  check((await id('import-foods').innerText()).includes('Olivenöl'), 'Nährwertberechnung berücksichtigt die neue Zutat');
  // … und zurück: der ursprüngliche Text bleibt vollständig erhalten
  await id(`import-name-${oil}`).click();
  await id(`import-amount-to-steps-${oil}`).click();
  await page.waitForTimeout(200);
  steps = await stepTexts();
  check(steps[steps.length - 1] === '2 EL Olivenöl in einer Pfanne erhitzen.', 'Zurückverschoben: vollständiger Originaltext');
  check(!(await id('import-foods').innerText()).includes('Olivenöl'), 'Nährwerte aktualisiert – Schritt fließt nicht in die Berechnung ein');
  check((await openCount()) === 0, 'Keine Fehlermeldung zu verschobenen Inhalten');
  await shot('53-naehrwerte-unten');

  // Schritt bearbeiten: Tastatur/Text sichtbar, kein Hochspringen
  await id('import-step-0').click();
  const s0 = await sheetScroll();
  await id('import-step-0').fill('Die Zwiebel fein würfeln und in etwas Öl glasig dünsten. Danach abkühlen lassen.');
  check(Math.abs((await sheetScroll()) - s0) < 40, 'Längeren Schritt bearbeiten: Ansicht springt nicht nach oben');
  await id('import-steps-sort-done-0').click();

  // ── 4. Speichern: Daten, Notizen, „Nach Gefühl“ ──
  check(await noHScroll(), 'Kein horizontales Scrollen');
  await id('import-save').click();
  await id('bring-saved').waitFor();
  await id('recipe-detail').waitFor({ timeout: 5000 });
  const saved = await page.evaluate(() => Object.values(JSON.parse(localStorage.getItem('prepmeup-v1')).state.recipes).find((r) => r.title === 'Frikadellen'));
  const ing = (n) => saved.ingredients.find((i) => i.name.startsWith(n));
  check(saved.ingredients.length === 7 && !saved.ingredients.some((i) => /erhitzen|würfeln$/.test(i.name)), 'Gespeichert: 7 Zutaten, keine Schritte als Lebensmittel');
  check(saved.steps.length === 5 && saved.steps[0].startsWith('Die Zwiebel fein würfeln und in etwas Öl'), 'Gespeichert: 5 Schritte inkl. Bearbeitung');
  check(ing('Petersilie').unit === 'nach Gefühl' && ing('Petersilie').amount === undefined && ing('Salz').unit === 'nach Gefühl', 'Gespeichert: „nach Gefühl“ ohne Zahl');
  check((saved.notes ?? []).includes('Tipp: Schmeckt auch kalt.') && (await id('detail-note-0').innerText()).includes('Tipp'), 'Sonstige Rezeptinformation gespeichert und angezeigt');
  check((saved.moments?.occasions ?? []).includes('birthday') && saved.kinds.length > 0, 'Rezeptart und Genussmoment gespeichert');
  check((await id('label-lactoseFree').count()) === 1, 'Ernährungsbadge „laktosefrei“ im gespeicherten Rezept');

  // ── 5. Bearbeiten: dieselbe kompakte Ansicht ──
  await id('recipe-edit').click();
  await id('ing-label-0').waitFor();
  check((await page.locator('[data-testid^="ing-name-"]').count()) === 0 && (await id('editor-nutrition-toggle').getAttribute('aria-expanded')) === 'false', 'Editor: kompakte Zutaten, Nährwerte eingeklappt');
  check((await id('editor-check').count()) === 0, 'Editor: keine Warnmeldungen bei vollständigem Rezept');
  await id('step-1').click();
  await id('steps-to-ing-1').click();
  await page.waitForTimeout(200);
  check((await page.locator('[data-testid^="ing-edit-"]').count()) === 1 && (await page.locator('[data-testid^="ing-label-"]').count()) === 8, 'Editor: Schritt zu den Zutaten verschoben und geöffnet');
  await id('editor-undo-undo').click();
  await page.waitForTimeout(200);
  check((await page.locator('[data-testid^="ing-label-"]').count()) === 7, 'Editor: Rückgängig');
  // fehlende Menge im Editor ergänzen ⇒ Hinweis verschwindet sofort
  await id('add-ingredient').click();
  await id(`ing-name-7`).fill('Paniermehl');
  await page.waitForTimeout(200);
  check(/1 Angabe noch zu prüfen/.test(await id('editor-check').innerText()) && (await id('ing-row-7').innerText()).trim() === 'Menge fehlt', 'Editor: neue Zutat ohne Menge ⇒ „1 Angabe noch zu prüfen“, „Menge fehlt“ in der Zeile');
  await id('ing-amount-7').fill('30');
  await page.waitForTimeout(200);
  check((await id('editor-check').count()) === 0, 'Editor: Menge ergänzt ⇒ Hinweis verschwindet sofort');
  await id('ing-done-7').click();
  await shot('54-editor-kompakt');
  await id('editor-save').click();
  await id('recipe-detail').waitFor();
  const saved2 = await page.evaluate(() => Object.values(JSON.parse(localStorage.getItem('prepmeup-v1')).state.recipes).find((r) => r.title === 'Frikadellen'));
  check(saved2.ingredients.length === 8 && (saved2.notes ?? []).length === 1 && (saved2.moments?.occasions ?? []).includes('birthday'), 'Bearbeitet: Daten, Notizen und Genussmomente bleiben erhalten');

  // ── 6. Manuell erstellen: gleiche Bausteine ──
  await id('back').click();
  await id('new-recipe').click();
  await id('add-own').click();
  await id('editor-sheet').waitFor();
  const nc = await id('editor-check').count() ? await id('editor-check').innerText() : '(kein Status)';
  check(/Angaben? noch zu prüfen/.test(nc) && (await id('editor-diet').count()) === 1 && (await id('editor-kinds').count()) === 1, `Manuelle Erstellung: Status, Rezeptarten, Ernährungs-Chips (${nc.replace(/\s+/g, ' ')})`);
  await id('sheet-close').click();
  await page.waitForTimeout(300);

  // ── 7. iPad + Harbor Blue ──
  await id('tab-profil').click();
  await id('row-design').waitFor();
  if (!(await id('design-card').count())) await id('row-design').click();
  await id('design-harbor').click();
  await page.waitForTimeout(300);
  await page.setViewportSize({ width: 1180, height: 820 });
  await id('tab-rezepte').click();
  await id('new-recipe').click();
  await id('import-bring-menu').click();
  await id('bring-skip-shots').click();
  await id('import-caption').fill(TEXT);
  await id('import-draft').click();
  await id('import-review').waitFor();
  await page.waitForTimeout(300);
  check(await noHScroll(), 'iPad: kein horizontales Scrollen');
  const kb = await id('import-kind-breakfast').evaluate((e) => getComputedStyle(e).backgroundColor);
  await id('import-kind-breakfast').click();
  const ka = await id('import-kind-breakfast').evaluate((e) => getComputedStyle(e).backgroundColor);
  check(ka !== kb, `Harbor Blue: Auswahl in der Akzentfarbe (${ka})`);
  await shot('55-entwurf-ipad-harbor');

  check(errors.length === 0, `Keine Laufzeitfehler${errors.length ? ': ' + errors.join(' | ') : ''}`);
  console.log(failures ? `${failures} Prüfung(en) fehlgeschlagen` : 'Alle Prüfungen bestanden');
  await browser.close();
  server.close();
  process.exit(failures ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
