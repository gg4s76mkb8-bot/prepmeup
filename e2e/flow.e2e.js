/**
 * End-to-End-Durchlauf der Web-Version von Prepmeup (gleiche Codebasis wie iOS/Android).
 *
 *   npx expo export --platform web
 *   node e2e/flow.e2e.js            # optional: SHOTS=/pfad für Screenshots
 *
 * Benötigt Playwright mit Chromium.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const DIST = path.join(__dirname, '..', 'dist');
const SHOTS = process.env.SHOTS || path.join(__dirname, 'screenshots');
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
const num = (s) => Number(String(s).match(/(\d+(?:,\d+)?)/)[1].replace(',', '.'));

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

  await page.goto(base);
  await id('week-label').waitFor();

  // Einrichtung: Proteinziel
  await id('profile-weight').fill('60');
  check((await id('protein-calc').innerText()).includes('60 kg × 0,8 g/kg = 48 g'), 'Proteinziel nach DGE berechnet (60 kg × 0,8 = 48 g)');
  await id('onboarding-done').click();
  await id('draft-banner').waitFor();
  await shot('01-woche-phone');

  // 7 Tage × 4 Mahlzeiten
  let all = true;
  for (let d = 0; d < 7; d++) {
    await id(`day-${d}`).click();
    const n = await page.locator(`[data-testid^="meal-${d}-"]`).count();
    if (n !== 4) all = false;
  }
  check(all, 'Wochenvorschlag enthält an allen 7 Tagen 4 Mahlzeiten');

  // Tauschen aktualisiert Proteinbilanz sofort
  await id('day-0').click();
  const meter = async () => num(await id('meter-protein').getAttribute('aria-label'));
  const p0 = await meter();
  await id('more-0-snack').click();
  await id('entry-swap').click();
  await id('picker-search').fill('Hüttenkäse');
  const pickCottage = id('pick-seed_cottage');
  const snackTitle = await id('meal-0-snack').locator('[data-testid="meal-title"]').innerText();
  if (snackTitle.startsWith('Hüttenkäse')) {
    await id('picker-search').fill('Apfel');
    await id('pick-seed_apfelnuss').click();
  } else await pickCottage.click();
  await page.waitForTimeout(300);
  const p1 = await meter();
  check(p1 !== p0, `Protein aktualisiert sich beim Tauschen (${p0} g → ${p1} g)`);

  // Portion ändern
  await id('servings-0-dinner-plus').click();
  await page.waitForTimeout(200);
  const p2 = await meter();
  check(p2 > p1, `Portionsänderung erhöht die Bilanz (${p1} g → ${p2} g)`);

  // Fixieren + neu vorschlagen
  const dinnerTitle = await id('meal-0-dinner').locator('[data-testid="meal-title"]').innerText();
  await id('pin-0-dinner').click();
  await id('propose-week').first().click();
  await page.waitForTimeout(400);
  const dinnerAfter = await id('meal-0-dinner').locator('[data-testid="meal-title"]').innerText();
  check(dinnerAfter === dinnerTitle, `Fixierte Mahlzeit bleibt nach „Woche neu vorschlagen“ erhalten (${dinnerTitle})`);
  let total = 0;
  for (let d = 0; d < 7; d++) {
    await id(`day-${d}`).click();
    total += await page.locator(`[data-testid^="meal-${d}-"]`).count();
  }
  check(total === 28, `Neuer Vorschlag wieder vollständig (${total} Mahlzeiten)`);
  await id('day-0').click();

  // Instagram-Import
  await id('action-import').click();
  await id('import-link').fill('https://www.instagram.com/reel/C9xYz_12AB/?igsh=abc123');
  check((await id('import-link-status').innerText()) === 'Instagram-Link erkannt', 'Instagram-Link erkannt');
  await id('import-caption').fill(
    'High Protein Pancakes 🥞\nFür 2 Portionen, fertig in 15 Minuten.\n\nZutaten:\n- 100g Haferflocken\n- 250 g Magerquark\n- 2 Eier\n- Beeren nach Belieben\n\nZubereitung:\n1. Alles im Mixer pürieren.\n2. Kleine Pancakes ausbacken.\n\n#mealprep',
  );
  await shot('02-import');
  await id('import-draft').click();
  await id('editor-sheet').waitFor();
  check((await id('editor-title').inputValue()) === 'High Protein Pancakes', 'Titel aus Caption übernommen');
  check((await id('ing-amount-3').inputValue()) === '', 'Fehlende Menge („nach Belieben“) bleibt leer und wird markiert');
  await shot('03-entwurf');
  await id('ing-name-3').fill('Beeren');
  await id('ing-amount-3').fill('150');
  await page.locator('[aria-label="Einheit Stück ändern"]').last().click();
  await page.locator('[data-testid="editor-sheet"] >> text="g"').first().click();
  await id('editor-meal-breakfast').click();
  await id('editor-tag-Proteinreich').click();
  await id('editor-save').click();
  await id('toast').waitFor();
  check((await id('toast').innerText()) === 'Rezept angelegt', 'Rezept gespeichert');

  // Rezept prüfen + teilen
  await id('tab-rezepte').click();
  await id('recipe-search').fill('Pancakes');
  await page.locator('[data-testid^="recipe-r_"]').first().click();
  await id('recipe-detail').waitFor();
  const perServing = num(await id('protein-per-serving').innerText());
  check(perServing > 20, `Protein pro Portion berechnet (${perServing} g)`);
  await id('detail-servings-plus').click();
  const totalP = num(await id('protein-total').innerText());
  check(Math.abs(totalP - perServing * 3) <= 1, `Gesamtprotein für 3 Portionen (${totalP} g)`);
  await shot('04-rezept');
  await id('recipe-share').click();
  await id('share-sheet').waitFor();
  const recipeText = await id('share-text').innerText();
  check(recipeText.includes('Quelle: https://www.instagram.com/reel/C9xYz_12AB/'), 'Geteiltes Rezept enthält den Quellenlink');
  await id('sheet-close').click();
  await id('back').click();

  // Meal-Prep-Charge: So (Vorwoche) 4 Portionen, Mo + Di
  await id('tab-woche').click();
  await id('plan-batch').click();
  await id('batch-search').fill('Dal');
  await id('batch-pick-seed_dal').click();
  await id('cook--1').click();
  await id('batch-slot-lunch').click();
  await id('batch-day-0').click();
  await id('batch-day-1').click();
  check((await id('batch-total-value').innerText()) === '4', 'Kochmenge 4 Portionen');
  await shot('05-mealprep');
  await id('batch-save').click();
  await page.waitForTimeout(300);
  await id('day-0').click();
  const mo = await id('meal-0-lunch').innerText();
  await id('day-1').click();
  const di = await id('meal-1-lunch').innerText();
  check(mo.includes('Linsen-Dal') && mo.includes('Meal Prep') && di.includes('Linsen-Dal'), 'Charge auf Montag und Dienstag verteilt');
  const mp = await id('mealprep').innerText();
  check(mp.includes('4 Portionen kochen') && mp.includes('2 übrig'), 'Meal-Prep-Übersicht: 4 kochen, 2 eingeplant, 2 übrig');

  // Plan übernehmen
  await id('accept-draft').click();
  await page.waitForTimeout(300);

  // Einkaufsliste
  await id('tab-einkauf').click();
  const lentils = await id('shop-linsen').innerText();
  check(/Bedarf (?:exakt )?(\d+) g/.test(lentils) && num(lentils.match(/Bedarf (?:exakt )?(\d+(?:,\d+)?\s?k?g)/)[1]) >= 300, `Linsen: Charge einmal mit voller Kochmenge eingekauft (${lentils.match(/Bedarf [^·]+/)[0].trim()})`);
  check(await id('leftovers').isVisible(), 'Resteverwertung mit Rezeptvorschlägen sichtbar');
  const firstCheck = page.locator('[data-testid^="check-"]').first();
  await firstCheck.click();
  check((await firstCheck.getAttribute('aria-checked')) === 'true', 'Einkaufsposition abgehakt');
  await shot('06-einkauf');

  // Wochenplan teilen
  await id('tab-woche').click();
  await id('share-week').first().click();
  await id('share-sheet').waitFor();
  const weekText = await id('share-text').innerText();
  check(weekText.includes('Wochenplan') && weekText.includes('Sonntag (Vorwoche): 4 Portionen Linsen-Dal'), 'Wochenplan als Text geteilt (inkl. Meal Prep)');
  await id('sheet-close').click();

  // Neustart: Daten bleiben erhalten
  await page.reload();
  await id('week-label').waitFor();
  await page.waitForTimeout(500);
  check((await page.locator('text=Übernommener Plan').count()) > 0, 'Nach Neustart: übernommener Plan geladen');
  await id('day-0').click();
  check((await id('meal-0-lunch').innerText()).includes('Linsen-Dal'), 'Nach Neustart: Meal Prep vorhanden');
  await id('tab-rezepte').click();
  await id('recipe-search').fill('Pancakes');
  check((await page.locator('[data-testid^="recipe-r_"]').count()) === 1, 'Nach Neustart: importiertes Rezept vorhanden');
  await id('tab-einkauf').click();
  check((await page.locator('[data-testid^="check-"]').first().getAttribute('aria-checked')) === 'true', 'Nach Neustart: Haken in der Einkaufsliste erhalten');

  // Ernährungsbriefing: Beispielprofil, Regeln, Import-Prüfung, Bring!, Druck
  await id('tab-profil').click();
  await id('apply-brief').click();
  await page.waitForTimeout(200);
  check((await id('protein-target').innerText()).includes('140'), 'Beispielprofil: Proteinziel 70 kg × 2,0 g/kg = 140 g');
  check((await id('protein-calc').innerText()).includes('70 kg × 2,0 g/kg = 140 g'), 'Berechnungsweg sichtbar');
  await shot('10-profil-regeln');
  await id('tab-rezepte').click();
  await id('recipe-search').fill('');
  await page.waitForTimeout(200);
  check((await page.locator('[aria-label^="Vorschau: "], [aria-label^="Foto: "]').count()) >= 5, 'Rezeptvorschau mit kleinen Bildern');
  await shot('11-rezepte-vorschau');
  await id('import-recipe').click();
  await id('import-caption').fill('Weizen-Pfannkuchen\nZutaten:\n- 100 g Weizenmehl\n- 2 Eier\n- 200 ml Milch\nZubereitung:\n1. Verrühren und ausbacken.');
  await id('import-check').waitFor();
  const ic = await id('import-check').innerText();
  check(ic.includes('Ausgeschlossen') && ic.includes('glutenhaltig'), 'Import: glutenhaltiges Rezept wird mit gleichen Regeln geprüft und ausgeschlossen');
  await id('import-draft').click();
  await id('editor-check').waitFor();
  check((await id('editor-check').innerText()).includes('Ausgeschlossen'), 'Editor: Live-Prüfung zeigt Ausschluss');
  await id('ing-name-0').fill('Reismehl');
  await page.waitForTimeout(200);
  check(!(await id('ing-0').innerText()).includes('glutenhaltig') && !(await id('editor-check-status').innerText()).includes('Ausgeschlossen'), 'Austauschzutat (Reismehl) wird sofort neu validiert');
  await shot('12-import-pruefung');
  await id('sheet-close').click();
  await id('tab-woche').click();
  await id('propose-week').first().click();
  await page.waitForTimeout(400);
  const dayTexts = await Promise.all([0, 1, 2, 3, 4, 5, 6].map((d) => id(`day-${d}`).innerText()));
  const prot = dayTexts.map((t) => num((t.match(/(\d+)\s?g\s*$/) || [])[1] || "0"));
  check(prot.every((p) => p >= 130 && p <= 150), `Wochenvorschlag nach Briefing-Profil: Protein je Tag 140 g ± 10 g (${prot.join(', ')})`);
  await shot('13-woche-briefing');
  await page.waitForTimeout(400);
  await id('tab-einkauf').click();
  await id('bring-export').click();
  await id('share-sheet').waitFor();
  const bring = await id('share-text').innerText();
  const lines = bring.split('\n').filter((l) => l.trim());
  check(lines.length > 3 && new Set(lines).size === lines.length, `Bring!-Export: eine Zeile je Artikel, keine Dubletten (${lines.length} Zeilen)`);
  await id('sheet-close').click();
  await id('print-open').click();
  await id('print-sheet').waitFor();
  await id('print-go').click();
  await page.waitForTimeout(500);
  const html = await page.evaluate(() => globalThis.__prepmeupLastPrint || '');
  check(html.includes('size: A4') && html.includes('Einkaufsliste'), 'Druckansicht DIN A4 erzeugt');
  await id('sheet-close').click().catch(() => {});

  // iPad-Layout
  await id('tab-woche').click();
  await page.setViewportSize({ width: 1180, height: 820 });
  await page.waitForTimeout(400);
  await shot('07-ipad-quer');
  await id('tab-rezepte').click();
  await page.locator('[data-testid="recipe-seed_crepes"]').click();
  await page.waitForTimeout(300);
  check(await id('recipe-detail').isVisible(), 'iPad: Liste und Detailansicht nebeneinander');
  await shot('08-ipad-rezepte');
  await page.setViewportSize({ width: 820, height: 1180 });
  await id('tab-einkauf').click();
  await page.waitForTimeout(300);
  await shot('09-ipad-hoch-einkauf');

  check(errors.length === 0, `Keine Laufzeitfehler${errors.length ? ': ' + errors.join(' | ') : ''}`);
  await browser.close();
  server.close();
  console.log(failures ? `\n${failures} Prüfung(en) fehlgeschlagen` : '\nAlle Prüfungen bestanden');
  process.exit(failures ? 1 : 0);
})().catch((e) => {
  console.error(e);
  server.close();
  process.exit(1);
});
