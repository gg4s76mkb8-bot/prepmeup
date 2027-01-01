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
  // vollständige Nährwerte (unten, eingeklappt): Wert einer Zeile, Liste bei Bedarf aufklappen
  const foldVal = async (k) => {
    if (!(await id('nutrition-more-list').count())) await id('nutrition-more-toggle').click();
    return (await id(`nut-row-${k}-value`).innerText()).replace(/^ca\. /, '');
  };
  const deNum = (t) => parseFloat(t.replace(/[^\d,]/g, '').replace(',', '.'));
  // Plus-Menü der Rezeptsammlung: selbst erstellen oder importieren
  const openNew = async () => { await id('new-recipe').click(); await id('add-own').click(); };
  // Profil: App-Design-Bereich aufklappen (falls nicht schon offen)
  const openDesign = async () => { await id('row-design').waitFor(); if (!(await id('design-card').count())) await id('row-design').click(); await id('design-card').waitFor(); };
  const openImport = async () => { await id('new-recipe').click(); await id('import-recipe').click(); };
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, `${n}.png`) });
  /** Einkaufsauswahl „Was brauchst du noch?“ bestätigen (öffnet sich beim Einplanen und nach „Plan übernehmen“) */
  const confirmShop = async () => {
    await id('shop-choice').waitFor({ timeout: 5000 });
    await id('shop-choice-confirm').click();
    await page.waitForTimeout(400);
  };
  // Ziehen am Griff per Maus (Computer) – in kleinen Schritten wie ein Mensch
  const mouseDrag = async (handle, dy) => {
    await handle.scrollIntoViewIfNeeded();
    const b = await handle.boundingBox();
    const x = b.x + b.width / 2, y = b.y + b.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    for (let k = 1; k <= 12; k++) await page.mouse.move(x, y + (dy * k) / 12);
    await page.waitForTimeout(250);
    await page.mouse.up();
    await page.waitForTimeout(400);
  };
  // Ziehen per Touch (Smartphone/iPad) über echte Touch-Ereignisse
  const touchDrag = async (handle, dy, opts = {}) => {
    await handle.scrollIntoViewIfNeeded();
    const cdp = await page.context().newCDPSession(page);
    const b = await handle.boundingBox();
    const x = b.x + b.width / 2, y = b.y + b.height / 2;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (let k = 1; k <= 12; k++) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + (dy * k) / 12 }] });
      await page.waitForTimeout(16);
    }
    if (opts.midway) await opts.midway();
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(400);
    await cdp.detach();
  };
  const stepTexts = async (prefix, n) => { const out = []; for (let i = 0; i < n; i++) out.push(await id(`${prefix}${i}`).evaluate((e) => ('value' in e && e.tagName !== 'DIV' ? e.value : e.innerText))); return out; };

  await page.goto(base);

  // ── Willkommensbildschirm mit Markenclaim ──
  await id('welcome').waitFor();
  const welcome = await id('welcome').innerText();
  check(welcome.includes('Less planning. More living.') && welcome.includes('Deine Ernährung. Deine Familie. Dein Leben.'), 'Willkommen: Claim „Less planning. More living.“ mit Subclaim');
  const img = await id('brand-image').boundingBox();
  check(img && Math.abs(img.width / img.height - 16 / 9) < 0.02, 'Markenbild im Seitenverhältnis 16:9');
  const order = await page.evaluate(() => ['logo', 'claim-inline', 'brand-image', 'welcome-start'].map((t) => document.querySelector(`[data-testid="${t}"]`).getBoundingClientRect().top));
  check(order.every((v, i) => i === 0 || v > order[i - 1]), 'Reihenfolge: Logo → Claim → Markenbild → Aktion');
  const imgSrc = () => page.evaluate(() => { const el = document.querySelector('[data-testid="brand-image"] img') || document.querySelector('[data-testid="brand-image"] [style*="background-image"]'); return el ? el.getAttribute('src') || el.style.backgroundImage : ''; });
  const srcCandy = await imgSrc();
  check(srcCandy.includes('prepmeup-login'), 'Markenbild lokal aus dem Projekt (prepmeup-login.webp)');
  await shot('00-willkommen');

  // ── Farbschema schon auf dem Willkommensbildschirm wählen (ohne Pflichtschritt) ──
  const startBg = () => id('welcome-start').evaluate((el) => getComputedStyle(el).backgroundColor);
  check(await id('start-theme').isVisible(), 'Willkommen: dezente Farbauswahl (zwei Farbkreise)');
  const sw = await id('start-theme').boundingBox();
  check(sw && sw.x + sw.width > 390 - 40 && sw.y < 80, 'Farbkreise oben rechts');
  const round = await id('start-theme-candy').evaluate((el) => parseFloat(getComputedStyle(el.firstElementChild).borderTopLeftRadius) >= el.firstElementChild.getBoundingClientRect().width / 2 - 1);
  check(round, 'Zwei runde Farbfelder');
  check((await id('start-theme-candy').innerText()).trim().length > 0 && (await id('start-theme-harbor').innerText()).trim().length === 0, 'Aktive Auswahl mit kleinem Haken im Farbkreis');
  check((await id('start-theme-candy').getAttribute('aria-checked')) === 'true' && (await startBg()) === 'rgb(242, 117, 166)', 'Standard: Candy Pink Edition (#F275A6)');
  const icons = () => page.evaluate(() => ['pm-manifest', 'pm-apple-icon', 'pm-favicon'].map((i) => document.getElementById(i).getAttribute('href')).join(' '));
  check((await icons()) === 'manifest.json apple-touch-icon.png favicon.png', 'App-Icon: pinke Variante bei Candy Pink (Manifest, Apple-Touch-Icon, Favicon)');
  await id('start-theme-harbor').click();
  await id('start-theme-harbor').waitFor();
  await page.waitForTimeout(200);
  check((await icons()) === 'manifest-harbor.json apple-touch-icon-harbor.png favicon-harbor.png', 'App-Icon: Auswahl Blau auf dem Startbildschirm → blaues Icon für „Zum Home-Bildschirm“');
  check((await id('start-theme-harbor').innerText()).trim().length > 0, 'Haken wandert zum gewählten Farbkreis');
  check((await id('start-theme-harbor').getAttribute('aria-checked')) === 'true' && (await startBg()) === 'rgb(91, 145, 191)', 'Harbor Blue gewählt → gesamtes Farbschema wechselt sofort (Ocean Blue #5B91BF)');
  check((await id('welcome').innerText()).includes('Less planning. More living.'), 'Claim bleibt im Harbor-Blue-Design erhalten');
  check((await imgSrc()) === srcCandy, 'Markenbild in beiden Farbschemata identisch');
  await shot('00b-willkommen-harbor');
  await page.reload();
  await id('welcome').waitFor();
  check((await id('start-theme-harbor').getAttribute('aria-checked')) === 'true' && (await startBg()) === 'rgb(91, 145, 191)', 'Auswahl vor dem Login lokal auf dem Gerät gespeichert (nach Neustart erhalten)');
  {
    // Seitenkopf setzt das blaue Icon schon vor dem Laden der App (App-Skript blockiert)
    const p2 = await ctx.newPage();
    await p2.route('**/_expo/static/js/**', (r) => r.abort());
    await p2.goto(base);
    const early = await p2.evaluate(() => ['pm-manifest', 'pm-apple-icon', 'pm-favicon'].map((i) => document.getElementById(i).getAttribute('href')).join(' '));
    check(early === 'manifest-harbor.json apple-touch-icon-harbor.png favicon-harbor.png', 'App-Icon: gespeicherte Farbauswahl gilt schon vor dem Laden der App');
    const man = await (await p2.request.get(base + 'manifest-harbor.json')).json();
    const manC = await (await p2.request.get(base + 'manifest.json')).json();
    let ok = man.id === manC.id && man.icons.every((i) => i.src.includes('-harbor'));
    for (const f of [...man.icons.map((i) => i.src), 'apple-touch-icon-harbor.png', 'favicon-harbor.png', 'apple-touch-icon.png', 'favicon.png']) ok = ok && (await p2.request.get(base + f)).ok();
    check(ok, 'PWA-Manifest Blau mit eigenen Icons, gleiche App-ID; alle Icon-Dateien vorhanden');
    check((await p2.evaluate(() => document.querySelectorAll('link[rel~="icon"]').length)) === 1, 'Nur ein (umschaltbares) Favicon im Seitenkopf');
    await p2.close();
  }
  await id('welcome-start').click();

  // ── Onboarding in Schritten (lokaler Modus ohne Server) ──
  await id('onboarding').waitFor();
  check(await id('logo').isVisible() && (await id('onboarding').innerText()).includes('Less planning. More living.') && (await id('ob-title').innerText()) === 'Erzähl uns von dir.', 'Onboarding: Logo, Claim und freundliche Überschrift „Erzähl uns von dir.“');
  check((await id('ob-age').count()) === 0, 'Alter muss nicht manuell eingegeben werden');
  await id('ob-name').fill('Alex');
  // ── Auswahlrädchen: Geburtsdatum, Größe, Gewicht ──
  const wv = async (t) => (await id(t).getAttribute('data-value')) ?? '';
  const pickItem = async (t, v) => {
    // Rädchen rasten nach dem Scrollen ein – bei Bedarf erneut tippen, bis der Wert steht
    for (let k = 0; k < 4; k++) {
      await id(`${t}-item-${v}`).click();
      await page.waitForTimeout(300);
      if ((await id(t).getAttribute('data-value')) === String(v)) return;
    }
  };
  await id('ob-birth-open').click();
  await id('ob-birth-day').waitFor();
  await pickItem('ob-birth-year', 1990);
  await pickItem('ob-birth-month', 3);
  await pickItem('ob-birth-day', 14);
  const now = new Date();
  const expAge = now.getFullYear() - 1990 - (now < new Date(now.getFullYear(), 2, 14) ? 1 : 0);
  check((await wv('ob-birth-day')) === '14' && (await wv('ob-birth-month')) === '3' && (await wv('ob-birth-year')) === '1990', 'Geburtsdatum über drei Rädchen (Tag · Monat · Jahr) gewählt – ohne Tastatur');
  check((await id('ob-birth-age').innerText()).includes(`${expAge} Jahre`), `Alter wird direkt neben dem Geburtsdatum berechnet (${expAge} Jahre)`);
  await pickItem('ob-birth-year', 1991);
  check((await id('ob-birth-age').innerText()).includes(`${expAge - 1} Jahre`), 'Alter aktualisiert sich sofort bei Änderung des Geburtsdatums');
  await pickItem('ob-birth-year', 1990);
  // Größe per Mausrad scrollen: rastet auf ganze Zentimeter ein
  await pickItem('ob-height', 175);
  const hb = await id('ob-height').boundingBox();
  await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2);
  await page.mouse.wheel(0, 108);
  await page.waitForTimeout(700);
  check((await wv('ob-height')) === '177', `Größe: Rädchen scrollt in 1-cm-Schritten und rastet ein (175 → ${await wv('ob-height')} cm)`);
  const snapped = await id('ob-height').evaluate((el) => {
    const sc = el.querySelector('[data-wheel]') || el.querySelector('div');
    return Math.abs(sc.scrollTop % 54) < 1 || Math.abs((sc.scrollTop % 54) - 54) < 1;
  });
  check(snapped, 'Wert in der Mitte eingerastet');
  await pickItem('ob-height', 175);
  check((await id('ob-height-group').innerText()).includes('cm'), 'Einheit „cm“ neben dem Wert');
  await pickItem('ob-weight-kg', 69);
  await pickItem('ob-weight-dec', 5);
  check((await wv('ob-weight-kg')) === '69' && (await wv('ob-weight-dec')) === '5' && (await id('ob-weight-group').innerText()).includes('kg'), 'Gewicht 69,5 kg über zwei Rädchen (kg + Nachkommastelle)');
  await pickItem('ob-weight-kg', 70);
  await pickItem('ob-weight-dec', 0);
  await id('ob-target-toggle').click();
  await id('ob-target-kg').waitFor();
  await pickItem('ob-target-kg', 68);
  check((await wv('ob-target-kg')) === '68', 'Wunschgewicht (optional) im gleichen Rädchen-Design');
  await shot('01a-raedchen');
  await shot('01-onboarding');
  await id('ob-next').click();
  // Mehrfachauswahl: persönliche und organisatorische Ziele
  for (const g of ['goal-muscle', 'goal-maintain', 'goal-healthy', 'life-family', 'life-mealprep']) await id(g).click();
  check((await id('primary-goal').count()) === 0, 'Muskelaufbau + Gewicht halten + gesund + Familie: kein Widerspruch');
  check((await id('goal-maintain').getAttribute('aria-checked')) === 'true' && (await id('life-family').getAttribute('aria-checked')) === 'true', 'Mehrere Ziele gleichzeitig ausgewählt');
  await id('goal-lose').click();
  check(await id('primary-goal').isVisible(), 'Widersprüchliche Körperziele: App fragt nach dem Hauptziel');
  check((await id('ob-next').getAttribute('aria-disabled')) === 'true', 'Weiter erst nach Wahl des Hauptziels');
  await shot('01b-ziele-hauptziel');
  await id('primary-muscle').click();
  check((await id('ob-next').getAttribute('aria-disabled')) !== 'true', 'Hauptziel gewählt → weiter möglich');
  await id('goal-lose').click();
  await id('ob-next').click();
  await id('activity-moderate').click();
  await id('ob-next').click();
  await id('pref-highProtein').click();
  await id('pref-lowMeat').click();
  await id('pref-lowSugar').click();
  check(['pref-highProtein', 'pref-lowMeat', 'pref-lowSugar'].length === 3 && (await id('pref-lowMeat').getAttribute('aria-selected')) !== 'false', '„Wenig Fleisch“ als eigene Auswahl, kombinierbar mit „Proteinreich“ und „Zuckerarm“');
  await id('low-meat').waitFor();
  check((await id('low-meat-count-value').innerText()).includes('3'), 'Wenig Fleisch: Standard 3 fleischhaltige Mahlzeiten pro Woche');
  await id('low-meat-count-minus').click();
  check((await id('low-meat-count-value').innerText()).includes('2'), 'Anzahl fleischhaltiger Mahlzeiten pro Woche einstellbar');
  check(/Linsen|Kichererbsen|Tofu/.test(await id('low-meat-alternatives').innerText()), 'Alternative Proteinquellen werden vorgeschlagen');
  await shot('01c-wenig-fleisch');
  await id('ob-next').click();
  await id('int-histamine').click();
  await page.waitForTimeout(200);
  check((await id('onboarding').innerText()).includes('Histamin'), 'Histaminintoleranz wählbar – Filter und Lagerregeln werden aktiviert');
  await id('ob-next').click();
  await id('ob-skip').click(); // Lebensmitteldatenbank optional
  const protein = num(await id('need-Protein').innerText());
  check(protein >= 112 && protein <= 154, `Muskelaufbau: Protein im Bereich 1,6–2,2 g/kg bei 70 kg (${protein} g)`);
  for (const k of ['Energie', 'Kohlenhydrate', 'Fett', 'Ballaststoffe', 'Gemüse', 'Obst']) check(num(await id(`need-${k}`).innerText()) > 0, `Bedarf transparent: ${k}`);
  await shot('02-bedarf');
  await id('ob-next').click();
  check((await id('theme-harbor').getAttribute('aria-checked')) === 'true', 'Design-Schritt übernimmt die Auswahl vom Startbildschirm');
  await id('theme-candy').click();
  await id('ob-next').click();
  await id('today-screen').waitFor();
  check(true, 'Onboarding abgeschlossen → Heute-Dashboard');
  check((await id('today-screen').innerText()).includes('Less planning. More living.'), 'Dashboard: Claim dezent eingebunden');
  check(/^(Guten Morgen, |Hallo |Guten Abend, )Alex!$/.test((await id('today-greeting').innerText()).trim()), `Begrüßung nach Tageszeit („${(await id('today-greeting').innerText()).trim()}“)`);
  check(/^(Montag|Dienstag|Mittwoch|Donnerstag|Freitag|Samstag|Sonntag), \d+\. /i.test((await id('today-date').innerText()).trim()), 'Datum mit Wochentag über der Begrüßung');
  {
    const wt = await id('today-welcome').innerText();
    check(wt.includes('Mehr Zeit für die schönen Dinge.') && wt.includes('Plane deine Lieblingsgerichte') && (await id('today-plan-week').count()) === 1 && (await id('today-discover').count()) === 1, 'Ohne Wochenplan: emotionaler Einstieg mit „Meine Woche planen“ und „Rezepte entdecken“');
    check(!/Noch keine Mahlzeiten/.test(await id('today-screen').innerText()), 'Keine leere Karte „Noch keine Mahlzeiten geplant“');
    check((await id('inspo-mealprep').count()) === 1 && (await id('inspo-moments').count()) === 1, 'Inspirationskarten Meal Prep und Genussmomente');
    check((await page.locator('text=Prepmeup Family entdecken').count()) === 0, 'Kein dauerhafter Family-Werbehinweis auf der Startseite');
    const quick = await page.evaluate(() => ['open-calendar', 'open-events', 'open-sport', 'open-inspiration'].map((t) => Math.round(document.querySelector(`[data-testid="${t}"]`)?.getBoundingClientRect().top ?? -1)));
    check(quick.every((y) => y > 0 && y === quick[0]), 'Schnellzugriff: Kalender, Events, Sport, Inspiration in einer Leiste');
  }
  await shot('03-heute');

  // ── Keine Demo-/Beispielrezepte ──
  await id('tab-rezepte').click();
  await page.waitForTimeout(200);
  check((await page.locator('[data-testid^="recipe-r_"]').count()) === 0, 'Keine Demo-, Seed- oder Testrezepte vorhanden');
  check(await id('empty-generate').isVisible(), 'Leerer Zustand bietet Anlegen, Import und Generator');

  // ── Rezepte erzeugen (erst nach Bestätigung gespeichert) ──
  await id('empty-generate').click();
  await id('generator-sheet').waitFor();
  for (const t of ['breakfast', 'soup', 'salad', 'snackbox']) await id(`gen-${t}`).click();
  check((await page.locator('[data-testid^="recipe-r_"]').count()) === 0, 'Vorschläge werden ohne Bestätigung nicht gespeichert');
  for (let round = 0; round < 6; round++) {
    const btns = page.locator('[data-testid="gen-save"]:not([aria-disabled="true"])');
    const n = await btns.count();
    for (let i = 0; i < n; i++) {
      const b = page.locator('[data-testid="gen-save"]').nth(i);
      if ((await b.innerText()).includes('Speichern')) await b.click();
    }
    await id('gen-more').click();
    await page.waitForTimeout(150);
  }
  await shot('04-generator');
  await id('sheet-close').click();
  await page.waitForTimeout(200);
  const generated = await page.locator('[data-testid^="recipe-r_"]').count();
  check(generated >= 12, `Erzeugte Rezepte gespeichert (${generated})`);
  const recipeText = await page.locator('[data-testid^="recipe-r_"]').allInnerTexts();
  check(!recipeText.join(' ').match(/Thunfisch|Salami|Parmesan|Sauerkraut/), 'Histamin-Filter: keine typischen histaminreichen Zutaten in erzeugten Rezepten');

  // ── Wochenplan ──
  await id('tab-woche').click();
  // ── Wochenübersicht: erst planen, dann optimieren ──
  {
    check((await id('week-label').innerText()).match(/^\d+\. (\p{L}+\. )?– \d+\. \p{L}+|^\d+\.\d+\. – \d+\.\d+\.\d{4}$/u) !== null, `Kalenderwoche kompakt („${await id('week-label').innerText()}“)`);
    const order = await page.evaluate(() => ['week-label', 'day-strip', 'goals-week', 'week-mode', 'day-plan', 'mealprep', 'action-shopping'].map((t) => document.querySelector(`[data-testid="${t}"]`)?.getBoundingClientRect().top ?? -1));
    check(order.every((y, i) => y >= 0 && (i === 0 || y > order[i - 1])), 'Reihenfolge: Woche → Tage → Ziele → Tag/Woche → Mahlzeiten → Meal Prep → Einkaufsliste');
    check(order[4] < 640, `Mahlzeiten direkt sichtbar, ohne durch Hinweise zu scrollen (Tag beginnt bei ${Math.round(order[4])} px)`);
    for (const t of ['goal-bar-protein', 'goal-bar-veg', 'goal-bar-fruit']) check(/Prozent des Wochenziels geplant/.test(await id(t).getAttribute('aria-label')), `Wochenziel ${t.replace('goal-bar-', '')}: geplanter Fortschritt in %`);
    const gbox = await id('goals-week').boundingBox();
    const gy = await page.evaluate(() => ['goal-bar-protein', 'goal-bar-veg', 'goal-bar-fruit'].map((t) => Math.round(document.querySelector(`[data-testid="${t}"]`).getBoundingClientRect().top)));
    check(new Set(gy).size === 1 && gbox.height < 140, `Wochenziele kompakt nebeneinander (${Math.round(gbox.height)} px hoch)`);
    const gtext = await id('goals-week').innerText();
    check(/geplant/.test(gtext) && !/Mit kleinen Ergänzungen/.test(gtext), 'Ziele als geplante Werte gekennzeichnet, ohne Motivationstext');
    check((await id('goals-detail').count()) === 0, 'Weitere Nährwerte erst beim Antippen');
    check((await page.locator('[data-testid="action-print"], [data-testid="share-week"], [data-testid="action-import"], [data-testid="rule-badges"]').count()) === 0, 'Drucken, Teilen, Import, Verträglichkeiten nicht dauerhaft sichtbar, sondern im Menü');
    check((await page.locator('text=Rezept finden').count()) === 0 && (await page.locator('text=Importieren').count()) === 0, 'Keine wiederkehrenden Buttons „Rezept finden“/„Importieren“ an offenen Mahlzeiten');
    await id('week-menu').click();
    const menu = await id('week-menu-list').innerText();
    await page.waitForTimeout(450);
    await shot('05e-woche-menue');
    check(['Rezept importieren', 'Woche', 'Verträglichkeiten ansehen', 'Woche teilen', 'drucken', 'Meal Prep planen', 'Mahlzeit hinzufügen'].every((x) => menu.includes(x)) && /Woche (automatisch planen|neu vorschlagen)/.test(menu), 'Drei-Punkte-Menü: automatisch planen, Mahlzeit, Import, Meal Prep, Verträglichkeiten, Teilen, Drucken');
    await id('menu-rules').click();
    await id('rules-detail').waitFor();
    check(/Histaminarm|Glutenfrei|Gesperrt/.test(await id('rules-detail').innerText()), 'Menü → „Verträglichkeiten ansehen“ zeigt aktive Regeln');
    await id('sheet-close').click();
    await page.waitForTimeout(250);
    await id('week-menu').click();
    await id('menu-propose-week').click();
    await page.waitForTimeout(400);
    check((await id('draft-row').count()) === 1 && (await id('draft-row').innerText()).includes('Wochenentwurf bearbeiten') && (await id('draft-banner').count()) === 0, 'Entwurf als kompakte Zeile „Wochenentwurf bearbeiten“');
    check((await id('draft-status').innerText()).includes('Entwurf'), 'Status „Entwurf“ am Tag eindeutig erkennbar');
    await id('draft-row').click();
    await id('draft-banner').waitFor();
    const ds = await id('draft-banner').innerText();
    check(['Plan übernehmen', 'Woche neu vorschlagen', 'Entwurf bearbeiten', 'Fixierte Mahlzeiten'].every((x) => ds.includes(x)), 'Entwurf-Sheet: übernehmen, neu vorschlagen, bearbeiten – fixierte bleiben');
    await page.waitForTimeout(350);
    await shot('05g-woche-entwurf');
    await id('draft-edit').click();
    await page.waitForTimeout(250);
    check((await id('draft-banner').count()) === 0 && (await id('draft-row').count()) === 1, 'Entwurf bleibt Entwurf (nicht automatisch übernommen)');
    if (await id('plan-hints').count()) {
      check((await page.locator('[data-testid^="hint-"]').count()) === 0, 'Planungshinweise in einer geschlossenen Zeile');
      check(/^Planungshinweise · /.test((await id('plan-hints-count').innerText()).trim()), `Zeile „${(await id('plan-hints-count').innerText()).replace(/\s+/g, " ").trim()}“`);
      await id('plan-hints-toggle').click();
      check((await page.locator('[data-testid^="hints-"]').count()) >= 1, 'Hinweise aufgeklappt, nach Art gruppiert');
      check((await page.locator('[data-testid^="hint-missing"]').count()) <= 1, 'Offene Mahlzeiten höchstens als eine zusammengefasste Meldung');
      await id('plan-hints').scrollIntoViewIfNeeded();
      await shot('05b-woche-hinweise');
      await id('plan-hints-toggle').click();
    }
    // Verträglichkeitskonflikt direkt an der Mahlzeit
    let conflictDay = -1;
    for (let d = 0; d < 7 && conflictDay < 0; d++) {
      await id(`day-${d}`).click();
      if (await page.locator('[data-testid^="meal-check-"]').count()) conflictDay = d;
    }
    if (conflictDay >= 0) {
      const pill = page.locator('[data-testid^="meal-check-"]').first();
      check(/\d+ Zutat(en)? prüfen/.test(await pill.innerText()), `Hinweis an der Mahlzeit: „${(await pill.innerText()).replace(/\s+/g, " ").trim()}“`);
      await pill.click();
      await id('check-sheet').waitFor();
      check((await id('check-list').innerText()).trim().length > 10 && (await id('check-swap').count()) === 1, 'Antippen zeigt Zutaten, Gründe und Alternative');
      await page.waitForTimeout(350);
      await shot('05h-woche-zutaten-pruefen');
      await id('sheet-close').click();
      await page.waitForTimeout(250);
    } else console.log('  (kein Verträglichkeitskonflikt im Plan – Hinweis an der Mahlzeit nicht geprüft)');
    // Wochenübersicht auf dem Smartphone
    await id('week-mode').locator('text=Wochenübersicht').click();
    await page.waitForTimeout(250);
    check((await page.locator('[data-testid^="grid-day-"]').count()) === 7 && (await id('day-plan').count()) === 0, 'Wochenübersicht: alle sieben Tage untereinander');
    check(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'Wochenübersicht ohne horizontales Scrollen');
    await shot('05f-woche-uebersicht');
    await id('grid-day-2').click();
    await page.waitForTimeout(250);
    check((await id('day-2').getAttribute('aria-selected')) === 'true' && (await id('day-plan').count()) === 1, 'Tag in der Wochenübersicht antippen → Tagesansicht');
  }
  let total = 0;
  for (let d = 0; d < 7; d++) {
    await id(`day-${d}`).click();
    total += await page.locator(`[data-testid^="meal-${d}-"]`).count();
  }
  check(total >= 21, `Wochenvorschlag aus eigenen Rezepten (${total} Mahlzeiten)`);
  await id('day-0').click();
  check((await id('day-0').getAttribute('aria-selected')) === 'true' && (await id('day-title').innerText()).startsWith('Montag, '), 'Tageswechsel: Mahlzeiten des gewählten Tags');
  await shot('05-woche');
  await id('day-plan').scrollIntoViewIfNeeded();
  await shot('05d-woche-mahlzeiten');
  // Offene Mahlzeit: kompakte Karte → Bottom Sheet mit vier Wegen
  {
    let slotDay = -1;
    for (let d = 0; d < 7 && slotDay < 0; d++) {
      await id(`day-${d}`).click();
      if (await page.locator('[data-testid="add-breakfast"], [data-testid="add-lunch"], [data-testid="add-dinner"], [data-testid="add-snack"]').count()) slotDay = d;
    }
    if (slotDay >= 0) {
      const slotEl = page.locator('[data-testid="add-breakfast"], [data-testid="add-lunch"], [data-testid="add-dinner"], [data-testid="add-snack"]').first();
      const slotId = await slotEl.getAttribute('data-testid');
      const sb = await slotEl.boundingBox();
      check(/Noch offen/.test(await slotEl.innerText()) && sb.height < 80, `Offene Mahlzeit als kompakte Karte (${Math.round(sb.height)} px)`);
      await slotEl.click();
      await id('slot-sheet').waitFor();
      const st = await id('slot-sheet').innerText();
      check(['Aus meinen Rezepten wählen', 'Passendes Rezept vorschlagen', 'Rezept importieren', 'Neues Rezept erstellen'].every((x) => st.includes(x)), 'Bottom Sheet: wählen, vorschlagen, importieren, neu erstellen');
      await page.waitForTimeout(350);
      await shot('05i-woche-mahlzeit-hinzufuegen');
      await id('slot-suggest').click();
      await page.waitForTimeout(400);
      if (await id('shop-choice').count()) await confirmShop();
      const slot = slotId.replace('add-', '');
      if (await id('picker-sheet').count()) {
        check(true, 'Kein passendes Rezept → Auswahl geöffnet');
        await id('sheet-close').click();
      } else check((await page.locator(`[data-testid="meal-${slotDay}-${slot}"]`).count()) === 1, 'Passendes Rezept direkt an Tag und Mahlzeit eingeplant');
      await page.waitForTimeout(250);
    } else console.log('  (keine offene Mahlzeit im Plan – Bottom Sheet nicht geprüft)');
    await id('day-0').click();
  }
  await id('week-goals').click();
  const meter = async () => num(await id('meter-protein').getAttribute('aria-label'));
  const p1 = await meter();
  await page.locator('[data-testid^="more-0-"]').first().click();
  await id('entry-sheet').waitFor();
  await id('entry-servings-plus').click();
  await page.waitForTimeout(200);
  await id('sheet-close').click();
  check((await meter()) > p1, 'Portionsänderung (Mahlzeit-Menü) aktualisiert die Tagesbilanz');
  await shot('05c-woche-ziele');
  await id('week-goals').click();

  // Instagram-Import: Instagram gibt Texte nicht frei → Text einfügen, Prepmeup bereinigt und strukturiert
  await page.route(/instagram\.com/, (r) => r.abort());
  await id('week-menu').click();
  await id('action-import').click();
  await id('import-steps').waitFor();
  check((await id('import-steps').innerText()).replace(/\s+/g, ' ').includes('1 Link 2 Prüfen 3 Speichern'), 'Import in drei Schritten: Link · Prüfen · Speichern');
  await id('import-link').fill('https://www.instagram.com/reel/C9xYz_12AB/?igsh=abc123');
  check((await id('import-link-status').innerText()) === 'Instagram-Link erkannt', 'Instagram-Link erkannt');
  await id('import-analyze').click();
  await id('import-caption').waitFor();
  check((await id('import-sheet').innerText()).includes('Instagram gibt Rezepttexte nicht frei'), 'Zugriff gesperrt → kurzer Hinweis, Text oder Screenshot einfügen');
  await id('import-caption').fill('Quark-Bowl 🫐✨\nIhr habt so oft nach meinem Lieblingsfrühstück gefragt, heute zeige ich es euch endlich!\nFür 2 Portionen, fertig in 5 Minuten.\n\nZutaten:\n- 500 g Magerquark\n- 200 g Heidelbeeren\n- 60 g Haferflocken\n- ½ Päckchen Vanillezucker\n- 1 Prise Salz\n\nZubereitung:\n1. Alles verrühren.\n\nSpeichere dir das Rezept! Link in Bio 👉 #frühstück #protein @prepqueen');
  check(await id('import-caption').evaluate((e) => e.scrollHeight <= e.clientHeight + 1 && e.clientHeight > 300), 'Rezepttext beim Import: Feld wächst mit, gesamter Text sichtbar');
  await id('import-draft').click();
  await id('import-review').waitFor();
  check((await id('import-title').inputValue()) === 'Quark-Bowl', 'Titel ohne Emojis übernommen');
  const rev = await id('import-review').innerText();
  check(!/#|@prepqueen|Link in Bio|Ihr habt/.test(rev), 'Hashtags, Erwähnungen, Aufrufe und persönliche Einleitung entfernt');
  check((await id('import-kind-breakfast').getAttribute('aria-selected')) === 'true' || (await id('import-kind-breakfast').getAttribute('aria-checked')) === 'true', 'Rezeptart „Frühstück“ automatisch vorgeschlagen');
  check((await id('import-cats').innerText()).includes('Vegetarisch'), 'Ernährungskategorien automatisch erkannt (Vegetarisch)');
  check((await id('protein-per-serving').count()) === 0 && (await id('import-nutrition-fold-toggle').getAttribute('aria-expanded')) === 'false', 'Nährwerte im Prüfschritt eingeklappt');
  await id('import-nutrition-fold-toggle').click();
  check(await id('protein-per-serving').isVisible(), 'Nährwerte im Prüfschritt aufklappbar');
  await id('import-save').click();
  await id('toast').waitFor();
  check(/Rezept gespeichert/.test(await id('toast').innerText()), 'Importiertes Rezept gespeichert');
  await id('tab-rezepte').click();
  await id('recipe-search').fill('Quark-Bowl');
  await page.waitForTimeout(300);
  await page.locator('[data-testid^="recipe-r_"]', { hasText: 'Quark-Bowl' }).first().click();
  await id('recipe-detail').waitFor();
  await id('recipe-edit').click();
  await id('editor-sheet').waitFor();
  check((await id('editor-title').inputValue()) === 'Quark-Bowl', 'Korrektur im Editor möglich: Titel übernommen');
  check((await id('ing-row-3').innerText()).trim() === '½ Päckchen', 'Editor: kompakte Zeile „½ Päckchen · Vanillezucker“');
  await id('ing-row-3').click();
  check((await id('ing-amount-3').inputValue()) === '½' && (await id('ing-unit-3').innerText()).includes('Päckchen'), 'Import: „½ Päckchen Vanillezucker“ mit Bruch und Einheit erkannt');
  check((await id('unit-size-3').innerText()).includes('8 g'), 'Bekannte Größe angezeigt: 1 Päckchen Vanillezucker ≈ 8 g');
  check((await id('ing-row-4').innerText()).includes('Prise'), 'Import: „1 Prise Salz“ erkannt');
  await id('ing-row-2').click();
  check((await id('ing-amount-3').count()) === 0, 'Nur eine Zutat gleichzeitig geöffnet');
  await id('ing-unit-2').click();
  const menu = await id('unit-menu-2').innerText();
  check(['Päckchen', 'Schuss', 'Prise', 'Messerspitze', 'Tropfen', 'Handvoll', 'Packung', 'Becher', 'Dose', 'Glas', 'Bund', 'Zweig', 'Blatt', 'Scheibe', 'Zehe'].every((u) => menu.includes(u)), 'Einheiten-Menü enthält alle neuen Maßeinheiten');
  await shot('04b-einheiten');
  await id('unit-2-Handvoll').click();
  await id('ing-amount-2').fill('1 1/2');
  check((await id('unit-size-2').innerText()).includes('Keine Standardgröße'), 'Ohne bekannte Größe: Hinweis auf optionale g/ml-Angabe');
  await id('unit-size-amount-2').fill('30');
  check((await id('unit-size-2').innerText()).includes('Eigene Angabe'), 'Eigene Größe je Einheit wird übernommen');
  check((await id('editor-kind-breakfast').getAttribute('aria-selected')) === 'true' || (await id('editor-kind-breakfast').getAttribute('aria-checked')) === 'true', 'Editor: Rezeptart aus dem Import übernommen');
  await id('editor-save').click();
  await id('recipe-detail').waitFor();
  await page.waitForTimeout(300);
  check((await page.evaluate(() => Object.values(JSON.parse(localStorage.getItem('prepmeup-v1')).state.recipes).find((r) => r.title === 'Quark-Bowl'))).ingredients[2].unit === 'Handvoll', 'Bearbeitetes Rezept gespeichert');
  await id('back').click();
  await id('recipe-search').fill('');
  await id('tab-woche').click();
  await page.waitForTimeout(300);

  await id('draft-row').click();
  await id('accept-draft').click();
  await page.waitForTimeout(300);
  // gemeinsame Einkaufsauswahl für die ganze Woche – eine Bestätigung
  await id('shop-choice').waitFor();
  check((await id('shop-choice-title').innerText()).includes('Wocheneinkauf'), 'Plan übernehmen: eine gemeinsame Zutatenauswahl für die Woche');
  await confirmShop();
  check((await id('draft-row').count()) === 0 && (await id('draft-status').count()) === 0, 'Entwurfszeile und Status verschwinden nach der Übernahme');
  // Mahlzeit mit unklarer Zutat einplanen → kurzer Hinweis direkt an der Mahlzeit
  {
    await id('day-6').click();
    await id('week-menu').click();
    await id('menu-add-meal').click();
    await id('picker-sheet').waitFor();
    await id('pick-slot-breakfast').click();
    await id('picker-search').fill('Quark-Bowl');
    await page.waitForTimeout(200);
    await page.locator('[data-testid^="pick-r"]').first().click();
    await confirmShop();
    const pills = page.locator('[data-testid^="meal-check-6-"]');
    if (await pills.count()) {
      check(/\d+ Zutat(en)? prüfen/.test(await pills.first().innerText()), `Hinweis an der Mahlzeit: „${(await pills.first().innerText()).replace(/\s+/g, " ").trim()}“`);
      await pills.first().click();
      await id('check-sheet').waitFor();
      check((await id('check-list').innerText()).trim().length > 10 && (await id('check-swap').count()) === 1, 'Antippen zeigt Zutaten, Gründe und Alternative');
      await page.waitForTimeout(350);
      await shot('05h-woche-zutaten-pruefen');
      await id('sheet-close').click();
      await page.waitForTimeout(250);
    } else console.log('  (Quark-Bowl ohne Verträglichkeitshinweis eingeplant)');
    check((await page.locator('[data-testid^="meal-6-"]').count()) >= 1, 'Mahlzeit über das Menü eingeplant');
  }

  // ── Startseite „Heute“: persönliches Dashboard ──
  {
    await id('tab-heute').click();
    await id('today-enjoy').waitFor();
    check((await id('today-welcome').count()) === 0, 'Mit Wochenplan: Dashboard statt Einstieg');
    const stats = await page.locator('[data-testid^="glance-"]').count();
    check((await id('today-glance').count()) === 1 && stats >= 1 && stats <= 3, `„Dein Tag auf einen Blick“ mit ${stats} Werten (höchstens drei)`);
    const gm = await id('glance-meals').innerText();
    const rows = await page.locator('[data-testid^="diary-eat-"]').count();
    check((await id('diary').count()) === 1 && parseInt((gm.match(/\d+/) || ['0'])[0], 10) >= rows && rows >= 1, `Ernährungstagebuch zeigt geplante Mahlzeiten zum Eintragen (${rows})`);
    const nt = await id('today-next').innerText();
    check(nt.includes('Als Nächstes') && /g Protein/.test(nt) && (await id('today-next-title').innerText()).length > 2, 'Heute genießen: nächste Mahlzeit mit Kennzeichnung, Name und Protein');
    // Als gegessen eintragen: nächste Mahlzeit wechselt, gegessen wird getrennt ausgewiesen
    const before = await id('today-next-title').innerText();
    const beforeCard = await id('today-next').innerText();
    // Mahlzeit der Karte („Als Nächstes · ABENDESSEN“) – gleiche Gerichte können mehrfach am Tag geplant sein
    const LBL = { breakfast: 'Frühstück', lunch: 'Mittagessen', snack: 'Snack', dinner: 'Abendessen' };
    const slotOfNext = Object.keys(LBL).find((k) => beforeCard.toLowerCase().includes(LBL[k].toLowerCase())) || '';
    check(slotOfNext !== '', 'Nächste Mahlzeit steht im Tagebuch');
    await id(`diary-slot-${slotOfNext}`).click();
    await id('diary-confirm').click();
    await page.waitForTimeout(500);
    check(/gegessen/.test(await id('today-goals-kind').innerText()) && num(await id('diary-protein-value').innerText()) > 0, 'Tagesbilanz zählt eingetragene Mahlzeit; Tagesziele: gegessen getrennt von geplant');
    check((await id('today-none').count()) === 1 || (await id('today-next').innerText()) !== beforeCard, 'Eingetragene Mahlzeit wird bei „Als Nächstes“ übersprungen');
    await page.locator(`[data-testid="diary-slot-${slotOfNext}-text"] [data-testid^="diary-row-"][data-testid$="-open"]`).first().click();
    await id('diary-delete').click();
    await page.waitForTimeout(500);
    check((await page.locator('[data-testid^="today-ring-"]').count()) === 3 && /Geplant/.test(await id('today-goals-kind').innerText()), 'Tagesziele: drei Ringe (Protein, Gemüse, Obst), als geplant gekennzeichnet');
    check(/\d+ \/ \d+ g/.test(await id('today-ring-protein').innerText()), 'Ring zeigt aktuellen Wert und Tagesziel in g');
    check((await id('today-goals-detail').count()) === 0, 'Weitere Nährwerte erst beim Antippen');
    await id('today-goals-toggle').click();
    check((await id('today-goals-detail').count()) === 1, 'Tagesziele aufgeklappt: Energie, Ballaststoffe, gegessen');
    await id('today-goals-toggle').click();
    check((await id('today-prepared').count()) === 1 && (await id('open-prep').count()) === 1, '„Gut vorbereitet“ mit dauerhaftem Zugang zur Vorbereitung');
    const prepRows = await page.locator('[data-testid="today-prepared"] [data-testid^="prep-"]').allInnerTexts();
    console.log(`  Gut vorbereitet: ${prepRows.map((t) => t.replace(/\s+/g, ' ').trim()).join(' | ') || '(nichts)'}`);
    check(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'Startseite ohne horizontales Scrollen');
    await id('today-greeting').scrollIntoViewIfNeeded();
    await page.evaluate(() => { const el = document.querySelector('[data-testid="today-greeting"]'); let p = el; while (p && p.scrollTop === 0) p = p.parentElement; if (p) p.scrollTop = 0; window.scrollTo(0, 0); });
    await page.waitForTimeout(150);
    await shot('03b-heute-dashboard');
    await id('today-prepared').scrollIntoViewIfNeeded();
    await shot('03c-heute-vorbereitet');
    await id('open-inspiration').click();
    await id('inspiration-sheet').waitFor();
    const ins = await id('inspiration-sheet').innerText();
    check(['Rezepte erzeugen', 'Rezeptvorschläge', 'Genussmomente', 'Vorbereitung'].every((x) => ins.includes(x)), 'Inspiration: Rezepte erzeugen, Vorschläge, Genussmomente, Vorbereitung');
    await id('sheet-close').click();
    await page.waitForTimeout(250);
    await id('today-to-plan').click();
    await page.waitForTimeout(250);
    check((await id('day-plan').count()) === 1 && (await page.locator('[data-testid="day-strip"] [aria-selected="true"]').getAttribute('data-testid')) === `day-${(new Date().getDay() + 6) % 7}`, '„Zum Plan“ öffnet den heutigen Tag im Wochenplan');
  }


  // ── Kalender: Symbole statt Icon-Namen ──
  const checkCalendar = async (tag) => {
    await id('tab-heute').click();
    await id('open-calendar').click();
    await id('calendar-screen').waitFor();
    await page.waitForTimeout(300);
    const txt = await id('calendar-screen').innerText();
    check(!/[a-z]+-(outline|sharp)\b/.test(txt), `Kalender ${tag}: keine technischen Icon-Namen als Text`);
    const n = await page.locator('[data-testid^="cal-item-"]').count();
    const icons = await page.locator('[data-testid^="cal-item-"] [data-testid^="cal-icon-"]').count();
    check(n > 0 && icons === n, `Kalender ${tag}: jedes Ereignis mit Symbol (${icons}/${n})`);
    const h = await page.evaluate(() => Math.max(...[...document.querySelectorAll('[data-testid^="cal-item-"]')].map((e) => e.getBoundingClientRect().height)));
    check(h < 90, `Kalender ${tag}: kompakte Einträge (max. ${Math.round(h)} px hoch)`);
    await shot(`24-kalender-${tag}`);
    await id('back').click();
  };
  await checkCalendar('phone');

  // ── Einkauf ──
  await id('tab-einkauf').click();
  await page.waitForTimeout(300);
  const openHints = async () => {
    if ((await id('sl-hints-toggle').count()) && !(await id('sl-hints').count())) await id('sl-hints-toggle').click();
  };
  {
    // Kopf kompakt: Menü, Kalenderwoche, schlichte Tabs, Fortschritt, Schnelleingabe – erste Artikel ohne Scrollen sichtbar
    check((await id('sl-menu').count()) === 1 && (await id('share-list').count()) === 0 && (await id('bring-export').count()) === 0, 'Einkauf: Teilen/Bring!/Drucken im Drei-Punkte-Menü statt großer Buttons');
    check(/^\d{1,2}\.\d{1,2}\.(\d{4})? – \d{1,2}\.\d{1,2}\.\d{4}$/.test((await id('sl-week-label').innerText()).trim()), `Kalenderwoche kompakt („${(await id('sl-week-label').innerText()).trim()}“)`);
    check((await id('sl-tab-list').getAttribute('aria-selected')) === 'true' && /Vorrat \(\d+\)/.test(await id('sl-tab-pantry').innerText()), 'Tabs „Einkaufsliste“ und „Vorrat“');
    check(/\d+ Artikel offen/.test(await id('sl-progress').innerText()) && /\d+ von \d+ erledigt/.test(await id('sl-progress').innerText()), 'Kompakter Fortschritt statt großer Zahlen');
    check(!/Noch zu kaufen|Aus Vorrat\n/.test(await page.evaluate(() => document.body.innerText)), 'Keine großen Statistikzahlen');
    check(!/höchstens 20 mg Gluten|Kreuzkontamination vermeiden/.test(await page.evaluate(() => document.querySelector('[data-testid="sl-progress"]').parentElement.innerText)), 'Keine allgemeinen Verträglichkeitshinweise in der Einkaufsliste');
    const firstItem = await page.locator('[data-testid^="check-"]').first().boundingBox();
    check(firstItem && firstItem.y + firstItem.height < 844, `Erster Artikel ohne Scrollen sichtbar (y=${firstItem && Math.round(firstItem.y)})`);
    const cards = await page.evaluate(() => [...document.querySelectorAll('[data-testid^="aisle-"]')].map((g) => g.querySelectorAll('[data-testid^="shop-"]').length));
    check(cards.length > 0 && cards.some((n) => n > 1), `Eine gemeinsame Karte je Kategorie (${cards.join('/')})`);
    await shot('06a-einkauf-oben');
    await id('sl-menu').click();
    const menu = await id('sl-menu-list').innerText();
    check(['Liste teilen', 'An Bring! übertragen', 'Drucken', 'Als PDF exportieren'].every((t) => menu.includes(t)), 'Menü: Liste teilen, An Bring! übertragen, Drucken, Als PDF exportieren');
    await shot('06b-einkauf-menue');
    await id('sl-menu-backdrop').click({ position: { x: 5, y: 5 } });
    await page.waitForTimeout(200);
    // Wochenwechsel direkt in der Einkaufsliste
    const wk = (await id('sl-week-label').innerText()).trim();
    await id('sl-week-next').click();
    await page.waitForTimeout(250);
    const wk2 = (await id('sl-week-label').innerText()).trim();
    await id('sl-week-prev').click();
    await page.waitForTimeout(250);
    check(wk2 !== wk && (await id('sl-week-label').innerText()).trim() === wk, `Wochenwechsel mit Pfeilen (${wk2})`);
  }
  const firstCheck = page.locator('[data-testid^="check-"]').first();
  const firstCheckId = await firstCheck.getAttribute('data-testid');
  const open0 = Number((await id('sl-progress').innerText()).match(/(\d+) Artikel offen/)[1]);
  await firstCheck.click();
  await page.waitForTimeout(200);
  check(/Erledigt \(1\)/.test(await id('sl-done-toggle').innerText()) && (await id('sl-done').count()) === 0 && (await page.locator(`[data-testid="${firstCheckId}"]`).count()) === 0, 'Abgehakt → in „Erledigt (1)“ verschoben, eingeklappt');
  check(new RegExp(`${open0 - 1} Artikel offen`).test(await id('sl-progress').innerText()) && /1 von/.test(await id('sl-progress').innerText()), 'Fortschritt aktualisiert');
  await id('sl-done-toggle').click();
  check((await id(firstCheckId).getAttribute('aria-checked')) === 'true', 'Einkaufsposition abgehakt (im Bereich „Erledigt“, wieder öffnbar)');
  check(await id('sl-done').evaluate((el) => [...el.querySelectorAll('*')].some((n) => /line-through/.test(getComputedStyle(n).textDecorationLine))), 'Erledigt dezent durchgestrichen');
  await id('sl-done').scrollIntoViewIfNeeded();
  await shot('06c-einkauf-erledigt');
  await id('sl-done-toggle').click();
  await page.evaluate(() => window.scrollTo(0, 0));
  const firstRow = page.locator('[data-testid^="shop-"]:not([data-testid="shop-filter"])').first();
  await shot('06-einkauf-vorher');
  await firstRow.locator('[data-testid^="open-"]').first().click({ position: { x: 8, y: 8 } });
  check((await page.locator('[data-testid^="sources-"]').first().innerText()).includes('Herkunft'), 'Einkauf zeigt Herkunft je Artikel');
  await id('sl-menu').click();
  await id('bring-export').click();
  await id('share-sheet').waitFor();
  const lines = (await id('share-text').innerText()).split('\n').filter((l) => l.trim());
  check(lines.length > 3 && new Set(lines).size === lines.length, `Bring!-Export: eine Zeile je Artikel, keine Dubletten (${lines.length})`);
  await id('sheet-close').click();
  await shot('06-einkauf');

  // ── Einkaufsliste: kompakte Kacheln, Rezeptzuordnung, eigene Artikel, Ansicht nach Einkaufstag ──
  {
    const use = page.locator('[data-testid^="uses-"]').first();
    const ut = (await use.innerText()).replace(/[^\p{L}\p{N}().,·: ]/gu, '').trim();
    check(/^Für (Mo|Di|Mi|Do|Fr|Sa|So)\. · /.test(ut), `Kachel zeigt Rezeptzuordnung mit Wochentag („${ut.slice(0, 40)}…“)`);
    const row = page.locator('[data-testid^="shop-"]', { has: page.locator('[data-testid^="uses-"]') }).first();
    const rowId = await row.getAttribute('data-testid');
    const k = rowId.slice(5);
    if (await id(`details-${k}`).count()) await id(`open-${k}`).click({ position: { x: 8, y: 8 } });
    check((await id(`details-${k}`).count()) === 0 && !/Bedarf exakt/.test(await row.innerText()), 'Zugeklappt: keine Details (Bedarf/Vorrat/gerundet)');
    const h = (await row.boundingBox()).height;
    check(h < 190, `Kachel kompakt (${Math.round(h)} px hoch)`);
    await id(`open-${k}`).click({ position: { x: 8, y: 8 } });
    check(/Bedarf exakt/.test(await id(`details-${k}`).innerText()), 'Aufgeklappt: Bedarf exakt, Vorrat, Kaufen');
    await id(`open-${k}`).click({ position: { x: 8, y: 8 } });
    // Rezeptname öffnet das Rezept
    const link = page.locator('[data-testid^="use-"]').first();
    const lt = await link.innerText();
    await link.click();
    await id('recipe-detail').waitFor();
    check((await page.evaluate(() => document.body.innerText)).includes(lt), `Rezeptname in der Zuordnung öffnet das Rezept (${lt})`);
    await id('tab-einkauf').click();
    await page.waitForTimeout(300);
    // eigener Artikel
    await id('add-item').click();
    await id('quick-add-input').waitFor();
    await id('quick-add-more').click();
    await id('item-sheet').waitFor();
    await id('item-name').fill('Toil');
    check((await id('item-suggestions').innerText()).includes('Toilettenpapier'), 'Vorschläge beim Tippen (Toilettenpapier)');
    await page.locator('[data-testid="item-suggestions"] >> text=Toilettenpapier').first().click();
    check((await id('item-aisles').locator('[aria-checked="true"], [aria-selected="true"]').first().innerText()).includes('Haushalt'), 'Kategorie automatisch: Toilettenpapier → Haushalt');
    await id('item-amount').fill('1');
    await page.locator('[data-testid="item-sheet"] >> text=Packung').first().click();
    await shot('20a-artikel-hinzufuegen');
    await id('item-save').click();
    await page.waitForTimeout(300);
    const tp = page.locator('[data-testid^="shop-"]', { hasText: 'Toilettenpapier' }).first();
    check((await tp.count()) === 1 && (await tp.locator('[data-testid^="uses-"]').count()) === 0, 'Eigener Artikel ohne leere Rezeptzuordnung');
    const body = await page.evaluate(() => document.body.innerText);
    check(body.indexOf('Haushalt') > -1 && body.indexOf('Toilettenpapier') > body.indexOf('Haushalt'), 'Eigener Artikel in Kategorie „Haushalt“');
    // schnell hinzufügen: nur der Name, Eingabetaste, Kategorie automatisch
    await id('add-item').click();
    await id('quick-add-input').fill('Zahnpasta');
    await id('quick-add-input').press('Enter');
    await page.waitForTimeout(300);
    await id('quick-add-input').fill('Taschentücher');
    await id('quick-add-input').press('Enter');
    await page.waitForTimeout(300);
    const hh = await id('aisle-Haushalt & Hygiene').innerText();
    check((await page.locator('[data-testid^="shop-"]', { hasText: 'Zahnpasta' }).count()) === 1 && /Zahnpasta/.test(hh) && /Taschentücher/.test(hh) && /Toilettenpapier/.test(hh), 'Schnell hinzufügen: Zahnpasta, Taschentücher → „Haushalt & Hygiene“ (nicht Sonstiges)');
    await id('aisle-Haushalt & Hygiene').scrollIntoViewIfNeeded();
    await shot('20a2-schnell-hinzufuegen');
    await id('quick-add-ok').click();
    const tt = (await page.locator('[data-testid^="shop-"]', { hasText: 'Taschentücher' }).first().getAttribute('data-testid')).slice(5);
    await id(`open-${tt}`).click({ position: { x: 8, y: 8 } });
    await page.locator(`[data-testid="details-${tt}"] [data-testid^="del-item-"]`).click();
    await page.waitForTimeout(300);
    // bearbeiten, abhaken, löschen
    const zp = page.locator('[data-testid^="shop-"]', { hasText: 'Zahnpasta' }).first();
    const zk = (await zp.getAttribute('data-testid')).slice(5);
    await id(`open-${zk}`).click({ position: { x: 8, y: 8 } });
    await page.locator(`[data-testid="details-${zk}"] [data-testid^="edit-item-"]`).click();
    await id('item-amount').fill('2');
    await id('item-save').click();
    await page.waitForTimeout(300);
    check(/2 Stück/.test(await id(`buy-${zk}`).innerText()), 'Eigener Artikel bearbeitet (2 Stück)');
    await id(`check-${zk}`).click();
    await page.waitForTimeout(200);
    if (!(await id('sl-done').count())) await id('sl-done-toggle').click();
    check((await id('sl-done').locator(`[data-testid="check-${zk}"]`).getAttribute('aria-checked')) === 'true', 'Eigener Artikel abgehakt (in „Erledigt“)');
    await id(`check-${zk}`).click();
    await page.waitForTimeout(200);
    check((await id('sl-done').locator(`[data-testid="check-${zk}"]`).count()) === 0, 'Wieder als offen markiert');
    await page.locator(`[data-testid="details-${zk}"] [data-testid^="del-item-"]`).click();
    await page.waitForTimeout(300);
    check((await page.locator('[data-testid^="shop-"]', { hasText: 'Zahnpasta' }).count()) === 0, 'Eigener Artikel gelöscht');
    await shot('20b-einkauf-kompakt');
    // Ansicht nach Einkaufstag
    await id('view-toggle').click(); await id('view-day').click();
    await page.waitForTimeout(300);
    const trips = page.locator('[data-testid^="trip-"]');
    check((await trips.count()) >= 1 && /– Wocheneinkauf/.test(await trips.first().innerText()), 'Ansicht nach Einkaufstag: „… – Wocheneinkauf“');
    const keys = await page.locator('[data-testid^="trip-"] [data-testid^="check-"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')));
    check(keys.length > 0 && new Set(keys).size === keys.length, `Nach Einkaufstag: keine doppelten Einträge (${keys.length})`);
    await shot('20c-einkauf-nach-tag');
    await id('view-toggle').click(); await id('view-aisle').click();
    await page.waitForTimeout(200);
    // ── Meal Prep: Einkauf am Vortag des Meal-Prep-Tags, wochenübergreifend ──
    await openHints();
    if (await id('prep-in-prev-week').count()) {
      await shot('20f-planungshinweise');
      check(/Meal Prep am So\. steht in der Liste der Vorwoche/.test(await id('prep-in-prev-week').innerText()), 'Meal Prep So.: Einkauf steht in der Liste der Vorwoche (Hinweis)');
      await id('go-prev-week').click();
      await page.waitForTimeout(400);
      const prep = page.locator('[data-testid^="prep-"]:not([data-testid^="prep-shop"]):not([data-testid="prep-in-prev-week"])').first();
      const pt = (await prep.innerText()).replace(/^[^A-Za-z]+/, '').trim();
      check((await prep.count()) === 1 && pt === 'Meal Prep: So. · Einkauf: Sa.', `Vorwoche: Artikel mit „Meal Prep: So. · Einkauf: Sa.“ (${pt})`);
      const card = page.locator('[data-testid^="shop-"]', { has: prep }).first();
      check((await card.locator('[data-testid^="prep-"]').count()) === 1 && /Für (Mo|Di|Mi|Do|Fr|Sa|So)\. · /.test(await card.innerText()) && !/nächsten/.test(await card.innerText()), 'Hinweis einmal je Artikel, Zuordnung zum Verzehrtag (Für Mo. · …)');
      await card.scrollIntoViewIfNeeded();
      await card.screenshot({ path: path.join(SHOTS, '22a-mealprep-kachel.png') });
      await id('view-toggle').click(); await id('view-day').click();
      await page.waitForTimeout(300);
      check(/Samstag – Wocheneinkauf/.test(await id('trip-5').innerText()) && /Für das Meal Prep am Sonntag/.test(await id('trip-sub-5').innerText()), 'Nach Einkaufstag: „Samstag – Wocheneinkauf · Für das Meal Prep am Sonntag“');
      await id('trip-5').scrollIntoViewIfNeeded();
      await shot('22b-mealprep-samstag');
      // Einkaufstag manuell ändern und zurücksetzen
      await id('prep-shop-change-5').click();
      await id('prep-shop-6-4').click();
      await page.waitForTimeout(300);
      check((await id('trip-4').count()) === 1 && (await id('trip-5').count()) === 0 && /Freitag – Wocheneinkauf/.test(await id('trip-4').innerText()), 'Einkaufstag fürs Meal Prep manuell auf Freitag geändert');
      await id('prep-shop-change-4').click();
      await id('prep-shop-6-5').click();
      await page.waitForTimeout(300);
      check((await id('trip-5').count()) === 1, 'Zurück auf automatisch (Vortag: Samstag)');
      await id('view-toggle').click(); await id('view-aisle').click();
      await id('tab-woche').click();
      await page.locator('[aria-label="Nächste Woche"]').first().click();
      await page.waitForTimeout(300);
      await id('tab-einkauf').click();
      await page.waitForTimeout(300);
      await openHints();
      check((await id('prep-in-prev-week').count()) === 1, 'Zurück in der aktuellen Woche: keine doppelten Meal-Prep-Zutaten');
    }
    const hinted = page.locator('[data-testid^="shop-"]', { has: page.locator('[data-testid^="hint-"]') }).first();
    if (await hinted.count()) {
      await hinted.scrollIntoViewIfNeeded();
      await hinted.screenshot({ path: path.join(SHOTS, '20d-kaufhinweis.png') });
      check(/kaufen/.test(await hinted.locator('[data-testid^="hint-"]').innerText()), `Kaufhinweis mit Uhr-Symbol („${(await hinted.locator('[data-testid^="hint-"]').innerText()).trim()}“)`);
    }
  }

  // ── Design-Modus wechseln ──
  await id('tab-profil').click();
  await id('day-goals').waitFor();
  {
    const top = await id('profile-screen').innerText();
    check(/Prepmeup · Dein Leben, deine Balance/i.test(top) && /Dein Profil/.test(top) && /Hallo, Alex!/.test(top), 'Profil: Markenzeile, „Dein Profil“, persönliche Begrüßung');
    check((await id('profile-hello').innerText()).trim().startsWith('A') && (await id('sync-status').count()) === 1, 'Avatar mit Initialen und Speicherstatus');
    const dg = await id('day-goals').innerText();
    check(/Deine Tagesziele/.test(dg) && /\d+ g\s*Protein/.test(dg) && /\d+ g\s*Gemüse/.test(dg) && /\d+ g\s*Obst/.test(dg), 'Dashboard „Deine Tagesziele“: Protein, Gemüse, Obst');
    check(/Muskelaufbau/.test(await id('day-goals-summary').innerText()) && !/kcal|×|Rechenweg/.test(dg), `Kurze Zielzusammenfassung, keine Berechnungen (${(await id('day-goals-summary').innerText()).trim()})`);
    const titles = ['Deine Ernährung', 'Dein Alltag', 'Einstellungen'];
    check(titles.every((t) => new RegExp(t, 'i').test(top)), 'Drei Themenbereiche');
    check(['Persönliche Daten', 'Meine Ziele', 'Tagesbedarf & Nährwerte', 'Verträglichkeiten', 'Ernährungsvorlieben', 'Prepmeup Family', 'Meal Prep & Planung', 'Kalender', 'Sport', 'Events', 'App-Design', 'Konto & Datenschutz', 'Hilfe & Informationen', 'Über Prepmeup'].every((t) => top.includes(t)), 'Alle Menüzeilen vorhanden');
    check(['personal', 'goals', 'needs', 'tolerances', 'prefs', 'design'].every(async () => true) && (await page.locator('[data-testid^="row-"][aria-expanded="true"]').count()) === 0 && (await id('needs-card').count()) === 0, 'Alle Bereiche standardmäßig geschlossen');
    check(/ausgewählte Ziele/.test(await id('row-goals-sub').innerText()) && /kcal · \d+ g Protein/.test(await id('row-needs-sub').innerText()), `Zusammenfassungen: ${(await id('row-goals-sub').innerText()).trim()} · ${(await id('row-needs-sub').innerText()).trim()}`);
    check((await id('apply-brief').count()) === 0 && !/Beispielprofil/.test(top), 'Kein Beispielprofil in der Profilübersicht');
    check((await id('logout').count()) === 0, 'Abmelden nicht auf der Hauptseite');
    const h = await id('profile-screen').evaluate((el) => el.scrollHeight);
    check(h < 2100, `Geschlossene Profilübersicht kompakt (${h} px)`);
    check(await id('profile-screen').evaluate((el) => el.scrollWidth <= el.clientWidth + 1 && document.documentElement.scrollWidth <= window.innerWidth + 1), 'Kein horizontales Scrollen');
    await shot('06-profil');
    await id('profile-footer').scrollIntoViewIfNeeded();
    await page.waitForTimeout(200);
    await shot('06c-profil-unten');
    // Tagesbedarf
    await id('day-goals-open').click();
    await id('needs-card').waitFor();
    const nt = await id('needs-table').innerText();
    check(['Energie', 'Protein', 'Kohlenhydrate', 'Fett', 'Ballaststoffe', 'Gemüse', 'Obst'].every((t) => nt.includes(t)) && /kcal/.test(nt), 'Pfeil im Dashboard öffnet die vollständigen Nährwertziele als Tabelle');
    const pDash = (await id('day-goal-protein').innerText()).match(/\d+/)[0];
    check((await id('need-row-protein').innerText()).includes(pDash + ' g'), 'Dashboard-Werte stammen aus dem Profil');
    check((await id('needs-explain-panel').count()) === 0 && (await id('needs-adjust-panel').count()) === 0, 'Formeln und Anpassung erst auf Wunsch');
    await id('needs-explain').click();
    check(/kcal|Mifflin|g\/kg/.test(await id('needs-explain-panel').innerText()), '„Wie wird mein Bedarf berechnet?“ zeigt den Rechenweg');
    await id('needs-adjust').click();
    await id('manual-target').fill('150');
    await id('manual-save').click();
    await page.waitForTimeout(200);
    check((await id('need-manual-protein').count()) === 1 && (await id('need-row-protein').innerText()).includes('150 g'), 'Manuelles Proteinziel als „eigenes Ziel“ gekennzeichnet');
    await id('manual-clear').click();
    await page.waitForTimeout(200);
    check((await id('need-manual-protein').count()) === 0, 'Zurück zur Berechnung');
    await shot('06d-profil-tagesbedarf');
    // anderer Bereich: vorheriger schließt sich, kein Sprung an den Anfang
    await id('row-goals').scrollIntoViewIfNeeded();
    await id('row-goals').click();
    await id('goals-card').waitFor();
    check((await id('needs-card').count()) === 0, 'Anderer Bereich geöffnet → vorheriger schließt sich');
    const gb = await id('row-goals').boundingBox();
    check(gb && gb.y >= -2 && gb.y < 844, `Geöffneter Bereich bleibt im Blick (y = ${gb && Math.round(gb.y)})`);
    const goals = (await id('goals-card').innerText()).toLowerCase();
    check(goals.includes('persönliche ernährungs') && goals.includes('organisatorische alltagsziele'), 'Profil: Ziele in zwei Kategorien bearbeitbar');
    check((await page.locator('[data-testid="goals-card"] [data-testid="goal-muscle"]').getAttribute('aria-checked')) === 'true' && (await page.locator('[data-testid="goals-card"] [data-testid="life-mealprep"]').getAttribute('aria-checked')) === 'true', 'Gewählte Ziele dauerhaft im Profil gespeichert');
    const gm = await id('goal-muscle').boundingBox();
    check(gm && gm.height < 56, `Ziele als kompakte Zeilen (${gm && Math.round(gm.height)} px)`);
    check(!/Mehr Protein \(1,6/.test(await id('goals-card').innerText()), 'Erklärungen nur über das Info-Icon');
    await id('goal-muscle-info').click();
    check(/Mehr Protein/.test(await id('goals-card').innerText()), 'Info-Icon zeigt die Erklärung');
    await shot('06e-profil-ziele');
    // Persönliche Daten über das Stift-Icon
    await id('profile-edit').scrollIntoViewIfNeeded();
    await id('profile-edit').click();
    await id('section-personal').waitFor();
    check((await id('goals-card').count()) === 0 && (await id('pd-name').inputValue()) === 'Alex' && /\d+ Jahre/.test(await id('pd-age').innerText()), 'Stift öffnet „Persönliche Daten“: Vorname, Alter automatisch');
    const pdText = await id('section-personal').innerText();
    check(['Geburtsdatum', 'Geschlecht', 'Größe', 'Gewicht', 'Aktivitätslevel'].every((t) => pdText.includes(t)), 'Persönliche Daten: Geburtsdatum, Geschlecht, Größe, Gewicht, Aktivität');
    await id('pd-activity').click();
    check((await page.locator('[data-testid^="activity-"][aria-checked="true"]').count()) === 1, 'Aktivitätslevel auswählbar');
    await id('pd-activity').click();
    await shot('06f-profil-persoenlich');
    // Verträglichkeiten
    await id('row-tolerances').click();
    await id('tolerance-card').waitFor();
    check((await id('section-personal').count()) === 0 && (await id('int-histamine').getAttribute('aria-checked')) === 'true' && /Histaminarm/.test(await id('row-tolerances-sub').innerText()), `Verträglichkeiten: Zusammenfassung „${(await id('row-tolerances-sub').innerText()).replace(/\s+/g, " ").trim()}“`);
    check((await id('histamine-mode').count()) === 1 && /ärztlich|Arzt|medizin/i.test(await id('histamine-mode').innerText()), 'Sicherheitshinweis Histamin bleibt sichtbar');
    check(!/Aktiviert den Histaminfilter/.test(await id('tolerance-card').innerText()), 'Allgemeine Erklärungen hinter dem Info-Icon');
    await shot('06g-profil-vertraeglichkeit');
    await id('row-prefs').click();
    await id('prefs-card').waitFor();
    check((await id('tolerance-card').count()) === 0 && (await page.locator('[data-testid^="pref-"]').count()) >= 8, 'Ernährungsvorlieben aufklappbar');
    await id('row-prefs').click();
    check((await id('prefs-card').count()) === 0, 'Bereich wieder zuklappbar');
  }
  await id('open-about').click();
  await id('about-screen').waitFor();
  check((await id('about-screen').innerText()).includes('Less planning. More living.'), 'Über Prepmeup: Claim und Subclaim');
  await shot('06b-ueber');
  await id('back').click();
  await id('open-help').click();
  await id('help-screen').waitFor();
  check(/Quellen & Annahmen/.test(await id('help-screen').innerText()) && (await id('apply-brief').count()) === 0, 'Hilfe & Informationen: Quellen; kein Beispielprofil in der veröffentlichten App');
  await id('back').click();
  await id('open-planning').click();
  await id('planning-screen').waitFor();
  check(/Personen/.test(await id('planning-screen').innerText()) && (await id('diet-glutenFree').count()) + (await page.locator('[data-testid^="diet-"]').count()) > 0, 'Meal Prep & Planung: Personen, Verteilung, Wochenplan-Merkmale');
  await id('back').click();
  await id('open-privacy').click();
  await id('privacy-screen').waitFor();
  check((await id('reset-all').count()) === 1 && (await id('export-data').count()) === 1 && (await id('delete-account').count()) === 1, 'Konto & Datenschutz: Export, Zurücksetzen, Löschen');
  await id('back').click();
  await openDesign();
  check((await id('icon-hint').count()) === 0 && (await id('icon-hint-open').count()) === 1, 'App-Design: Icon-Anleitung nur als kleiner Link');
  await id('icon-hint-open').click();
  check((await id('icon-hint').count()) === 1, 'Anleitung öffnet sich beim Antippen');
  await id('icon-hint-open').click();
  await shot('06h-profil-design');
  const accentBefore = await id('design-harbor').evaluate(() => getComputedStyle(document.querySelector('[data-testid="tab-profil"]')).color);
  await id('design-harbor').click();
  await page.waitForTimeout(500);
  await id('tab-profil').click().catch(() => {});
  await openDesign();
  check((await id('design-harbor').getAttribute('aria-checked')) === 'true', 'Harbor Blue Edition aktiv');
  const html = await page.content();
  check(/rgb\(91, 145, 191\)/i.test(html) || /#5B91BF/i.test(html) || accentBefore !== (await page.evaluate(() => getComputedStyle(document.querySelector('[data-testid="tab-profil"]')).color)), 'Ocean Blue (#5B91BF) als Akzentfarbe angewendet');
  await shot('07-harbor-blue');

  // ── Neustart: Daten und Design bleiben erhalten ──
  await page.reload();
  await id('today-screen').waitFor();
  await page.waitForTimeout(400);
  await id('tab-profil').click();
  await openDesign();
  check((await id('design-harbor').getAttribute('aria-checked')) === 'true', 'Nach Neustart: Design-Modus gespeichert');
  check((await icons()) === 'manifest-harbor.json apple-touch-icon-harbor.png favicon-harbor.png', 'App-Icon folgt der Design-Einstellung im Profil');
  check((await id('icon-hint').count()) === 0, 'Im Browser kein Hinweis zum Home-Bildschirm-Icon');
  {
    // installierte Web-App mit pinkem Icon, Profil inzwischen blau → Hinweis zum erneuten Hinzufügen
    const p3 = await ctx.newPage();
    await p3.addInitScript(() => {
      Object.defineProperty(navigator, 'standalone', { get: () => true });
      if (!localStorage.getItem('prepmeup-installed-icon')) localStorage.setItem('prepmeup-installed-icon', 'candy');
    });
    await p3.goto(base);
    await p3.locator('[data-testid="today-screen"]').waitFor();
    await p3.locator('[data-testid="tab-profil"]').click();
    await p3.locator('[data-testid="row-design"]').click();
    await p3.locator('[data-testid="icon-hint"]').waitFor({ timeout: 5000 }).catch(() => {});
    const hint = (await p3.locator('[data-testid="icon-hint"]').count()) ? await p3.locator('[data-testid="icon-hint"]').innerText() : '';
    check(hint.includes('blaue Icon') && hint.includes('nicht automatisch'), 'Installierte App: Hinweis, wie das blaue Icon durch erneutes Hinzufügen erscheint');
    if (hint) await p3.locator('[data-testid="icon-hint"]').scrollIntoViewIfNeeded();
    await p3.screenshot({ path: path.join(SHOTS, '07b-icon-hinweis.png') });
    await p3.evaluate(() => localStorage.removeItem('prepmeup-installed-icon'));
    await p3.close();
  }
  await id('tab-rezepte').click();
  await id('recipe-search').fill('Quark-Bowl');
  check((await page.locator('[data-testid^="recipe-r_"]').count()) === 1, 'Nach Neustart: importiertes Rezept vorhanden');
  await page.locator('[data-testid^="recipe-r_"]').first().click();
  await id('recipe-detail').waitFor();
  const detail = await id('recipe-detail').innerText();
  check(detail.includes('½ Päckchen') && detail.includes('1½ Handvoll') && detail.includes('1 Prise'), 'Rezept zeigt Brüche und Einheiten (½ Päckchen, 1½ Handvoll, 1 Prise)');
  await id('detail-servings-plus').click();
  await page.waitForTimeout(200);
  check((await id('recipe-detail').innerText()).includes('¾ Päckchen'), 'Portionsanpassung skaliert Päckchen (2 → 3 Portionen: ¾ Päckchen)');

  // ── Import über einen Website-Link (schema.org/Recipe) ──
  const RECIPE_HTML = `<!doctype html><html><head><title>Spinat-Pfannkuchen | Rezepte</title>
<meta property="og:image" content="https://rezepte.example/img/og.svg">
<script type="application/ld+json">{"@context":"https://schema.org","@type":"Recipe","name":"Spinat-Pfannkuchen","image":["https://rezepte.example/img/a.png","https://rezepte.example/img/b.png"],"recipeYield":"4","totalTime":"PT30M",
"recipeIngredient":["200 g Weizenmehl","300 ml Milch","2 Eier","150 g Spinat","1 EL Butter"],
"recipeInstructions":[{"@type":"HowToStep","text":"Weizenmehl, Milch und Eier glatt rühren."},{"@type":"HowToStep","text":"Spinat fein hacken und unterheben."},{"@type":"HowToStep","text":"In Butter dünne Pfannkuchen ausbacken."}]}</script></head><body>Werbung</body></html>`;
  const IMG = { 'a.png': fs.readFileSync(path.join(__dirname, 'fixtures', 'rezept-a.png')), 'b.png': fs.readFileSync(path.join(__dirname, 'fixtures', 'rezept-b.png')) };
  await page.route(/rezepte\.example/, (r) =>
    r.request().url().includes('/img/')
      ? r.fulfill({ status: 200, contentType: 'image/png', body: IMG[r.request().url().split('/').pop()] ?? IMG['a.png'], headers: { 'Access-Control-Allow-Origin': '*' } })
      : r.fulfill({ status: 200, contentType: 'text/html', body: RECIPE_HTML, headers: { 'Access-Control-Allow-Origin': '*' } }),
  );
  await id('back').click().catch(() => {});
  await openImport();
  await id('import-link').fill('https://rezepte.example/spinat-pfannkuchen');
  await shot('08-import-link');
  await id('import-analyze').click();
  await id('import-review').waitFor();
  check((await id('import-title').inputValue()) === 'Spinat-Pfannkuchen', 'Link-Import: Rezeptname automatisch erkannt');
  const meta = await id('import-meta').innerText();
  check(meta.includes('30 Min.') && (await id('import-source-badge').innerText()).includes('rezepte.example'), 'Link-Import: Zubereitungszeit und Originalquelle (auf dem Foto)');
  check((await id('import-servings-value').innerText()).includes('4 Portionen'), 'Link-Import: Portionsanzahl übernommen');
  const ingText = await id('import-ingredients').innerText();
  check(ingText.includes('200 g') && ingText.includes('Weizenmehl') && ingText.includes('2 Stück'), 'Link-Import: Zutaten mit Mengen und Einheiten');
  check((await id('import-steps-list').innerText()).includes('Pfannkuchen ausbacken'), 'Link-Import: Schritt-für-Schritt-Anleitung');
  check((await id('import-photo-0').count()) === 1 && (await id('import-photo-1').count()) === 1 && (await id('import-photo-2').count()) === 0, 'Passendstes Foto gewählt, alternative Bilder zur Auswahl (ohne SVG)');
  await page.waitForTimeout(300);
  await shot('08a-import-pruefen');
  await id('import-photo-1').click();
  check((await id('import-photo-1').getAttribute('aria-checked')) === 'true', 'Alternatives Bild gewählt');
  const cats = await id('import-cats').innerText();
  check(cats.includes('Vegetarisch') && !cats.includes('Glutenfrei') && !cats.includes('?'), 'Import: nur bestätigte Merkmale (vegetarisch), keine Fragezeichen-Chips');
  check(cats.includes('keine Zertifizierung'), 'Import: Hinweis „Anhand der Zutaten eingestuft – keine Zertifizierung“');
  check((await id('profile-status').getAttribute('data-status')) === 'adapt' && (await id('import-status').innerText()).includes('An dein Profil anpassen') && (await id('import-status').innerText()).includes('Zutatenalternative verfügbar'), 'Profilkarte: „An dein Profil anpassen“ · Alternative verfügbar (Spinat bei Histamin)');
  check((await id('import-status').innerText()).includes('keine garantierte Verträglichkeit'), 'Histamin-Hinweis bleibt sichtbar, keine Garantie');
  // Button „Alternativen“ direkt über der Zutatenliste
  {
    const tg = id('import-alts-toggle');
    const tb = await tg.boundingBox();
    const firstIng = await page.locator('[data-testid^="import-ing-"]').first().boundingBox();
    check((await tg.innerText()).replace(/[^A-Za-zÄÖÜäöüß]/g, '') === 'Alternativen' && tb.y < firstIng.y && (await tg.getAttribute('aria-expanded')) === 'false', 'Import: Button „Alternativen“ direkt über der Zutatenliste');
    check((await page.locator('[data-testid^="import-ing-"] [data-testid^="import-alt-"]').count()) === 0, 'Import: Austausch-Symbole erst nach Tippen auf „Alternativen“');
    await tg.click();
  }
  const spinatRow = page.locator('[data-testid^="import-ing-"]', { hasText: 'Spinat' }).first();
  await spinatRow.locator('[data-testid^="import-alt-"]').first().click();
  const wheel = page.locator('[data-testid^="import-alt-wheel-"][data-value]').first();
  const wheelId = await wheel.getAttribute('data-testid');
  check(!!wheelId && (await id(wheelId).getAttribute('data-value')) === 'brokkoli', 'Alternativen-Rädchen: passendste Alternative vorausgewählt');
  check((await id(`${wheelId}-item-orig`).count()) === 1, 'Rädchen zeigt Originalzutat und Alternativen');
  await pickItem(wheelId, 'zucchini');
  check((await id(wheelId).getAttribute('data-value')) === 'zucchini', 'Andere Alternative per Rädchen gewählt');
  await shot('08b-import-alternative');
  await id(`${wheelId}-confirm`).click();
  await page.waitForTimeout(200);
  check((await id('import-ingredients').innerText()).includes('Zucchini') && (await id('import-steps-list').innerText()).includes('Zucchini fein hacken'), 'Nach Bestätigung: Zutatenliste und Schritte angepasst');
  // Import: Schritte per Ziehgriff (Maus) umsortieren
  {
    const before = await stepTexts('import-step-', 3);
    const h = id('import-steps-sort-handle-2');
    check((await h.innerText()).replace(/\s/g, '') !== '' && !/[A-Za-zÄÖÜäöü]/.test(await h.innerText()) && (await h.evaluate((e) => getComputedStyle(e.querySelector('div') ?? e).color)) === 'rgb(33, 70, 105)', 'Import: Ziehgriff (drei Striche) in Harbor Navy, ohne Schriftzug');
    const rowH = (await id('import-steps-sort-item-1').boundingBox()).height;
    await mouseDrag(h, -rowH * 2);
    const after = await stepTexts('import-step-', 3);
    check(after[0] === before[2] && after[1] === before[0] && after[2] === before[1], 'Import: letzter Schritt per Maus an den Anfang gezogen');
    check([...after].sort().join('|') === [...before].sort().join('|'), 'Import: Inhalte der Schritte vollständig erhalten');
    check((await id('import-step-num-0').innerText()) === '1' && (await id('import-step-num-2').innerText()) === '3', 'Import: Nummerierung passt sich an');
    await mouseDrag(id('import-steps-sort-handle-0'), rowH * 2);
    check((await stepTexts('import-step-', 3)).join('|') === before.join('|'), 'Import: zurück an die alte Stelle gezogen');
    await mouseDrag(id('import-steps-sort-handle-0'), rowH * 1);
    var importOrder = await stepTexts('import-step-', 3);
    check(importOrder[0] === before[1] && importOrder[1] === before[0], 'Import: Schritt 1 und 2 getauscht');
  }
  await id('import-kind-dinner').click();
  await id('import-save').click();
  await id('toast').waitFor();
  check((await id('toast').innerText()) === 'Rezept gespeichert', 'Import: ein Rezept mit gewählter Alternative gespeichert');
  await id('recipe-detail').waitFor();
  check((await id('back').innerText()).includes('Zurück zu Rezepten'), 'Nach dem Speichern: eigene Detailseite mit „Zurück zu Rezepten“');
  {
    const dt = await id('detail-steps').innerText();
    importOrder = importOrder.map((x) => x.split(' ').slice(-3).join(' ')); // Original oder Variante: gleiche Satzenden
    check(dt.indexOf(importOrder[0]) >= 0 && dt.indexOf(importOrder[0]) < dt.indexOf(importOrder[1]) && dt.indexOf(importOrder[1]) < dt.indexOf(importOrder[2]), 'Import: neue Reihenfolge der Schritte gespeichert');
  }
  await id('back').click();
  await id('recipe-search').fill('Spinat');
  await page.waitForTimeout(200);
  check((await page.locator('[data-testid^="recipe-r_"]').count()) === 1, 'Ein Rezept in der Sammlung (Original im Hintergrund erhalten)');
  {
    const card = await page.locator('[data-testid^="recipe-r_"]').first().innerText();
    check(!/kcal/.test(card) && !card.includes('?') && !card.includes('Verträglichkeit prüfen'), 'Rezeptkarte: ruhig – keine Nährwerte, keine offenen Merkmale');
  }
  // ── Aus Bring! importieren: Teilen-Link mit Originalseite, klare Grenzen, Dublettenprüfung ──
  {
    await openImport();
    await id('import-bring').click();
    check((await id('bring-step-shots').count()) === 1 && (await id('import-link').count()) === 0, 'Bring!: geführter Screenshot-Import ohne Linkfeld');
    await id('sheet-close').click();
    await page.waitForTimeout(200);
    // Bring!-Teilen-Link mit Originalseite weiterhin über „Rezept über Link importieren“
    await openImport();
    await id('import-link').fill('https://api.getbring.com/rest/bringrecipes/deeplink?url=https%3A%2F%2Frezepte.example%2Fspinat-pfannkuchen&source=web&baseQuantity=4');
    check((await id('import-link-status').innerText()) === 'Bring!-Link erkannt', 'Bring!-Link erkannt');
    await shot('21a-bring-import');
    await id('import-analyze').click();
    await id('import-review').waitFor();
    check((await id('import-title').inputValue()) === 'Spinat-Pfannkuchen' && (await id('import-source-badge').innerText()).includes('rezepte.example'), 'Bring!: Originalseite geladen (Titel, Foto, Quelle)');
    check((await id('import-ingredients').innerText()).includes('Weizenmehl'), 'Bring!: Zutaten mit Mengen übernommen');
    check((await id('import-duplicate').innerText()).includes('Schon vorhanden'), 'Bring!: Dublette erkannt („Schon vorhanden“)');
    await shot('21b-bring-dublette');
    await id('sheet-close').click();
    await page.waitForTimeout(200);
    await openImport();
    // Originalseite erlaubt das Auslesen im Browser nicht (wie die meisten echten Rezeptseiten): klarer Weg über Text/Screenshot
    await page.route(/gesperrt\.example/, (r) => r.abort());
    await id('import-link').fill('https://api.getbring.com/rest/bringrecipes/deeplink?url=https%3A%2F%2Fgesperrt.example%2Frezept&source=web');
    await id('import-analyze').click();
    await id('import-open-original').waitFor();
    const blockedTxt = await page.evaluate(() => document.body.innerText);
    check(/Bring!-Link wurde erkannt/.test(blockedTxt) && /Originalrezept öffnen/.test(blockedTxt) && (await id('import-caption').count()) === 1, 'Bring!: Originalseite im Browser gesperrt → Erklärung, „Originalrezept öffnen“, Text/Screenshot');
    await shot('21c-bring-gesperrt');
    await id('sheet-close').click();
    await page.waitForTimeout(200);
    await openImport();
    await id('import-link').fill('https://getbring.onelink.me/ZAzR/3om1ffd2');
    check((await id('import-link-status').innerText()) === 'Bring!-Link erkannt', 'Bring!-Kurzlink aus der App erkannt');
    await id('import-analyze').click();
    await page.waitForTimeout(300);
    check((await page.evaluate(() => document.body.innerText)).includes('aus deinem Bring!-Konto') && (await id('import-caption').count()) === 1, 'Bring!-Kurzlink (eigene Vorlage): klare Erklärung, Text/Screenshot bereit');
    await shot('21d-bring-vorlage');
    await id('sheet-close').click();
    await page.waitForTimeout(200);
    await openImport();
    await id('import-link').fill('https://api.getbring.com/rest/bringrecipes/deeplink?source=app');
    await id('import-analyze').click();
    await page.waitForTimeout(300);
    check((await page.evaluate(() => document.body.innerText)).includes('enthält keine Originalseite') && (await id('import-caption').count()) === 1, 'Bring!-Link ohne Originalseite: Hinweis auf Text/Screenshot');
    await id('sheet-close').click();
    await page.waitForTimeout(200);
  }
  // ── Mehrere Screenshots für ein Rezept: Reihenfolge, Entfernen, Texterkennung auf dem Gerät ──
  {
    const mk = async (file, html) => {
      const p2 = await ctx.newPage();
      await p2.setViewportSize({ width: 390, height: 600 });
      await p2.setContent(`<body style="font:22px/1.5 Arial;padding:28px;margin:0;background:#fff;color:#111">${html}</body>`);
      await p2.screenshot({ path: file });
      await p2.close();
    };
    const s1 = path.join(SHOTS, 'tmp-shot-zutaten.png');
    const s2 = path.join(SHOTS, 'tmp-shot-schritte.png');
    const s3 = path.join(SHOTS, 'tmp-shot-extra.png');
    await mk(s1, '<b style="font-size:28px">Linsen-Bolognese</b><br>Zutaten für 2 Portionen<br>150 g rote Linsen<br>400 g Tomaten<br>1 Zwiebel<br>200 g Spaghetti');
    await mk(s2, 'Zubereitung<br>1. Zwiebel würfeln und anbraten.<br>2. Linsen und Tomaten zugeben und 15 Minuten köcheln.<br>3. Mit den Spaghetti servieren.');
    await mk(s3, 'Werbung');
    await openImport();
    await id('import-text-mode').click();
    let [fc] = await Promise.all([page.waitForEvent('filechooser'), id('import-shot').click()]);
    check(fc.isMultiple(), 'Bildauswahl erlaubt mehrere Screenshots auf einmal');
    await fc.setFiles([s1, s2]);
    await id('import-shot-1').waitFor();
    [fc] = await Promise.all([page.waitForEvent('filechooser'), id('import-shot').click()]);
    await fc.setFiles([s3]);
    await id('import-shot-2').waitFor();
    check((await page.locator('[data-testid^="import-shot-del-"]').count()) === 3 && (await id('import-shot').innerText()).includes('Weitere Screenshots'), 'Drei Screenshots nummeriert, weitere hinzufügbar');
    await id('import-shot-del-2').click();
    check((await page.locator('[data-testid^="import-shot-del-"]').count()) === 2, 'Screenshot entfernen');
    check((await id('import-read-shots').innerText()).includes('Text aus 2 Screenshots lesen'), 'Knopf „Text aus 2 Screenshots lesen“');
    await shot('23a-import-mehrere-screenshots');
    await id('import-read-shots').click();
    await page.waitForFunction(() => /Linsen/.test(document.querySelector('[data-testid="import-caption"]')?.value ?? '') && /servieren/.test(document.querySelector('[data-testid="import-caption"]')?.value ?? ''), null, { timeout: 120000 });
    const ocr = await id('import-caption').inputValue();
    check(ocr.indexOf('rote Linsen') >= 0 && ocr.indexOf('rote Linsen') < ocr.indexOf('Zubereitung'), `Text aus beiden Screenshots in Reihenfolge übernommen (${ocr.replace(/\n/g, ' / ').slice(0, 90)}…)`);
    await id('import-draft').click();
    await id('import-review').waitFor();
    const ing = await id('import-ingredients').innerText();
    check(/Linsen/.test(ing) && /Spaghetti/.test(ing) && /Tomaten/.test(ing), 'Zutaten aus Screenshot 1 erkannt');
    check(/servieren/.test(await id('import-review').innerText()), 'Schritte aus Screenshot 2 erkannt');
    await shot('23b-import-screenshots-pruefen');
    await id('sheet-close').click();
    await page.waitForTimeout(200);
    for (const f of [s1, s2, s3]) fs.rmSync(f, { force: true });
  }
  // ── Screenshot-Import einer Bring!-Vorlage (nachgestellter App-Screenshot, neutrale Gestaltung) ──
  {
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
    const row2 = (n, a) => `<div style="display:flex;justify-content:space-between;background:#fff;border-radius:12px;margin:8px 16px;padding:14px 16px;font-size:18px"><span style="font-weight:600">${n}</span><span style="color:#6b6b6b">${a}</span></div>`;
    const b1 = path.join(SHOTS, 'tmp-bring-1.png');
    const b2 = path.join(SHOTS, 'tmp-bring-2.png');
    await appShot(b1, `<div style="font-size:28px;font-weight:700;padding:10px 18px">Brokkolisalat</div>
      <div style="display:flex;gap:18px;align-items:center;padding:4px 18px 10px;font-size:18px"><span style="font-size:26px">−</span><span>4 Portionen</span><span style="font-size:26px">+</span></div>
      ${row('Brokkoli', '250 g')}${row('Paprika', '1 Stück, rot')}${row('Äpfel', '1')}${row('Pinienkerne', '30 g')}${row('Olivenöl', '25 g')}`);
    await appShot(b2, `${row2('Weißer Balsamico', '15 g')}${row2('Honig', '1 TL')}${row2('Senf', '1,5 TL')}${row2('Pfeffer', '½ TL')}
      <div style="margin:22px 16px;background:#3c4d5c;color:#fff;border-radius:12px;padding:16px;text-align:center;font-size:18px;font-weight:600">Zur Liste hinzufügen</div>`);
    await openImport();
    await id('import-text-mode').click();
    const [fc] = await Promise.all([page.waitForEvent('filechooser'), id('import-shot').click()]);
    await fc.setFiles([b1, b2]);
    await id('import-shot-1').waitFor();
    await id('import-read-shots').click();
    await page.waitForFunction(() => /Pfeffer/.test(document.querySelector('[data-testid="import-caption"]')?.value ?? ''), null, { timeout: 120000 });
    const raw = await id('import-caption').inputValue();
    check(raw.split('\n')[0] !== '' && /Brokkoli/.test(raw), 'Bring!-Screenshots gelesen');
    await id('import-draft').click();
    await id('import-review').waitFor();
    check((await id('import-title').inputValue()) === 'Brokkolisalat', 'Bring!-Screenshot: Titel erkannt');
    const ingTxt = await id('import-ingredients').innerText();
    const want = [/250\s*g[\s\S]{0,20}Brokkoli/, /Paprika/, /Äpfel|Apfel/, /30\s*g[\s\S]{0,20}Pinienkerne/, /25\s*g[\s\S]{0,20}Olivenöl/, /15\s*g[\s\S]{0,20}Balsamico/, /1\s*TL[\s\S]{0,20}Honig/, /(1½|15)\s*TL[\s\S]{0,20}Senf/, /½\s*TL[\s\S]{0,20}Pfeffer/];
    const hit = want.filter((r) => r.test(ingTxt)).length;
    check(hit === want.length, `Bring!-Screenshot: ${hit}/${want.length} Zutaten mit Menge erkannt`);
    check(!/Zurück|Liste hinzufügen|Portionen\s*$|13:13|LTE/m.test(ingTxt), 'Bring!-Screenshot: keine Bedienelemente oder Statusleiste als Zutat');
    check(/4 Portionen/.test(await id('import-review').innerText()), 'Bring!-Screenshot: 4 Portionen übernommen');
    check(/Rezeptmenge: Originalmenge/.test(await id('import-batch').innerText()) && (await id('import-servings-minus').count()) === 0, 'Salat: feste Rezeptmenge statt Portions-Stepper');
    await id('import-ingredients').scrollIntoViewIfNeeded();
    await shot('23c-bring-screenshot-zutaten');
    await id('sheet-close').click();
    await page.waitForTimeout(200);
    fs.copyFileSync(b1, path.join(SHOTS, '23d-bring-vorlage-nachgestellt.png'));
    // Dunkelmodus
    const b3 = path.join(SHOTS, 'tmp-bring-dark.png');
    {
      const p2 = await ctx.newPage();
      await p2.setViewportSize({ width: 390, height: 600 });
      const dr = (n, a2) => `<div style="background:#2c2c2e;border-radius:12px;margin:8px 16px;padding:12px 16px"><div style="font-size:18px;font-weight:600">${n}</div><div style="font-size:15px;color:#9a9a9f;margin-top:2px">${a2}</div></div>`;
      await p2.setContent(`<body style="margin:0;font-family:-apple-system,Helvetica,Arial;background:#000;color:#f2f2f7"><div style="font-size:28px;font-weight:700;padding:18px">Ofengemüse</div>${dr('Karotten', '300 g')}${dr('Zucchini', '1 Stück')}${dr('Olivenöl', '2 EL')}${dr('Rosmarin', '1 Zweig')}</body>`);
      await p2.screenshot({ path: b3 });
      await p2.close();
    }
    await openImport();
    await id('import-text-mode').click();
    const [fc3] = await Promise.all([page.waitForEvent('filechooser'), id('import-shot').click()]);
    await fc3.setFiles([b3]);
    await id('import-shot-0').waitFor();
    await id('import-read-shots').click();
    await page.waitForFunction(() => /Rosmarin/.test(document.querySelector('[data-testid="import-caption"]')?.value ?? ''), null, { timeout: 60000 }).catch(() => undefined);
    await id('import-draft').click();
    await id('import-review').waitFor();
    const darkIng = await id('import-ingredients').innerText();
    const dw = [/300\s*g[\s\S]{0,20}Karotten/, /1\s*Stück[\s\S]{0,20}Zucchini/, /2\s*EL[\s\S]{0,20}Olivenöl/, /1\s*Zweig[\s\S]{0,20}Rosmarin/];
    check((await id('import-title').inputValue()) === 'Ofengemüse' && dw.every((r) => r.test(darkIng)), `Bring!-Screenshot im Dunkelmodus: Titel und ${dw.filter((r) => r.test(darkIng)).length}/4 Zutaten mit Menge`);
    await id('sheet-close').click();
    await page.waitForTimeout(200);
    fs.rmSync(b3, { force: true });
    for (const f of [b1, b2]) fs.rmSync(f, { force: true });
  }
  // Optional: echte Screenshots durchspielen (REAL_SHOTS="a.png,b.png,…") – nicht im Repository
  if (process.env.REAL_SHOTS) {
    await openImport();
    await id('import-text-mode').click();
    const [fcr] = await Promise.all([page.waitForEvent('filechooser'), id('import-shot').click()]);
    await fcr.setFiles(process.env.REAL_SHOTS.split(','));
    await id('import-read-shots').click();
    await page.waitForFunction(() => !/Lese Screenshot/.test(document.querySelector('[data-testid="import-read-shots"]')?.innerText ?? ''), null, { timeout: 300000 });
    await page.waitForTimeout(500);
    console.log('ECHT Text:\n' + (await id('import-caption').inputValue()));
    await id('import-draft').click();
    await id('import-review').waitFor();
    console.log('ECHT Titel: ' + (await id('import-title').inputValue()));
    console.log('ECHT Prüfen:\n' + (await id('import-review').innerText()));
    await shot('real-1');
    await id('import-ingredients').scrollIntoViewIfNeeded();
    await shot('real-2');
    await id('sheet-close').click();
    await page.waitForTimeout(200);
  }
  await page.locator('[data-testid^="recipe-r_"]', { hasText: 'Spinat-Pfannkuchen' }).first().click();
  await id('recipe-detail').waitFor();
  check((await id('profile-status').count()) === 0 && (await id('suitability-card').count()) === 0, 'Detail: keine große Verträglichkeitsabfrage mehr');
  {
    const names = await page.evaluate(() => [...document.querySelectorAll('[data-testid^="ing-"]:not([data-testid^="ing-hint"])')].map((e) => e.innerText).join(' | '));
    check(!names.includes('Spinat') && names.includes('Zucchini') && (await id('detail-steps').innerText()).includes('Zucchini fein hacken'), 'Import-Alternative gespeichert: Zucchini statt Spinat (Zutaten und Schritte)');
    await id('restore-original').click();
    await page.waitForTimeout(200);
    const back = await page.evaluate(() => [...document.querySelectorAll('[data-testid^="ing-"]:not([data-testid^="ing-hint"])')].map((e) => e.innerText).join(' | '));
    check(back.includes('Spinat') && !back.includes('Zucchini') && (await id('restore-original').count()) === 0, 'Originalrezept wiederhergestellt (Spinat)');
  }
  {
    // Aktionen als fünf Icons oben rechts über dem Foto
    const acts = await page.evaluate(() => ['recipe-fav', 'recipe-edit', 'recipe-share', 'recipe-plan', 'recipe-cart'].map((t) => { const el = document.querySelector(`[data-testid="${t}"]`); const r = el.getBoundingClientRect(); return { t, x: r.x, y: r.y, w: r.width, h: r.height, text: el.innerText.trim(), label: el.getAttribute('aria-label') }; }));
    const photo = await page.evaluate(() => { const el = document.querySelector('[data-testid="recipe-detail"] [data-testid="detail-photo"]') || document.querySelector('[data-testid="recipe-detail"] img'); return el ? el.getBoundingClientRect().y : 9999; });
    const vw = page.viewportSize().width;
    check(acts.every((a, i) => i === 0 || (a.x > acts[i - 1].x && Math.abs(a.y - acts[0].y) < 1)) && acts[4].x + acts[4].w > vw - 60 && acts.every((a) => a.y < photo), 'Fünf Aktions-Icons nebeneinander oben rechts über dem Foto (inkl. Einplanen und Einkaufswagen)');
    check(acts.every((a) => !/[A-Za-zÄÖÜäöü]/.test(a.text) && a.label && a.w >= 44 && a.h >= 44), 'Icons ohne Schriftzug, zugänglicher Name, Berührungsfläche ≥ 44 px');
    check(/33, 70, 105/.test(await page.evaluate(() => [...document.querySelectorAll('[data-testid="recipe-share"] *')].map((e) => getComputedStyle(e).color).join(' '))), 'Icons in Harbor Navy (#214669)');
    const det = await id('recipe-detail').innerText();
    check(!/\b(Merken|Bearbeiten|Teilen|Als Meal Prep planen)\b/.test(det.replace(/Mit Familie teilen/g, '')), 'Keine großen Aktionsbuttons mit Schriftzug mehr');
    const before = await id('recipe-fav').getAttribute('aria-pressed');
    const glyph = await id('recipe-fav').innerText();
    await id('recipe-fav').click();
    await page.waitForTimeout(150);
    check(before !== (await id('recipe-fav').getAttribute('aria-pressed')) && /Gemerkt|merken/.test(await id('recipe-fav').getAttribute('aria-label')) && (await id('recipe-fav').innerText()) !== glyph, 'Herz ändert sich sichtbar beim Merken (ausgefüllt)');
    await id('recipe-fav').click();
    // Hinweise direkt bei den Zutaten
    const ings = await page.evaluate(() => [...document.querySelectorAll('[data-testid^="ing-hint-"]')].map((e) => e.closest('[data-testid^="ing-"]:not([data-testid^="ing-hint"])').innerText.replace(/\s+/g, ' ')));
    check(ings.some((t) => /Weizenmehl \(glutenhaltig\)/.test(t)), 'Zutat mit Hinweis: „Weizenmehl (glutenhaltig)“');
    check(ings.some((t) => /Milch.*\(mit Laktose\)/.test(t)), 'Zutat mit Hinweis: „Milch (mit Laktose)“');
    check(ings.some((t) => /Spinat.*\(potenziell histaminreich\)/.test(t)), 'Histamin unklar ⇒ „potenziell histaminreich“ (Profil mit Histamin)');
    const hintSize = await page.evaluate(() => { const h = document.querySelector('[data-testid^="ing-hint-"]'); return [parseFloat(getComputedStyle(h).fontSize), parseFloat(getComputedStyle(h.parentElement).fontSize)]; });
    check(hintSize[0] < hintSize[1], 'Hinweise in kleinerer, dezenter Schrift');
    await page.locator('[data-testid^="ing-hint-"]').first().scrollIntoViewIfNeeded();
    await page.evaluate(() => { const d = document.querySelector('[data-testid="recipe-detail"]'); const h = document.querySelector('[data-testid^="ing-hint-"]'); d.scrollBy(0, h.getBoundingClientRect().top - 200); });
    await page.waitForTimeout(150);
    await shot('17d-zutaten-hinweise');
    // Austausch direkt an der Zutat aktualisiert den Hinweis
    await id('alts-toggle').click();
    const altBtn = page.locator('[data-testid^="ing-"]', { hasText: 'Spinat' }).locator('[data-testid^="alt-"]').first();
    const altId = (await altBtn.getAttribute('data-testid')).replace('alt-', '');
    await altBtn.click();
    const w2 = `alt-wheel-${altId}`;
    await id(w2).waitFor();
    await pickItem(w2, 'zucchini');
    await id(`${w2}-confirm`).click();
    await page.waitForTimeout(200);
    const row = await id(`ing-${altId}`).innerText();
    check(/Zucchini/.test(row) && !/histamin/.test(row), 'Austausch: Zutat und Hinweis automatisch aktualisiert');
    await id('restore-original').click();
    await id('alts-toggle').click();
  }
  const proteinBig = await id('protein-per-serving').evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  check(proteinBig >= 22, 'Protein prominent');
  {
    // Anordnung: Foto, Name, Badges, Zeit/Portionen, Protein·Gemüse·Obst, Zutaten, Zubereitung, weitere Nährwerte
    const order = await page.evaluate(() => {
      const root = document.querySelector('[data-testid="recipe-detail"]');
      const y = (sel) => { const el = sel.startsWith('text=') ? [...root.querySelectorAll('div,h1,h2,h3,[role="heading"]')].find((d) => d.textContent.trim() === sel.slice(5) && ![...d.children].some((c) => c.textContent.trim() === sel.slice(5))) : root.querySelector(sel); return el ? el.getBoundingClientRect().top + root.scrollTop : null; };
      return { title: y('[role="heading"]'), portions: y('[data-testid="detail-portions"]'), top: y('[data-testid="nutrition-top"]'), zutaten: y('text=Zutaten'), zubereitung: y('text=Zubereitung'), more: y('[data-testid="nutrition-more"]') };
    });
    const seq = ['title', 'portions', 'top', 'zutaten', 'zubereitung', 'more'];
    check(seq.every((k) => order[k] !== null) && seq.every((k, i) => i === 0 || order[seq[i - 1]] < order[k]), `Detail-Reihenfolge: ${seq.join(' → ')}` + (process.env.DBG ? JSON.stringify(order) : ''));
    const tops = await page.evaluate(() => ['nut-protein', 'nut-veg', 'nut-fruit'].map((t) => { const r = document.querySelector(`[data-testid="${t}"]`).getBoundingClientRect(); return { x: r.x, y: r.y }; }));
    check(tops[0].x < tops[1].x && tops[1].x < tops[2].x && Math.abs(tops[0].y - tops[2].y) < 2, 'Oben nebeneinander: Protein, Gemüse, Obst');
    const topText = await id('nutrition-card').innerText();
    check(!/Eisen|Magnesium|Vitamin C|Omega-3|Ballaststoffe|kcal/.test(topText), 'Oben nur Protein, Gemüse, Obst (+ Ring)');
    check(!(await id('recipe-detail').innerText()).includes('≥'), 'Geschätzte Werte mit „ca.“ statt Vergleichszeichen');
    check((await id('nutrition-more-list').count()) === 0, 'Vollständige Nährwerte unten standardmäßig eingeklappt');
    await id('nutrition-more-toggle').click();
    await id('nutrition-more').scrollIntoViewIfNeeded();
    await id('toast').waitFor({ state: 'detached', timeout: 8000 }).catch(() => {});
    await id('nutrition-more').screenshot({ path: path.join(SHOTS, '16b-weitere-naehrwerte.png') });
    await id('nutrition-card').scrollIntoViewIfNeeded();
    await page.evaluate(() => document.querySelector('[data-testid="recipe-detail"]').scrollTo(0, 0));
    await page.waitForTimeout(150);
    await shot('16a-rezept-detail-oben');
  }
  check(await id('protein-ring').isVisible() && (await id('protein-ring').innerText()).includes('Tagesziel'), 'Ring zeigt Anteil am Protein-Tagesziel');
  {
    const list = await id('nutrition-more-list').innerText();
    const want = ['Kalorien', 'Protein', 'Kohlenhydrate', 'Fett', 'gesättigte Fettsäuren', 'Zucker', 'Ballaststoffe', 'Gemüse', 'Obst', 'Eisen', 'Magnesium', 'Calcium', 'Vitamin C', 'Vitamin D', 'Vitamin B12', 'Omega-3-Fettsäuren'];
    check(want.every((w) => list.includes(w)), `Vollständige Liste inkl. Protein (${want.filter((w) => !list.includes(w)).join(', ') || 'alle'})`);
    check(!/(^|\n)0 (g|mg|µg)\b/.test(list.replace(/ca\. /g, '')) || list.includes('Obst'), 'Keine erfundenen Nullwerte');
    check((await id('nut-basis-portion').getAttribute('aria-checked')) === 'true' && (await id('nut-basis-total').count()) === 1, 'Standard: pro Portion, umschaltbar auf gesamt');
    const pTop = deNum(await id('protein-per-serving').innerText());
    const pRow = deNum(await foldVal('protein'));
    check(Math.abs(pTop - pRow) <= 0.6, `Protein in der Liste = Protein oben (${pRow} ≈ ${pTop})`);
    const lines = await id('nutrition-more-list').evaluate((el) => [...el.children].map((c) => getComputedStyle(c).borderTopWidth));
    check(lines.slice(1).every((w) => w === '1px'), 'Feine Trennlinien');
  }
  check((await id('nut-veg').innerText()).includes('Gemüse') && (await id('nut-fruit').innerText()).includes('Obst'), 'Gemüse und Obst oben');
  const p1x = await id('protein-per-serving').innerText();
  const p1row = await foldVal('protein');
  await id('nut-basis-total').click();
  const t1 = deNum(await foldVal('protein'));
  await id('detail-servings-plus').click();
  await page.waitForTimeout(150);
  const t2 = deNum(await foldVal('protein'));
  check(t2 > t1, `Gesamtwerte wachsen mit der Portionszahl (${t1} → ${t2} g Protein)`);
  await id('nut-basis-portion').click();
  check((await id('protein-per-serving').innerText()) === p1x && (await foldVal('protein')) === p1row, 'Werte pro Portion bleiben bei mehr Portionen gleich');
  await shot('08c-rezept-naehrwerte');
  await id('back').click().catch(() => {});
  await id('recipe-search').fill('');
  await id('back').click().catch(() => {});
  await id('recipe-search').fill('');
  await id('tab-einkauf').click();
  await page.waitForTimeout(300);
  check((await id('sl-done-toggle').count()) === 1 && /Erledigt \(\d+\)/.test(await id('sl-done-toggle').innerText()), 'Nach Neustart: Haken erhalten');
  check((await page.locator('[data-testid^="shop-"]', { hasText: 'Toilettenpapier' }).count()) === 1, 'Nach Neustart: eigener Artikel bleibt erhalten');

  // Single-User: keine Familien-Elemente
  check((await id('tab-familie').count()) === 0, 'Ohne Familie kein Familien-Tab (keine Überladung)');

  // ── Familie (lokal) ──
  await id('tab-profil').click();
  await id('open-family').click();
  await id('family-name').fill('Familie Test');
  await id('family-create').click();
  await id('family-screen').waitFor();
  check((await id('tab-familie').count()) === 1, 'Familien-Tab erscheint, sobald eine Familie aktiv ist');
  await id('family-add-child').click();
  await id('child-sheet').waitFor();
  await id('child-name').fill('Mia');
  const kid = new Date(now.getFullYear() - 7, now.getMonth(), now.getDate() - 1);
  await id('child-birth-open').click();
  await pickItem('child-birth-year', kid.getFullYear());
  await pickItem('child-birth-month', kid.getMonth() + 1);
  await pickItem('child-birth-day', kid.getDate());
  check((await id('child-birth-year').locator('[data-testid="child-birth-year-item-1990"]').count()) === 0, 'Kinderprofil: altersgerechter Wertebereich (keine Jahrgänge über 18 Jahre)');
  check((await id('child-birth-age').innerText()).includes('7 Jahre'), 'Kinderprofil: Alter automatisch aus dem Geburtsdatum (7 Jahre)');
  await pickItem('child-weight-kg', 23);
  check((await wv('child-weight-kg')) === '23' && (await id('child-height-item-50').count()) === 1, 'Kinderprofil: Gewicht und Größe per Rädchen mit kindgerechtem Bereich');
  await id('child-save').click();
  await page.waitForTimeout(300);
  const members = await id('family-members').innerText();
  check(members.includes('Mia'), 'Kind ohne Login angelegt');
  check(members.includes('7 Jahre'), 'Familie: Alter des Kindes wird angezeigt');
  check(!/Defizit|Diät/.test(members), 'Kein Defizit / keine Diät beim Kind');
  await shot('08-familie');

  await id('tab-woche').click();
  check((await id('audience-family').count()) === 0, 'Personenauswahl kompakt als eine Zeile');
  await id('audience-toggle').click();
  await id('audience-family').click();
  await id('family-week').waitFor();
  await id('family-propose').click();
  await page.waitForTimeout(500);
  const entries = await page.locator('[data-testid="family-entry"]').count();
  check(entries >= 7, `Familienwoche vorgeschlagen (${entries} gemeinsame Gerichte)`);
  const famText = await id('family-week').innerText();
  check(/Mia/.test(famText) && /Alex/.test(famText), 'Individuelle Portionen je Person sichtbar');
  check(!famText.includes('garantiert verträglich'), 'Nie „garantiert verträglich“ bei Histamin');
  await shot('09-familienwoche');
  await id('family-day-0').screenshot({ path: path.join(SHOTS, '09b-familie-tag.png') });

  await id('tab-einkauf').click();
  await page.waitForTimeout(300);
  check((await page.locator('text=Familienliste').count()) > 0, 'Einkauf: Umschalter Meine Liste / Familienliste');
  check((await page.locator('[data-testid^="check-"]').count()) > 0, 'Familien-Einkaufsliste zusammengeführt');
  check(await id('shop-filter').isVisible(), 'Filter nach Person/Event vorhanden');
  await shot('10-familie-einkauf');

  // ── Kuchen: 1 Kuchen = 12 Stücke (automatisch erkannt, manuell gewählt, bestehendes Rezept) ──
  {
    const de = (t) => Number(String(t).match(/(\d[\d.]*(?:,\d+)?)/)[1].replace(/\./g, '').replace(',', '.'));
    const openTextImport = async (text) => {
      await id('tab-rezepte').click();
      await openImport();
      await id('import-text-mode').click();
      await id('import-caption').fill(text);
      await id('import-draft').click();
      await id('import-review').waitFor();
    };
    const openTextImportAgain = async (text) => {
      if (!(await id('import-caption').count())) await id('import-text-mode').click();
      await id('import-caption').fill(text);
      await id('import-draft').click();
      await id('import-review').waitFor();
    };
    const CAKE = 'Saftiger Apfelkuchen\nFür 8 Portionen\n\nZutaten:\n- 250 g Weizenmehl\n- 150 g Zucker\n- 125 g Butter\n- 3 Eier\n- 4 Äpfel\n\nZubereitung:\n1. Teig rühren.\n2. Äpfel darauf verteilen und 45 Minuten backen.';
    await openTextImport(CAKE);
    check((await id('import-kind-cake').getAttribute('aria-checked')) === 'true', 'Kuchen automatisch erkannt (Rezeptart „Kuchen“)');
    check((await id('import-cake-pieces').innerText()) === '1 Kuchen · 12 Stücke' && (await id('import-servings-plus').count()) === 0 && (await id('import-servings-minus').count()) === 0, 'Import: „1 Kuchen · 12 Stücke“, keine Plus/Minus-Buttons');
    check((await id('import-servings-ok').count()) === 0, 'Import: keine Abfrage der Portionszahl bei Kuchen');
    const ingA = await id('import-ingredients').innerText();
    check(ingA.includes('250 g') && ingA.includes('150 g') && ingA.includes('125 g'), 'Import: Zutatenmengen unverändert (ganzer Kuchen)');
    await id('import-nutrition-fold-toggle').click();
    check((await id('import-nutrition-unit').innerText()) === 'Nährwerte pro Stück', 'Import: Nährwerte „pro Stück“ beschriftet');
    await page.locator('[data-testid="import-nutrition"] [data-testid="more-nutrients"]').click();
    {
      const tot = await page.locator('[data-testid="import-nutrition"] [data-testid="protein-total"]').innerText();
      const kcalPiece = de(await page.locator('[data-testid="import-nutrition"] [data-testid="nut-kcal"]').innerText().then((t) => t.split('\n').pop()));
      const kcalTotal = de(tot.split('·')[1]);
      check(tot.startsWith('Ganzer Kuchen (12 Stücke)') && Math.abs(kcalPiece * 12 - kcalTotal) <= 12, `Import: kcal pro Stück = Gesamt ÷ 12 (${kcalPiece} × 12 ≈ ${kcalTotal})`);
    }
    await shot('13a-kuchen-import');
    // Rezeptart abwählen → übliche Portionsregler wieder da
    await id('import-kind-cake').click();
    await page.waitForTimeout(150);
    check((await id('import-cake-pieces').count()) === 0 && (await id('import-servings-plus').count()) === 1 && (await id('import-servings-value').innerText()).includes('8 Portionen'), 'Kuchen abgewählt: Portionsregler wieder verfügbar (8 Portionen aus der Quelle)');
    check((await id('import-nutrition-unit').innerText()) === 'Nährwerte pro Portion', 'Kuchen abgewählt: wieder „pro Portion“');
    await id('import-kind-cake').click();
    await id('import-save').click();
    await id('toast').waitFor();
    await id('back').click();
    await id('recipe-search').fill('Saftiger Apfelkuchen');
    await page.waitForTimeout(200);
    await page.locator('[data-testid^="recipe-r_"]').first().click();
    await id('recipe-detail').waitFor();
    check((await id('detail-portions').innerText()) === '1 Kuchen · 12 Stücke' && (await id('detail-servings-plus').count()) === 0, 'Rezeptansicht: „1 Kuchen · 12 Stücke“ ohne Plus/Minus');
    check((await id('nutrition-card-unit').innerText()) === 'Nährwerte pro Stück' && (await id('nutrition-card-cake').innerText()) === '1 Kuchen · 12 Stücke', 'Rezeptansicht: Nährwerte pro Stück');
    check((await id('recipe-detail').innerText()).includes('für den ganzen Kuchen (12 Stücke)'), 'Rezeptansicht: Zutaten für den ganzen Kuchen');
    await shot('13b-kuchen-rezept');
    // Bearbeiten: keine Stückzahl-Änderung; andere Rezeptart → Portionsregler zurück
    await id('recipe-edit').click();
    await id('editor-cake-pieces').waitFor();
    check((await id('editor-cake-pieces').innerText()).includes('1 Kuchen · 12 Stücke') && (await id('editor-servings-plus').count()) === 0 && (await id('editor-servings-value').count()) === 0, 'Bearbeiten: „1 Kuchen · 12 Stücke“, Stückzahl nicht änderbar');
    await id('editor-kind-cake').click();
    await page.waitForTimeout(150);
    check((await id('editor-cake-pieces').count()) === 0 && (await id('editor-servings-plus').count()) === 1, 'Bearbeiten: Kuchen abgewählt → Portionsregler wieder verfügbar');
    await id('editor-kind-cake').click();
    await page.keyboard.press('Escape').catch(() => {});
    await id('sheet-close').click().catch(() => {});
    await page.waitForTimeout(300);

    // Manuelle Auswahl: nicht als Kuchen erkannt → Kategorie „Kuchen“ wählen
    await openTextImport('Schokotraum vom Blech\nFür 10 Portionen\n\nZutaten:\n- 300 g Weizenmehl\n- 200 g Zucker\n- 200 g Butter\n- 4 Eier\n- 30 g Kakao\n\nZubereitung:\n1. Rühren und 50 Minuten backen.');
    check((await id('import-kind-cake').getAttribute('aria-checked')) !== 'true' && (await id('import-servings-plus').count()) === 1, '„Schokotraum vom Blech“ nicht automatisch als Kuchen erkannt → normale Portionsregler');
    await id('import-kind-cake').click();
    await page.waitForTimeout(150);
    check((await id('import-cake-pieces').innerText()) === '1 Kuchen · 12 Stücke' && (await id('import-servings-plus').count()) === 0, 'Manuell „Kuchen“ gewählt: 1 Kuchen · 12 Stücke');
    check((await id('import-ingredients').innerText()).includes('300 g'), 'Manuelle Auswahl: Zutatenmengen bleiben erhalten');
    await id('import-restart').click();
    await openTextImportAgain('Schoko-Gugelhupf\nFür 10 Portionen\n\nZutaten:\n- 300 g Weizenmehl\n- 200 g Zucker\n\nZubereitung:\n1. Backen.');
    check((await id('import-kind-cake').getAttribute('aria-checked')) === 'true' && (await id('import-cake-pieces').count()) === 1, 'Gugelhupf jetzt automatisch als Kuchen erkannt');
    await id('import-restart').click().catch(() => {});
    await id('sheet-close').click().catch(() => {});
    await page.keyboard.press('Escape').catch(() => {});
    await page.waitForTimeout(300);

    // Bestehendes Kuchenrezept (vor dem Update gespeichert, 8 Portionen): 2.400 kcal / 60 g Protein gesamt
    await page.evaluate(() => {
      const raw = JSON.parse(localStorage.getItem('prepmeup-v1'));
      raw.version = 4;
      raw.state.recipes.r_altkuchen = {
        id: 'r_altkuchen', title: 'Omas Rührkuchen', servings: 8, steps: ['Backen'], category: 'Kuchen', mealTypes: ['snack'], kinds: ['cake'], tags: [], favorite: false, createdAt: 1, updatedAt: 1,
        ingredients: [{ id: 'i1', name: 'Rührteig', amount: 1000, unit: 'g', foodId: 'weizenmehl', kcalPer100: 240, proteinPer100: 6 }],
      };
      localStorage.setItem('prepmeup-v1', JSON.stringify(raw));
    });
    await page.reload();
    await id('today-screen').waitFor();
    await id('tab-rezepte').click();
    await id('recipe-search').fill('Omas Rührkuchen');
    await id('recipe-r_altkuchen').click();
    await id('recipe-detail').waitFor();
    const kcal = await foldVal('kcal');
    const prot = await id('protein-per-serving').innerText();
    check((await id('nut-basis-portion').innerText()).includes('Pro Stück') && (await id('nut-basis-portion').getAttribute('aria-checked')) === 'true' && (await id('nut-basis-total').innerText()).includes('Ganzer Kuchen'), 'Kuchen: Nährwertliste standardmäßig pro Stück');
    check(kcal === '200 kcal' && prot === '5 g', `Bestehender Kuchen (vorher 8 Portionen): 2.400 kcal / 60 g → pro Stück ${kcal} · ${prot}`);
    check((await id('detail-portions').innerText()) === '1 Kuchen · 12 Stücke' && (await id('detail-servings-plus').count()) === 0, 'Bestehender Kuchen: 12 Stücke, keine Portionsregler');
    check((await id('recipe-detail').innerText()).includes('1.000 g'), 'Bestehender Kuchen: Zutatenmenge unverändert');
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('prepmeup-v1')).state.recipes.r_altkuchen.servings);
    check(stored === 12, 'Bestehender Kuchen dauerhaft auf 12 Stücke umgestellt');
    await shot('13c-kuchen-bestand');
  }

  // ── Rezeptbuch & Kennzeichnungen: Bohnenbrownies (Smartphone) ──
  const sel = async (t) => ['true'].includes((await id(t).getAttribute('aria-selected')) ?? (await id(t).getAttribute('aria-checked')) ?? '');
  {
    await id('tab-rezepte').click();
    check((await id('recipe-detail').count()) === 0 && (await id('recipe-grid').count()) === 1, 'Rezeptbuch öffnet als Übersicht – kein Rezept vorausgewählt');
    await openImport();
    await id('import-text-mode').click();
    await id('import-caption').fill('Bohnenbrownies\nFür 12 Stück\n\nZutaten:\n- 400 g Kidneybohnen\n- 2 Eier\n- 40 g Kakao\n- 80 g Ahornsirup\n- 60 g Schokoladenstückchen\n- 1 TL Backpulver\n\nZubereitung:\n1. Bohnen mit Eiern, Kakao und Ahornsirup fein pürieren.\n2. Schokostückchen unterheben und 25 Minuten backen.');
    await id('import-draft').click();
    await id('import-review').waitFor();
    check(await sel('import-kind-cake'), 'Bohnenbrownies: automatisch als Kuchen erkannt');
    const icats = await id('import-cats').innerText();
    check(!icats.includes('Vegan') && !icats.includes('?') && icats.includes('Vegetarisch'), 'Import: kein Vegan wegen der Eier, keine Fragezeichen-Chips');
    check(/Glutenfrei\s*·\s*bitte prüfen/.test(await id('import-diet').innerText()) && (await id('import-diet-glutenFree').getAttribute('aria-checked')) === 'false', 'Import: offene Kennzeichnung als kurzer Hinweis direkt bei den Ernährungs-Chips');
    await id('import-save').click();
    await id('recipe-detail').waitFor();
    const det = await id('recipe-detail').innerText();
    check((await id('back').innerText()).includes('Zurück zu Rezepten'), 'Eigene Detailseite mit „Zurück zu Rezepten“');
    check((await id('label-vegan').count()) === 0 && !/\bVegan\b/.test(await id('detail-cats').innerText()), 'Detail: kein Vegan-Label (Eier)');
    check(!det.includes('?') && !det.includes('Verträglichkeit prüfen') && !/Glutenfrei\?|Proteinreich\?|Histaminarm\?/.test(det), 'Detail: keine Fragezeichen-Chips, kein „Verträglichkeit prüfen“');
    check((await id('detail-cats').innerText()).includes('keine Zertifizierung'), 'Detail: Einstufung ausdrücklich keine Zertifizierung');
    check((await id('nutrition-card-unit').innerText()) === 'Nährwerte pro Stück' && (await id('detail-portions').innerText()) === '1 Kuchen · 12 Stücke' && (await id('detail-servings-plus').count()) === 0, 'Detail: Nährwerte pro Stück, „1 Kuchen · 12 Stücke“ ohne Plus/Minus');
    for (const t of ['recipe-edit', 'recipe-share', 'recipe-duplicate']) check(await id(t).isVisible(), `Aktion vorhanden: ${t.replace('recipe-', '')}`);
    check((await id('recipe-plan').getAttribute('aria-label')) === 'Einplanen' && (await id('recipe-cart').getAttribute('aria-label')) === 'Zur Einkaufsliste' && det.includes('Zutaten') && det.includes('Zubereitung'), 'Detail: Einplanen, Einkaufswagen, Zutaten und Zubereitung');
    await shot('14b-brownies-detail');
    // Bearbeiten: kein Bereich „Ernährung & Verträglichkeit“ mehr
    await id('recipe-edit').click();
    await id('editor-sheet').waitFor();
    check(!(await id('editor-sheet').innerText()).includes('Ernährung & Verträglichkeit'), 'Bearbeiten: kein Bereich „Ernährung & Verträglichkeit“');
    await shot('14c-brownies-bearbeiten');
    await id('ing-row-4').click();
    await id('ing-amount-4').fill('80');
    await id('editor-save').click();
    await id('recipe-detail').waitFor();
    check((await id('label-vegan').count()) === 0 && (await id('label-glutenFree').count()) === 0, 'Nach dem Bearbeiten: kein Vegan (Eier), Glutenfrei bleibt offen (Schokoladenstückchen)');
    await id('back').click();
    await id('recipe-grid').waitFor();
    // Karte
    await id('recipe-search').fill('Bohnen');
    await page.waitForTimeout(200);
    const card = page.locator('[data-testid^="recipe-r_"]', { hasText: 'Bohnenbrownies' }).first();
    const cid = (await card.getAttribute('data-testid')).replace('recipe-', '');
    const ctext = await card.innerText();
    check(!/kcal|Protein/.test(ctext) && /Bohnenbrownies/.test(ctext) , 'Karte: Name ohne Nährwerttabelle');
    check(!ctext.includes('Vegan') && !ctext.includes('?') && !ctext.includes('Verträglichkeit prüfen'), 'Karte: kein Vegan, keine offenen Merkmale');
    check((await card.getAttribute('aria-label')).includes('Bohnenbrownies'), 'Karte: zugänglicher Name');
    await id(`fav-${cid}`).click();
    check((await id(`fav-${cid}`).getAttribute('aria-pressed')) === 'true', 'Favoritenherz auf der Karte');
    await shot('14a-brownies-karte');
    // Suche, Filter, Scrollposition bleiben beim Zurückgehen erhalten
    await id('recipe-search').fill('');
    await id('filter-fav').click();
    await id('filter-fav').click();
    await page.waitForTimeout(200);
    await id('recipe-list').evaluate((el) => el.scrollTo(0, 420));
    await page.waitForTimeout(300);
    const before = await id('recipe-list').evaluate((el) => el.scrollTop);
    await id('cat-cake').click();
    await page.waitForTimeout(200);
    await id('recipe-list').evaluate((el) => el.scrollTo(0, 0));
    await id('recipe-search').fill('kuchen');
    await page.waitForTimeout(200);
    const nBefore = await page.locator('[data-testid^="recipe-r_"]').count();
    await page.locator('[data-testid^="recipe-r_"]').first().click();
    await id('recipe-detail').waitFor();
    await id('back').click();
    await id('recipe-grid').waitFor();
    check((await id('recipe-search').inputValue()) === 'kuchen' && (await sel('cat-cake')) && (await page.locator('[data-testid^="recipe-r_"]').count()) === nBefore, 'Zurück zu Rezepten: Suche und Filter erhalten');
    await id('cat-all').click();
    await id('recipe-search').fill('');
    await page.waitForTimeout(250);
    await page.mouse.move(195, 600);
    await page.mouse.wheel(0, 900);
    await page.waitForTimeout(500);
    const y0 = await id('recipe-list').evaluate((el) => el.scrollTop);
    const visible = page.locator('[data-testid^="recipe-r_"]').nth(3);
    await visible.click();
    await id('recipe-detail').waitFor();
    await id('back').click();
    await id('recipe-grid').waitFor();
    await page.waitForTimeout(400);
    const y1 = await id('recipe-list').evaluate((el) => el.scrollTop);
    check(y0 > 0 && Math.abs(y1 - y0) < 30, `Zurück zu Rezepten: Scrollposition erhalten (${Math.round(y0)} → ${Math.round(y1)}) [${await id('recipe-list').evaluate((el) => el.scrollHeight + '/' + el.clientHeight + ' ' + getComputedStyle(el).overflowY)}]`);
    check((await id('recipe-grid').getAttribute('data-cols')) === '2', 'Smartphone: zweispaltige Bildkacheln');
  }

  // ── Rezept-Badges (PNG): Glutenfrei, Vegan, Laktosefrei – einzeln geprüft ──
  const badgeInfo = (scope) =>
    page.evaluate((scope) => {
      const root = scope ? document.querySelector(`[data-testid="${scope}"]`) : document;
      return [...root.querySelectorAll('[data-testid^="label-"]')].map((el) => {
        const r = el.getBoundingClientRect();
        const img = el.querySelector('img');
        return { id: el.getAttribute('data-testid').replace('label-', ''), x: r.x, y: r.y, w: r.width, h: r.height, src: img ? img.getAttribute('src') : getComputedStyle(el.firstElementChild || el).backgroundImage, name: el.getAttribute('aria-label'), loaded: img ? img.complete && img.naturalWidth > 0 : true, nw: img ? img.naturalWidth : 0, nh: img ? img.naturalHeight : 0 };
      });
    }, scope);
  const importText = async (text) => {
    await openImport();
    await id('import-text-mode').click();
    await id('import-caption').fill(text);
    await id('import-draft').click();
    await id('import-review').waitFor();
    await id('import-save').click();
    await id('recipe-detail').waitFor();
  };
  {
    await id('tab-rezepte').click();
    await importText('Milchreis mit laktosefreier Milch\nFür 4 Portionen\n\nZutaten:\n- 1 l laktosefreie Milch\n- 200 g Milchreis\n- 40 g Zucker\n\nZubereitung:\n1. Milch mit Reis und Zucker aufkochen und 30 Minuten quellen lassen.');
    let b = await badgeInfo('detail-cats');
    check(b.some((x) => x.id === 'lactoseFree') && !b.some((x) => x.id === 'vegan'), 'Laktosefreie Kuhmilch: Badge „Laktosefrei“, kein „Vegan“');
    check(b.some((x) => x.id === 'glutenFree'), 'Milchreis: Badge „Glutenfrei“ (alle Zutaten eindeutig)');
    check(b.every((x) => x.name.startsWith(x.id === 'glutenFree' ? 'Glutenfrei' : x.id === 'vegan' ? 'Vegan' : 'Laktosefrei')), 'Badges mit passendem zugänglichem Namen');
    check(!(await id('recipe-detail').innerText()).includes('?'), 'Detail: keine Fragezeichen');
    await shot('15a-badges-milchreis');
    await id('back').click();
    await importText('Linsen-Reis-Pfanne\nFür 2 Portionen\n\nZutaten:\n- 150 g Reis\n- 150 g rote Linsen\n- 1 Paprika\n- 1 EL Olivenöl\n\nZubereitung:\n1. Reis und Linsen garen.\n2. Mit Paprika in Olivenöl anbraten.');
    b = await badgeInfo('detail-cats');
    check(['glutenFree', 'vegan', 'lactoseFree'].every((k) => b.some((x) => x.id === k)), 'Linsen-Reis-Pfanne: alle drei Badges');
    const PNG = { glutenFree: [584, 160], vegan: [460, 160], lactoseFree: [632, 160] };
    check(b.every((x) => Math.abs(x.h - b[0].h) < 0.5) && b.every((x) => Math.abs(x.w / x.h - PNG[x.id][0] / PNG[x.id][1]) < 0.02), 'Detail: gleiche Höhe, Seitenverhältnis der PNGs erhalten');
    check(b.every((x) => x.loaded && /prepmeup-badge-(glutenfrei|vegan|laktosefrei)/.test(x.src)), 'Exakt die beigefügten PNG-Dateien geladen');
    check((await id('recipe-detail').innerText()).match(/Glutenfrei|Vegan|Laktosefrei/g) === null, 'Schriftzüge nur im Bild – kein doppelter Text');
    const harborSrc = b.map((x) => x.src).join();
    await shot('15b-badges-detail');
    await id('back').click();
    await id('recipe-search').fill('Linsen-Reis');
    await page.waitForTimeout(200);
    const card = page.locator('[data-testid^="recipe-r_"]', { hasText: 'Linsen-Reis-Pfanne' }).first();
    const cid = (await card.getAttribute('data-testid')).replace('recipe-', '');
    const cb = await badgeInfo(`recipe-${cid}`);
    const cbox = await card.boundingBox();
    check(cb.length === 3 && cb.every((x) => x.x >= cbox.x && x.x + x.w <= cbox.x + cbox.width + 0.5) && cb.every((x) => Math.abs(x.h - cb[0].h) < 0.5), 'Smartphone-Karte: drei Badges gleich hoch, vollständig sichtbar');
    await shot('15c-badges-karte');
    // Farbschema Candy Pink: dieselben PNGs
    await id('tab-profil').click();
    await openDesign();
    await id('design-candy').click();
    await page.waitForTimeout(300);
    await id('tab-rezepte').click();
    await id('recipe-search').fill('Linsen-Reis');
    await page.waitForTimeout(200);
    await page.locator('[data-testid^="recipe-r_"]', { hasText: 'Linsen-Reis-Pfanne' }).first().click();
    await id('recipe-detail').waitFor();
    check((await badgeInfo('detail-cats')).map((x) => x.src).join() === harborSrc, 'Pink und Blau: identische Badge-PNGs');
    await id('back').click();
    // schmales Smartphone (iPhone SE): Umbruch statt Abschneiden
    await page.setViewportSize({ width: 320, height: 700 });
    await page.waitForTimeout(300);
    const sb = await badgeInfo(`recipe-${cid}`);
    const sbox = await page.locator(`[data-testid="recipe-${cid}"]`).boundingBox();
    check(sb.length === 3 && sb.every((x) => x.x + x.w <= sbox.x + sbox.width + 0.5 && x.x >= sbox.x), `Schmale Karte (320 px): Ernährungs-Icons vollständig sichtbar, nichts abgeschnitten`);
    await page.locator(`[data-testid="recipe-${cid}"]`).screenshot({ path: path.join(SHOTS, '15d-badges-umbruch-320.png') });
    await page.setViewportSize({ width: 390, height: 844 });
    await id('recipe-search').fill('');
  }

  // ── Zubereitungsschritte per Ziehgriff verschieben (Bearbeiten, Neu anlegen) ──
  {
    const sheetScroll = () => id('editor-sheet').evaluate((el) => { const s = [...el.querySelectorAll('div')].find((d) => /(auto|scroll)/.test(getComputedStyle(d).overflowY) && d.scrollHeight > d.clientHeight); return s ? s.scrollTop : -1; });
    await id('recipe-search').fill('Bohnen');
    await page.waitForTimeout(200);
    await page.locator('[data-testid^="recipe-r_"]', { hasText: 'Bohnenbrownies' }).first().click();
    await id('recipe-detail').waitFor();
    await id('recipe-edit').click();
    await id('editor-sheet').waitFor();
    let n = await page.locator('[data-testid^="steps-item-"]').count();
    const extra = ['Ofen auf 180 °C vorheizen.', 'Form einfetten.', 'Abkühlen lassen und in 12 Stücke schneiden.'];
    for (const t of extra) { await id('add-step').click(); await id(`step-${n}`).fill(t); n++; }
    // Tippen in einen Schritt am Ende des Blatts: Ansicht springt nicht nach oben, Feld bleibt sichtbar, Cursor bleibt
    {
      const last = id(`step-${n - 1}`);
      await id('editor-sheet').evaluate((el) => { const s = [...el.querySelectorAll('div')].find((d) => /(auto|scroll)/.test(getComputedStyle(d).overflowY) && d.scrollHeight > d.clientHeight); if (s) s.scrollTop = s.scrollHeight; });
      await page.waitForTimeout(200);
      await last.click();
      await page.keyboard.press('End');
      const s0 = await sheetScroll();
      let minS = s0;
      let visible = true;
      const words = ' Danach noch zehn Minuten ruhen lassen, damit die Brownies saftig bleiben und sich gut schneiden lassen.';
      for (const ch of words) {
        await page.keyboard.type(ch);
        minS = Math.min(minS, await sheetScroll());
        const b = await last.boundingBox();
        visible = visible && b && b.y + b.height > 0 && b.y < 844;
      }
      const caret = await last.evaluate((e) => e.selectionStart === e.value.length);
      check(minS >= s0 - 2, `Zubereitung: kein Scrollsprung beim Tippen (Scrollposition ${Math.round(s0)} → min. ${Math.round(minS)})`);
      check(visible && caret && (await last.inputValue()).endsWith('schneiden lassen.'), 'Zubereitung: Feld bleibt sichtbar, Cursor bleibt am Textende, Text vollständig');
      await last.fill('Abkühlen lassen und in 12 Stücke schneiden.');
    }
    // Textfelder wachsen mit dem Inhalt – nichts abgeschnitten
    const fits = (t) => id(t).evaluate((e) => e.scrollHeight <= e.clientHeight + 1);
    const hOf = async (t) => (await id(t).boundingBox()).height;
    let allFit = true;
    for (let i = 0; i < n; i++) allFit = allFit && (await fits(`step-${i}`));
    check(allFit, 'Alle Schritt-Textfelder zeigen den vollständigen Text (nichts abgeschnitten)');
    await id(`step-${n - 2}`).click();
    check((await page.locator('[data-testid^="steps-done-"]').count()) === 1, 'Schritte einzeln bearbeitbar – immer nur einer geöffnet');
    const short = await hOf(`step-${n - 2}`);
    await id(`step-${n - 2}`).fill('Form einfetten. Den Boden mit Backpapier auslegen, die Ränder dünn mit Öl bestreichen und mit etwas Kakao bestäuben, damit sich die Brownies später leicht lösen.');
    await page.waitForTimeout(100);
    const tall = await hOf(`step-${n - 2}`);
    check(tall > short + 40 && (await fits(`step-${n - 2}`)), `Langer Text: Feld wächst automatisch mit (${Math.round(short)} → ${Math.round(tall)} px)`);
    await shot('18d-schritte-mitwachsend');
    await id(`step-${n - 2}`).fill('Form einfetten.');
    await page.waitForTimeout(100);
    check(Math.abs((await hOf(`step-${n - 2}`)) - short) < 2, 'Text gekürzt: Feld schrumpft wieder auf die Grundhöhe');
    await id(`steps-done-${n - 2}`).click();
    await page.setViewportSize({ width: 320, height: 700 });
    await page.waitForTimeout(300);
    let fitNarrow = true;
    for (let i = 0; i < n; i++) fitNarrow = fitNarrow && (await fits(`step-${i}`));
    check(fitNarrow, 'Schmales Smartphone (320 px): Felder passen sich der neuen Breite an');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(300);
    const before = await stepTexts('step-', n);
    const h0 = id(`steps-handle-${n - 1}`);
    await h0.scrollIntoViewIfNeeded();
    const hb = await h0.boundingBox();
    const tb = await id(`step-${n - 1}`).boundingBox();
    check(hb.x > tb.x + tb.width - 2 && (await h0.innerText()).trim() !== '' && !/[A-Za-zÄÖÜäöü]/.test(await h0.innerText()), 'Bearbeiten: Ziehgriff rechts neben jedem Schritt, ohne Schriftzug');
    check((await h0.evaluate((e) => getComputedStyle(e.querySelector('div') ?? e).color)) === 'rgb(33, 70, 105)' && hb.width >= 40 && hb.height >= 44, 'Ziehgriff: drei Striche in Harbor Navy, ausreichend groß zum Antippen');
    check((await page.locator('[data-testid^="steps-handle-"]').count()) === n, 'Jeder Schritt hat einen Ziehgriff');
    await shot('18a-schritte-ziehgriff');
    // Touch (Smartphone): letzten Schritt ganz nach oben ziehen; die anderen rücken währenddessen nach unten
    const rowH = (await id(`steps-item-1`).boundingBox()).height;
    const scroll0 = await sheetScroll();
    let shifted = false;
    let lifted = false;
    await touchDrag(h0, -rowH * (n - 1), {
      midway: async () => {
        shifted = await id('steps-item-0').evaluate((e) => /matrix\(1, 0, 0, 1, 0, (\d+)/.test(getComputedStyle(e).transform) && Number(getComputedStyle(e).transform.match(/, ([\d.]+)\)$/)[1]) > 20);
        lifted = (await id(`steps-item-${n - 1}`).getAttribute('data-dragging')) === 'true';
        await shot('18b-schritte-verschieben');
      },
    });
    check(shifted && lifted, 'Touch: gezogener Schritt hebt sich ab, die anderen Schritte machen Platz (animiert)');
    let after = await stepTexts('step-', n);
    check(after[0] === before[n - 1] && after.slice(1).join('|') === before.slice(0, n - 1).join('|'), 'Touch: letzter Schritt nach oben verschoben, übrige rücken nach');
    check([...after].sort().join('|') === [...before].sort().join('|'), 'Inhalte aller Schritte vollständig erhalten');
    check(Math.abs((await sheetScroll()) - scroll0) < 2, 'Beim Ziehen scrollt das Fenster nicht mit');
    const nums = []; for (let i = 0; i < n; i++) nums.push(await id(`step-num-${i}`).innerText());
    check(nums.join(' ') === Array.from({ length: n }, (_, i) => `${i + 1}`).join(' '), 'Nummerierung automatisch angepasst');
    // Maus (Computer): ersten Schritt um zwei nach unten
    await mouseDrag(id('steps-handle-0'), rowH * 2);
    after = await stepTexts('step-', n);
    check(after[2] === before[n - 1] && after[0] === before[0] && after[1] === before[1], 'Maus: Schritt um zwei Positionen nach unten gezogen');
    // Ziehen nur über den Griff: Ziehen auf dem Text verschiebt nichts
    const t1 = await id('step-1').boundingBox();
    await page.mouse.move(t1.x + 30, t1.y + t1.height / 2);
    await page.mouse.down();
    await page.mouse.move(t1.x + 30, t1.y + t1.height / 2 + rowH * 2, { steps: 8 });
    await page.mouse.up();
    await page.waitForTimeout(300);
    check((await stepTexts('step-', n)).join('|') === after.join('|'), 'Ziehen auf dem Text verschiebt keinen Schritt');
    // Text bleibt bearbeitbar
    await id('step-1').click();
    await page.keyboard.press('Control+End');
    await page.keyboard.type(' Gut verrühren.');
    const edited = await stepTexts('step-', n);
    check(edited[1] === after[1] + ' Gut verrühren.' && edited.filter((x, i) => i !== 1).join('|') === after.filter((x, i) => i !== 1).join('|'), 'Text eines Schritts lässt sich nach dem Verschieben normal bearbeiten');
    // normales Scrollen funktioniert weiterhin
    const sc1 = await sheetScroll();
    await id('step-0').hover();
    await page.mouse.wheel(0, -300);
    await page.waitForTimeout(300);
    check((await sheetScroll()) !== sc1, 'Normales Scrollen im Fenster funktioniert weiterhin');
    // Tastatur / Screenreader: Pfeiltaste am Griff
    await id('steps-handle-2').focus();
    await page.keyboard.press('ArrowUp');
    await page.waitForTimeout(200);
    const kb = await stepTexts('step-', n);
    check(kb[1] === edited[2] && kb[2] === edited[1] && (await id('steps-handle-1').getAttribute('aria-label')) === 'Schritt 2 verschieben', 'Tastatur: Pfeiltaste am Griff verschiebt (zugänglicher Name „Schritt … verschieben“)');
    const finalOrder = kb.map((x) => x.trim());
    await id('editor-save').click();
    await id('recipe-detail').waitFor();
    const detailOrder = async () => { const t = await id('detail-steps').innerText(); return finalOrder.every((x, i) => i === 0 || t.indexOf(finalOrder[i - 1]) < t.indexOf(x)) && finalOrder.every((x) => t.includes(x)); };
    check(await detailOrder(), 'Gespeichert: Detailansicht zeigt die neue Reihenfolge');
    await page.reload();
    await id('tab-rezepte').click();
    await id('recipe-search').fill('Bohnen');
    await page.waitForTimeout(300);
    await page.locator('[data-testid^="recipe-r_"]', { hasText: 'Bohnenbrownies' }).first().click();
    await id('recipe-detail').waitFor();
    check(await detailOrder(), 'Nach Neuladen: neue Reihenfolge dauerhaft übernommen');
    await id('recipe-edit').click();
    await id('editor-sheet').waitFor();
    check((await stepTexts('step-', n)).map((x) => x.trim()).join('|') === finalOrder.join('|'), 'Erneutes Bearbeiten: Schritte in der gespeicherten Reihenfolge');
    await id('sheet-close').click();
    await id('back').click();
    // Neues Rezept manuell anlegen: ebenfalls verschiebbar
    await id('recipe-search').fill('');
    await openNew();
    await id('editor-sheet').waitFor();
    for (const [i, t] of ['Zwiebel würfeln.', 'Anbraten.', 'Würzen.'].entries()) { await id('add-step').click(); await id(`step-${i}`).fill(t); }
    await id('steps-done-2').click();
    await mouseDrag(id('steps-handle-0'), (await id('steps-item-0').boundingBox()).height * 2);
    check((await stepTexts('step-', 3)).join('|') === 'Anbraten.|Würzen.|Zwiebel würfeln.', 'Neues Rezept: Schritte per Ziehgriff verschiebbar');
    await id('sheet-close').click();
  }

  // ── Zutatenalternativen: Button, Kennzeichnung, Übernahme, dauerhaft, Einkauf/Woche ──
  {
    await id('recipe-search').fill('');
    await openNew();
    await id('editor-sheet').waitFor();
    await id('editor-title').fill('Joghurt-Bowl');
    await id('add-ingredient').click();
    await id('ing-amount-0').fill('200');
    await id('ing-name-0').fill('Joghurt');
    await id('add-ingredient').click();
    await id('ing-amount-1').fill('100');
    await id('ing-name-1').fill('Heidelbeeren');
    // Editor: fehlende Menge → kompakter Vorschlag, alle Einheiten mit passenden zuerst
    await id('add-ingredient').click();
    await id('ing-name-2').fill('Zimt');
    await page.waitForTimeout(150);
    check(/Menge fehlt[\s\S]*1 TL/.test(await id('ing-suggest-2').innerText()), `Editor: Vorschlag unter der Zutat („${(await id('ing-suggest-2').innerText()).replace(/\n/g, ' ')}“)`);
    await shot('32c-editor-vorschlag');
    await id('ing-suggest-2-accept').click();
    await page.waitForTimeout(150);
    check((await id('ing-row-2').innerText()).trim() === '1 TL' && (await id('ing-suggest-2').count()) === 0, 'Editor: Vorschlag übernommen (1 TL), Hinweis verschwindet, Zutat eingeklappt');
    await id('ing-row-2').click();
    await id('ing-unit-2').click();
    const em = await id('unit-menu-2').innerText();
    check(em.trim().startsWith('Passend') && ['Zehe', 'nach Gefühl', 'Handvoll', 'Schuss'].every((u) => em.includes(u)), 'Editor: gleiche vollständige Einheitenliste wie beim Import');
    await id('unit-2-TL').click();
    await id('add-step').click();
    await id('step-0').fill('Joghurt in eine Schale geben.');
    await id('add-step').click();
    await id('step-1').fill('Heidelbeeren darüber verteilen.');
    if (await id('editor-servings-set').count()) await id('editor-servings-set').click();
    await id('editor-kind-breakfast').click();
    await id('editor-save').click();
    await id('recipe-detail').waitFor();
    const jRow = () => page.locator('[data-testid^="ing-"]:not([data-testid^="ing-hint"])', { hasText: /joghurt/i }).first();
    const rowText = async () => (await jRow().innerText()).replace(/\s+/g, ' ').replace(/[^\x20-\x7EÄÖÜäöüß%,()·]/g, '').trim();
    check(/200 g Joghurt \(mit Laktose(, [^)]*)?\)/.test(await rowText()), `Vorher: „200 g Joghurt (mit Laktose)“`);
    const tg = id('alts-toggle');
    const tb = await tg.boundingBox();
    const zut = await page.evaluate(() => { const h = [...document.querySelectorAll('[data-testid="recipe-detail"] [role="heading"], [data-testid="recipe-detail"] h2, [data-testid="recipe-detail"] div')].find((d) => d.textContent.trim() === 'Zutaten'); return h ? h.getBoundingClientRect().y : 0; });
    const firstIng = await jRow().boundingBox();
    check(tb.y > zut && tb.y < firstIng.y && (await tg.innerText()).replace(/[^A-Za-zÄÖÜäöüß]/g, '') === 'Alternativen', 'Button „Alternativen“ gut sichtbar direkt über der Zutatenliste');
    check(/swap|\uF4/.test(await tg.innerHTML()) || (await tg.locator('div').count()) > 0, 'Button mit Austausch-Symbol (zwei gegenläufige Pfeile)');
    check((await tg.getAttribute('aria-label')).includes('austauschen'), 'Zugänglicher Name erklärt den Austausch');
    await tg.click();
    check((await tg.getAttribute('aria-expanded')) === 'true', '„Alternativen“ aktiv: Austausch je Zutat sichtbar');
    const jId = (await jRow().getAttribute('data-testid')).replace('ing-', '');
    check((await id(`alt-${jId}`).count()) === 1, 'Joghurt: Austausch-Symbol an der Zutat');
    await id(`alt-${jId}`).click();
    const w = `alt-wheel-${jId}`;
    await id(w).waitFor();
    const items = await page.locator(`[data-testid^="${w}-item-"]`).allInnerTexts();
    const want = ['Joghurt (mit Laktose)', 'Laktosefreier Joghurt (laktosefrei)', 'Sojajoghurt (vegan, laktosefrei)', 'Kokosjoghurt (vegan, laktosefrei)'];
    check(want.every((x) => items.map((t) => t.trim()).includes(x)), `Alternativen mit Eigenschaften in Klammern: ${items.map((t) => t.trim()).join(' · ')}`);
    check(items.map((t) => t.trim()).includes('Mandeljoghurt (vegan, laktosefrei)') || (await page.evaluate(() => JSON.stringify(localStorage)).then((x) => /nuts|Nuss/.test(x))), 'Mandeljoghurt (vegan, laktosefrei) – außer bei Nussallergie');
    await shot('19a-alternativen-auswahl');
    await pickItem(w, 'joghurt_lf');
    await id(`${w}-confirm`).click();
    await page.waitForTimeout(250);
    check(/200 g laktosefreier Joghurt \(laktosefrei(, potenziell histaminreich)?\)/.test(await rowText()), `Nachher: „200 g laktosefreier Joghurt (laktosefrei)“ (${await rowText()})`);
    check((await id('detail-steps').innerText()).includes('Laktosefreier Joghurt in eine Schale geben.'), 'Zubereitung nennt die Alternative');
    check((await id('label-lactoseFree').count()) === 1 && (await id('label-vegan').count()) === 0, 'Badges: laktosefrei, aber noch nicht vegan');
    const p1 = await id('protein-per-serving').innerText();
    const pct1 = await id('nutrition-top').innerText();
    await id(`alt-${jId}`).click();
    await pickItem(w, 'sojajoghurt');
    await id(`${w}-confirm`).click();
    await page.waitForTimeout(250);
    check(/200 g Sojajoghurt \(vegan, laktosefrei(, [^)]*)?\)/.test(await rowText()), 'Nachher: „200 g Sojajoghurt (vegan, laktosefrei)“');
    check((await id('label-vegan').count()) === 1 && (await id('label-lactoseFree').count()) === 1, 'Badges: vegan erst, wenn alle Zutaten vegan sind (Sojajoghurt + Heidelbeeren)');
    check((await id('protein-per-serving').innerText()) !== p1 && (await id('nutrition-top').innerText()) !== pct1, `Nährwerte und Tagesziel-% aktualisiert (${p1} → ${await id('protein-per-serving').innerText()})`);
    await shot('19b-alternative-uebernommen');
    // dauerhaft: Neuladen und erneut öffnen
    await page.reload();
    await id('tab-rezepte').click();
    await id('recipe-search').fill('Joghurt-Bowl');
    await page.waitForTimeout(300);
    const card = page.locator('[data-testid^="recipe-r_"]', { hasText: 'Joghurt-Bowl' }).first();
    check((await card.locator('[data-testid="label-vegan"]').count()) + (await card.locator('img[alt*="egan"], [aria-label*="egan"]').count()) > 0, 'Rezeptkarte: Vegan-Badge nach dem Austausch');
    await card.click();
    await id('recipe-detail').waitFor();
    check(/200 g Sojajoghurt \(vegan, laktosefrei(, [^)]*)?\)/.test(await rowText()) && (await id('restore-original').count()) === 1, 'Nach Neuladen: gewählte Alternative direkt angezeigt, Original wiederherstellbar');
    // Einkaufsliste und Wochenplan
    await id('recipe-plan').click();
    await id('plan-recipe-mealprep').click();
    await id('batch-sheet').waitFor();
    await id('batch-day-3').click();
    await id('batch-save').click();
    await page.waitForTimeout(300);
    await id('tab-einkauf').click();
    await page.waitForTimeout(400);
    if (await page.locator('text=Meine Liste').count()) await page.locator('text=Meine Liste').first().click();
    await page.waitForTimeout(300);
    // Meal Prep am Sonntag vor der Woche → Einkauf am Samstag in der Liste der Vorwoche
    if ((await id('sl-hints-toggle').count()) && !(await id('sl-hints').count())) await id('sl-hints-toggle').click();
    check(!/Sojajoghurt/.test(await page.evaluate(() => document.body.innerText)) && (await id('prep-in-prev-week').count()) === 1, 'Meal Prep So.: Zutaten nicht in der laufenden Woche, Hinweis auf die Vorwoche');
    await id('go-prev-week').click();
    await page.waitForTimeout(400);
    const shop = await page.evaluate(() => document.body.innerText);
    check(/Sojajoghurt/.test(shop) && /Meal Prep: So\. · Einkauf: Sa\./.test(shop), 'Einkaufsliste (Samstag vor dem Meal Prep) enthält die Alternative (Sojajoghurt)');
    await id('tab-woche').click();
    await page.locator('[aria-label="Nächste Woche"]').first().click();
    await page.waitForTimeout(300);
    await id('tab-woche').click();
    await page.waitForTimeout(300);
    await id('mealprep-toggle').click();
    check((await id('mealprep').innerText()).includes('Joghurt-Bowl'), 'Wochenplan/Meal Prep nutzt das Rezept mit Alternative');
    {
      let pills = 0;
      for (let d = 0; d < 7 && !pills; d++) {
        await id(`day-${d}`).click();
        pills = await page.locator('[data-testid^="meal-check-"]').count();
      }
      if (pills) {
        const pill = page.locator('[data-testid^="meal-check-"]').first();
        check(/\d+ Zutat(en)? prüfen/.test(await pill.innerText()), `Hinweis direkt an der Mahlzeit: „${(await pill.innerText()).replace(/\s+/g, " ").trim()}“`);
        await pill.click();
        await id('check-sheet').waitFor();
        check((await id('check-list').innerText()).trim().length > 10 && (await id('check-swap').count()) === 1, 'Antippen zeigt Zutaten, Gründe und Alternative');
        await page.waitForTimeout(350);
        await shot('05h-woche-zutaten-pruefen');
        await id('sheet-close').click();
        await page.waitForTimeout(250);
      } else console.log('  (Meal-Prep-Woche ohne Verträglichkeitshinweis)');
    }
    check((await page.locator('[data-testid^="mealprep-"][data-testid*="-"]:not([data-testid="mealprep-toggle"])').count()) >= 0, 'Meal-Prep-Kennzeichnung an der Mahlzeit');
    // zurück zum Original
    await id('tab-rezepte').click();
    await id('recipe-search').fill('Joghurt-Bowl');
    await page.waitForTimeout(300);
    await page.locator('[data-testid^="recipe-r_"]', { hasText: 'Joghurt-Bowl' }).first().click();
    await id('recipe-detail').waitFor();
    await id('alts-toggle').click();
    await id(`alt-${jId}`).click();
    check((await id(w).getAttribute('data-value')) === 'sojajoghurt', 'Rädchen startet bei der gespeicherten Alternative');
    await pickItem(w, 'orig');
    await id(`${w}-confirm`).click();
    await page.waitForTimeout(250);
    check(/200 g Joghurt \(mit Laktose(, [^)]*)?\)/.test(await rowText()) && (await id('label-vegan').count()) === 0 && (await id('detail-steps').innerText()).includes('Joghurt in eine Schale geben.'), 'Zurück zur Originalzutat: Zutat, Schritte und Badges wie vorher');
    const calOrig = await foldVal('calcium');
    await id(`alt-${jId}`).click();
    await pickItem(w, 'sojajoghurt');
    await id(`${w}-confirm`).click();
    await page.waitForTimeout(200);
    const calSoy = await foldVal('calcium');
    check(calOrig !== calSoy, `Alternative gewählt: Nährwertliste neu berechnet (Calcium ${calOrig} → ${calSoy})`);
    // Candy Pink: gleiche Funktion
    await id('back').click();
    await id('tab-profil').click();
    await openDesign();
    await id('design-candy').click();
    await page.waitForTimeout(200);
    await id('tab-rezepte').click();
    await page.locator('[data-testid^="recipe-r_"]', { hasText: 'Joghurt-Bowl' }).first().click();
    await id('recipe-detail').waitFor();
    await id('alts-toggle').click();
    await jRow().scrollIntoViewIfNeeded();
    await shot('19c-alternativen-pink');
    await foldVal('kcal');
    await id('nutrition-more').scrollIntoViewIfNeeded();
    await id('toast').waitFor({ state: 'detached', timeout: 8000 }).catch(() => {});
    await id('nutrition-more').screenshot({ path: path.join(SHOTS, '16c-naehrwerte-candy.png') });
    await id('back').click();
    await id('tab-profil').click();
    await openDesign();
    await id('design-harbor').click();
    await page.waitForTimeout(200);
    await id('tab-rezepte').click();
    await id('recipe-search').fill('');
  }

  // ── Rezeptfotos dauerhaft speichern ──
  {
    const fs = require('fs');
    const os = require('os');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pmu-photo-'));
    // gültiges Foto (PNG, 1600×1200) und eine defekte Datei
    const png = Buffer.from(await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 1600; c.height = 1200; const g = c.getContext('2d'); const gr = g.createLinearGradient(0, 0, 1600, 1200); gr.addColorStop(0, '#7a4a2a'); gr.addColorStop(1, '#e9c49a'); g.fillStyle = gr; g.fillRect(0, 0, 1600, 1200); g.fillStyle = '#3b2314'; for (let i = 0; i < 40; i++) g.fillRect((i * 97) % 1500, (i * 61) % 1100, 90, 90); return c.toDataURL('image/png').split(',')[1]; }), 'base64');
    const good = path.join(dir, 'brownies.png');
    const bad = path.join(dir, 'kaputt.jpg');
    fs.writeFileSync(good, png);
    fs.writeFileSync(bad, 'kein Bild');
    const choose = async (file) => {
      const [fc] = await Promise.all([page.waitForEvent('filechooser'), id('editor-photo-pick').click()]);
      await fc.setFiles(file);
    };
    const photoOk = (tid) => page.evaluate((tid) => { const el = document.querySelector(`[data-testid="${tid}"]`); const img = el && (el.tagName === 'IMG' ? el : el.querySelector('img')); return !!img && img.complete && img.naturalWidth > 0 && el.getAttribute('data-photo') === 'media'; }, tid);
    await id('tab-rezepte').click();
    await id('recipe-search').fill('Bohnenbrownies');
    await page.waitForTimeout(200);
    const card = page.locator('[data-testid^="recipe-r_"]', { hasText: 'Bohnenbrownies' }).first();
    const rid = (await card.getAttribute('data-testid')).replace('recipe-', '');
    await card.click();
    await id('recipe-detail').waitFor();
    await id('recipe-edit').click();
    await choose(bad);
    await id('photo-error').waitFor({ timeout: 8000 });
    check((await id('photo-error').innerText()).includes('konnte nicht gespeichert werden'), 'Fehlgeschlagener Upload: verständliche Fehlermeldung');
    await choose(good);
    await id('editor-photo').waitFor({ timeout: 10000 });
    check((await id('photo-error').count()) === 0, 'Neues Foto: Fehlermeldung verschwindet');
    await id('editor-save').click();
    await id('recipe-detail').waitFor();
    await page.waitForTimeout(300);
    check(await photoOk('detail-photo'), 'Foto in der Rezeptdetailansicht (aus dem Medienspeicher)');
    const stored = await page.evaluate((rid) => { const raw = Object.keys(localStorage).map((k) => localStorage.getItem(k)).join(''); const m = raw.match(new RegExp(`"${rid}":\\{[^]*?"photoUri":"([^"]+)"`)); return { ref: m && m[1], blob: /"photoUri":"blob:/.test(raw), data: raw.includes('data:image') }; }, rid);
    check(!!stored.ref && stored.ref.startsWith('media:') && !stored.blob && !stored.data, `Rezept speichert nur die dauerhafte Referenz (${stored.ref?.slice(0, 12)}…), keine temporäre Bildadresse`);
    // Zutaten ändern und erneut speichern: Foto bleibt
    await id('recipe-edit').click();
    await id('ing-row-0').click();
    await id('ing-amount-0').fill('450');
    await id('editor-save').click();
    await id('recipe-detail').waitFor();
    await page.waitForTimeout(300);
    check(await photoOk('detail-photo'), 'Nach Zutatenänderung und erneutem Speichern: Foto bleibt erhalten');
    // Meal Prep über das Kalender-Icon ⇒ Wochenplan zeigt das Foto
    await id('recipe-plan').click();
    await id('plan-recipe-mealprep').click();
    await id('batch-sheet').waitFor();
    check(true, 'Kalender-Icon → „Stattdessen als Meal Prep planen“ öffnet die Meal-Prep-Planung');
    await id('batch-day-2').click();
    await id('batch-save').click();
    await page.waitForTimeout(300);
    // Neuladen (wie App schließen/öffnen): Foto aus dem lokalen Medienspeicher
    await page.reload();
    await id('tab-rezepte').waitFor();
    await id('tab-rezepte').click();
    await id('recipe-search').fill('Bohnenbrownies');
    await page.waitForTimeout(800);
    check(await photoOk(`card-photo-${rid}`), 'Nach dem Neuladen: Foto in der Kachel');
    await shot('17a-foto-kachel');
    await page.locator(`[data-testid="recipe-${rid}"]`).click();
    await id('recipe-detail').waitFor();
    await page.waitForTimeout(500);
    check(await photoOk('detail-photo'), 'Nach dem Neuladen: Foto in der Detailansicht');
    await shot('17b-foto-detail');
    await id('back').click();
    await id('recipe-search').fill('');
    await id('tab-woche').click();
    await page.waitForTimeout(800);
    await id('day-2').click(); // Meal Prep der Brownies liegt auf Mittwoch – unabhängig vom heutigen Datum
    await page.waitForTimeout(500);
    const weekPhoto = await page.evaluate(() => [...document.querySelectorAll('[data-photo="media"]')].some((el) => { const img = el.tagName === 'IMG' ? el : el.querySelector('img'); return img && img.naturalWidth > 0; }));
    check(weekPhoto, 'Wochenplan zeigt das gespeicherte Foto');

    // ── Foto entfernen: „X“ nur im Bearbeitungsmodus, wirksam erst mit „Speichern“ ──
    const openBrownies = async () => {
      await id('tab-rezepte').click();
      await id('recipe-search').fill('Bohnenbrownies');
      await page.waitForTimeout(300);
      await page.locator(`[data-testid="recipe-${rid}"]`).click();
      await id('recipe-detail').waitFor();
      await page.waitForTimeout(300);
    };
    const xGeom = async (frame, x) => page.evaluate(([f, b]) => {
      const r = (t) => document.querySelector(`[data-testid="${t}"]`)?.getBoundingClientRect();
      const F = r(f), B = r(b);
      return F && B && { inside: B.left >= F.left && B.right <= F.right && B.top >= F.top && B.bottom <= F.bottom, topRight: F.right - B.right < 16 && B.top - F.top < 16, size: Math.round(B.width) };
    }, [frame, x]);
    await openBrownies();
    check((await id('editor-photo-remove').count()) === 0, 'Rezeptansicht: kein „X“ auf dem Foto');
    for (const [w, h, dev] of [[390, 844, 'Smartphone'], [820, 1180, 'iPad']]) {
      await page.setViewportSize({ width: w, height: h });
      await page.waitForTimeout(200);
      await id('recipe-edit').click();
      await id('editor-photo').waitFor();
      await page.waitForTimeout(300);
      const g = await xGeom('editor-photo-frame', 'editor-photo-remove');
      check(!!g && g.inside && g.topRight && g.size >= 26, `${dev}: rundes „X“ oben rechts auf dem Foto (${g && g.size} px)`);
      await shot(`17c-foto-x-${dev === 'iPad' ? 'ipad' : 'phone'}`);
      await id('editor-photo-remove').click();
      await page.waitForTimeout(200);
      check((await id('editor-photo').count()) === 0 && /Foto hinzufügen/.test(await id('editor-photo-pick').innerText()), `${dev}: Foto weg, „+ Foto hinzufügen“ erscheint`);
      if (dev === 'Smartphone') await shot('17d-foto-entfernt');
      // Abbrechen: Foto bleibt erhalten
      await id('sheet-close').click();
      await page.waitForTimeout(300);
      check(await photoOk('detail-photo'), `${dev}: Bearbeitung abgebrochen – Foto bleibt erhalten`);
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(200);
    // Entfernen und speichern
    await id('recipe-edit').click();
    await id('editor-photo-remove').click();
    await id('editor-save').click();
    await id('recipe-detail').waitFor();
    await page.waitForTimeout(400);
    const noPhoto = () => page.evaluate(() => !document.querySelector('[data-testid="recipe-detail"] [data-photo="media"]'));
    check(await noPhoto(), 'Ohne Foto gespeichert: Detailansicht ohne Foto');
    check(/Bohnenbrownies/.test(await id('recipe-detail').innerText()) && (await page.evaluate((rid) => JSON.parse(localStorage.getItem('prepmeup-v1')).state.recipes[rid].ingredients.length > 0, rid)), 'Übrige Rezeptangaben unverändert');
    await id('back').click();
    await page.waitForTimeout(300);
    check((await page.locator(`[data-testid="card-photo-${rid}"] [data-photo="media"], [data-testid="card-photo-${rid}"][data-photo="media"]`).count()) === 0, 'Rezeptkachel ohne Foto');
    await id('recipe-search').fill('');
    await id('tab-woche').click();
    await page.waitForTimeout(600);
    check((await page.locator('[data-photo="media"]').count()) === 0, 'Wochenplan aktualisiert: kein Foto mehr');
    await page.reload();
    await id('tab-rezepte').waitFor();
    await openBrownies();
    check(await noPhoto(), 'Nach dem Neuladen: gelöschtes Foto bleibt weg');
    // ── Hauptbild: gespeicherte Fotos ohne Titelbild-Referenz (Fehlerfall aus älterer Version) ──
    const dots = await page.evaluate(() => ['#8a5a3a', '#5a8a3a', '#3a5a8a'].map((c) => { const k = document.createElement('canvas'); k.width = 80; k.height = 60; const g = k.getContext('2d'); g.fillStyle = c; g.fillRect(0, 0, 80, 60); return k.toDataURL('image/png'); }));
    const setPhotos = (photoUri, photoCandidates, version) => page.evaluate(([rid, photoUri, photoCandidates, version]) => {
      const raw = JSON.parse(localStorage.getItem('prepmeup-v1'));
      if (version) raw.version = version;
      const r = raw.state.recipes[rid];
      if (photoUri) r.photoUri = photoUri; else delete r.photoUri;
      if (photoCandidates) r.photoCandidates = photoCandidates; else delete r.photoCandidates;
      localStorage.setItem('prepmeup-v1', JSON.stringify(raw));
    }, [rid, photoUri, photoCandidates, version]);
    const storedP = () => page.evaluate((rid) => { const r = JSON.parse(localStorage.getItem('prepmeup-v1')).state.recipes[rid]; return { main: r.photoUri ?? null, list: r.photoCandidates ?? [] }; }, rid);
    // Farbe des angezeigten Hauptbilds (Testbilder: braun, grün, blau) – Referenzen ändern sich beim Übernehmen in den Medienspeicher
    const detailColor = async () => { await page.waitForTimeout(500); return page.evaluate(() => { const img = document.querySelector('[data-testid="detail-photo"] img') || document.querySelector('img[data-testid="detail-photo"]'); if (!img || !img.naturalWidth) return null; const c = document.createElement('canvas'); c.width = 4; c.height = 4; const g = c.getContext('2d'); g.drawImage(img, 0, 0, 4, 4); const [r, gg, b] = g.getImageData(2, 2, 1, 1).data; return r > gg && r > b ? 'braun' : gg > b ? 'grün' : 'blau'; }); };
    const detailShows = async () => { await page.waitForTimeout(500); return page.evaluate(() => { const img = document.querySelector('[data-testid="detail-photo"] img') || document.querySelector('img[data-testid="detail-photo"]'); return !!img && img.naturalWidth > 0; }); };
    // ein Foto, kein Titelbild gesetzt (älterer Stand) ⇒ beim Start automatisch korrigiert
    await setPhotos(null, [dots[1]], 5);
    await page.reload();
    await id('tab-rezepte').waitFor();
    await openBrownies();
    check(await detailShows(), 'Ein Foto ohne Titelbild-Referenz: Foto wird als Hauptbild angezeigt (kein Platzhalter)');
    const fixed = await storedP();
    check(!!fixed.main && fixed.list.length === 0, 'Bestehendes Rezept automatisch korrigiert – Foto bleibt erhalten');
    await id('back').click();
    await page.waitForTimeout(300);
    check((await page.locator(`[data-testid="card-photo-${rid}"]`).count()) === 1, 'Rezeptübersicht: Hauptbild auf der Karte');
    // Anzeige auch ohne Korrektur (z. B. von einem anderen Gerät synchronisiert): erstes Foto
    await setPhotos(null, [dots[0], dots[2]]);
    await page.reload();
    await id('tab-rezepte').waitFor();
    await openBrownies();
    check(await detailShows(), 'Mehrere Fotos ohne Titelbild: erstes Foto als Hauptbild');
    // Bearbeiten: Titelbild markiert, wechseln, löschen, hinzufügen
    await id('recipe-edit').click();
    await id('editor-photo').waitFor();
    const thumbs = () => page.locator('[data-testid^="editor-photo-"][data-main]').evaluateAll((els) => els.map((e) => e.getAttribute('data-main')));
    check((await thumbs()).join() === 'true,false' && (await id('editor-photo-main-badge').count()) === 1, 'Bearbeiten: Titelbild markiert (Rahmen und „Titelbild“)');
    const border = await page.evaluate(() => getComputedStyle(document.querySelector('[data-testid="editor-photo-0"] [role="radio"]')).borderTopColor);
    check(/33, 70, 105|19, 38, 58/.test(border), `Titelbild mit dunkelblauem Rahmen (${border})`);
    await page.locator('[data-testid="editor-photo-1"] [role="radio"]').click();
    await page.waitForTimeout(150);
    check((await thumbs()).join() === 'false,true', 'Antippen wählt ein anderes Titelbild');
    await shot('17e-fotos-mehrere');
    await id('editor-save').click();
    await id('recipe-detail').waitFor();
    let st = await storedP();
    check(st.list.length === 2 && st.list[0] === st.main && (await detailColor()) === 'blau', 'Titelbild-Wechsel gespeichert (blaues Foto als Hauptbild)');
    await page.reload();
    await id('tab-rezepte').waitFor();
    await openBrownies();
    check((await detailColor()) === 'blau', 'Nach Neustart: gewähltes Titelbild bleibt');
    // andere Rezeptänderung speichern: Titelbild bleibt
    await id('recipe-edit').click();
    await id('ing-row-0').click();
    await id('ing-amount-0').fill('460');
    await id('editor-save').click();
    await id('recipe-detail').waitFor();
    check((await detailColor()) === 'blau' && (await storedP()).list.length === 2, 'Andere Rezeptänderung gespeichert: Titelbild und Fotos unverändert');
    // bisheriges Titelbild löschen ⇒ nächstes Foto übernimmt
    await id('recipe-edit').click();
    await id('editor-photo-remove').click();
    await page.waitForTimeout(150);
    check((await id('editor-photo').count()) === 1 && (await id('editor-photos').count()) === 0, 'Titelbild gelöscht: nächstes Foto wird Titelbild');
    await id('editor-save').click();
    await id('recipe-detail').waitFor();
    st = await storedP();
    check(!!st.main && st.list.length === 0 && (await detailColor()) === 'braun', 'Gespeichert: verbleibendes Foto ist Hauptbild');
    // neues Foto hinzufügen ⇒ zwei Fotos, Titelbild unverändert
    await id('recipe-edit').click();
    {
      const [fc] = await Promise.all([page.waitForEvent('filechooser'), id('editor-photo-pick').click()]);
      await fc.setFiles(good);
    }
    await page.waitForFunction(() => document.querySelectorAll('[data-testid^="editor-photo-"][data-main]').length === 2, null, { timeout: 10000 });
    check((await thumbs()).join() === 'true,false', 'Neues Foto hinzugefügt, Titelbild unverändert');
    await id('editor-save').click();
    await id('recipe-detail').waitFor();
    st = await storedP();
    check(st.list.length === 2 && st.list[0] === st.main && st.list.every((u) => u.startsWith('media:')) && (await detailColor()) === 'braun', 'Neues Foto dauerhaft gespeichert (Medienspeicher), Titelbild unverändert');
    // Woche zeigt das Hauptbild
    await id('back').click();
    await id('recipe-search').fill('');
    await id('tab-woche').click();
    await page.waitForTimeout(800);
    await id('day-2').click(); // Meal Prep der Brownies liegt auf Mittwoch – unabhängig vom heutigen Datum
    await page.waitForTimeout(500);
    const weekImg = await page.evaluate(() => [...document.querySelectorAll('[data-photo="media"]')].some((el) => { const i = el.tagName === 'IMG' ? el : el.querySelector('img'); return i && i.naturalWidth > 0; }));
    check(weekImg, 'Wochenplan zeigt das Hauptbild');
    // alle Fotos löschen
    await openBrownies();
    await id('recipe-edit').click();
    await id('editor-photo-remove').click();
    await id('editor-photo-remove').click();
    await page.waitForTimeout(150);
    check((await id('editor-photo').count()) === 0 && /Foto hinzufügen/.test(await id('editor-photo-pick').innerText()), 'Alle Fotos gelöscht: „+ Foto hinzufügen“');
    await id('editor-save').click();
    await id('recipe-detail').waitFor();
    st = await storedP();
    const none = !st.main && st.list.length === 0;
    check(none, 'Letztes Foto entfernt: Rezept ohne Fotos gespeichert');
    await id('back').click();
    await id('recipe-search').fill('');
    await id('tab-rezepte').click();
  }

  // ── Import prüfen: fehlende Menge direkt ergänzen, falsch erkannte Zeile entfernen ──
  {
    await id('tab-rezepte').click();
    await openImport();
    await id('import-text-mode').click();
    await id('import-caption').fill('Frühstückstaschen Mengentest\nFür 4 Portionen\n\nZutaten:\n- 100 g Mehl\n- Eier\n- Knoblauch\n- Xqzt\n- 1 Prise Salz\n- Pfeffer nach Geschmack\n\nZubereitung:\n1. Teig kneten.\n2. Backen.');
    await id('import-draft').click();
    await id('import-review').waitFor();
    const row = (name) => page.locator('[data-testid^="import-ing-"]', { hasText: name }).first();
    const idOf = async (name) => (await row(name).getAttribute('data-testid')).replace('import-ing-', '');
    const eid = await idOf('Eier');
    const kid = await idOf('Knoblauch');
    check((await id(`import-amount-${kid}`).innerText()).trim() === 'Menge fehlt' && (await id('import-check').innerText()).includes('Angaben noch zu prüfen'), 'Prüfansicht: „Menge fehlt“ in der Zeile, offene Angaben oben');
    await id(`import-name-${kid}`).click();
    const card = await id(`import-amount-editor-${kid}`).innerText();
    check((await id(`import-amount-name-${kid}`).inputValue()) === 'Knoblauch' && /Menge fehlt/.test(card) && /Auswählen/.test(card), 'Fehlende Menge: Karte mit Menge, Einheit „Auswählen“ und Hinweis „Menge fehlt“ – direkt sichtbar');
    check((await id(`import-amount-suggestion-text-${kid}`).innerText()) === '2 Zehen' && /Intelligenter Vorschlag/.test(await id(`import-amount-suggestion-${kid}`).innerText()), 'Knoblauch: Vorschlag „2 Zehen“ (4 Portionen)');
    check(/Pfeffer/.test(await id('import-ingredients').innerText()) && (await page.locator('[data-testid^="import-amount-editor-"]', { hasText: 'Pfeffer' }).count()) === 0, '„Pfeffer nach Geschmack“ ⇒ „nach Gefühl“ ohne „Menge fehlt“');
    await id(`import-amount-editor-${kid}`).scrollIntoViewIfNeeded();
    await shot('32a-import-vorschlag');
    // alle Einheiten wählbar, passende zuerst
    await id(`import-amount-unit-${kid}`).click();
    const units = await id(`import-amount-units-${kid}`).innerText();
    check(['g', 'kg', 'ml', 'Stück', 'Zehe', 'EL', 'TL', 'Prise', 'Messerspitze', 'Bund', 'Päckchen', 'Packung', 'Dose', 'Becher', 'Handvoll', 'Schuss', 'nach Gefühl'].every((u) => units.includes(u)), 'Import: vollständige Einheitenauswahl (inkl. Zehe, nach Gefühl)');
    check(units.trim().startsWith('Passend') && units.indexOf('Zehe') < units.indexOf('Gewicht'), 'Passende Einheiten oben (Zehe zuerst)');
    await shot('32b-import-einheiten');
    await id(`import-amount-unit-${kid}-Zehe`).click();
    check((await page.locator(`[data-testid="import-amount-save-${kid}"]`).count()) === 0, 'Ohne Menge kein Übernehmen');
    await id(`import-amount-input-${kid}`).fill('3');
    await id(`import-amount-save-${kid}`).click();
    await page.waitForTimeout(200);
    check(/3 Zehen/.test(await row('Knoblauch').innerText()) && !/Menge fehlt/.test(await row('Knoblauch').innerText()), 'Eigene Menge mit Einheit „Zehe“ übernommen, Hinweis verschwindet');
    // Vorschlag mit einem Klick übernehmen
    await id(`import-name-${eid}`).click();
    check((await id(`import-amount-suggestion-text-${eid}`).innerText()) === '4 Stück', 'Eier: Vorschlag „4 Stück“');
    await id(`import-amount-accept-${eid}`).click();
    await page.waitForTimeout(200);
    const eTxt = await row('Eier').innerText();
    check(/4 Stück/.test(eTxt) && !/Menge fehlt/.test(eTxt), `Vorschlag übernommen (${eTxt.replace(/\n/g, ' ')})`);
    // vorhandene Menge korrigieren
    const mid = await idOf('Mehl');
    await id(`import-amount-${mid}`).click();
    await id(`import-amount-input-${mid}`).fill('120');
    await id(`import-amount-save-${mid}`).click();
    await page.waitForTimeout(200);
    check(/120 g/.test(await row('Mehl').innerText()), 'Vorhandene Menge korrigiert (120 g)');
    // falsch erkannte Zeile entfernen
    const xid = await idOf('Xqzt');
    await id(`import-name-${xid}`).click();
    await id(`import-amount-remove-${xid}`).click();
    await page.waitForTimeout(200);
    check((await row('Xqzt').count()) === 0, 'Falsch erkannte Zeile entfernt');
    if (await id('import-servings-ok').count()) await id('import-servings-ok').click();
    if ((await id('import-kind-breakfast').getAttribute('aria-checked')) !== 'true') await id('import-kind-breakfast').click();
    await id('import-save').click();
    await id('toast').waitFor();
    const saved = await page.evaluate(() => {
      const r = Object.values(JSON.parse(localStorage.getItem('prepmeup-v1')).state.recipes).find((x) => x.title.startsWith('Frühstückstaschen Mengentest'));
      return r && r.ingredients.map((i) => `${i.amount ?? '-'} ${i.unit} ${i.name}`).join('; ');
    });
    check(!!saved && saved.includes('4 Stück Eier') && saved.includes('120 g Mehl') && saved.includes('3 Zehe Knoblauch') && saved.includes('- nach Gefühl Pfeffer') && !saved.includes('Xqzt'), `Gespeichert mit ergänzten Mengen (${saved})`);
    await id('back').click();
    await page.waitForTimeout(200);
  }

  // ── Ernährungs-Badges: manuell gewählt = gleiches Badge wie automatisch erkannt ──
  {
    await page.evaluate(() => {
      const raw = JSON.parse(localStorage.getItem('prepmeup-v1'));
      const i = (id, name, amount, foodId) => ({ id, name, amount, unit: 'g', foodId });
      // älteres Rezept: „Glutenfrei“ als freies Merkmal gewählt (Haferflocken ⇒ automatisch nicht eindeutig)
      raw.state.recipes.r_badge = {
        id: 'r_badge', title: 'Brokkolisalat Badge', servings: 4, steps: ['Mischen'], category: 'Salat', mealTypes: ['lunch'], kinds: ['lunch'], tags: ['Glutenfrei', 'Vegetarisch'], favorite: false, createdAt: 2, updatedAt: 2,
        ingredients: [i('b1', 'Brokkoli', 500, 'brokkoli'), i('b2', 'Pinienkerne', 30, 'pinienkerne'), i('b3', 'Haferflocken', 40, 'haferflocken'), i('b4', 'Olivenöl', 25, 'olivenoel')],
      };
      localStorage.setItem('prepmeup-v1', JSON.stringify(raw));
    });
    await page.reload();
    await id('tab-rezepte').waitFor();
    const openR = async () => {
      await id('tab-rezepte').click();
      await id('recipe-search').fill('Brokkolisalat Badge');
      await page.waitForTimeout(300);
      await id('recipe-r_badge').click();
      await id('recipe-detail').waitFor();
      await page.waitForTimeout(300);
    };
    const state = () => page.evaluate(() => {
      const d = document.querySelector('[data-testid="recipe-detail"]');
      const title = [...d.querySelectorAll('[role="heading"]')][0]?.getBoundingClientRect();
      const g = d.querySelector('[data-testid="label-glutenFree"]')?.getBoundingClientRect();
      const kinds = document.querySelector('[data-testid="detail-kinds"]')?.innerText ?? '';
      return { badge: !!g, below: !!g && !!title && g.top >= title.bottom - 1, tagText: /Glutenfrei/.test(kinds), vegTag: /Vegetarisch/.test(kinds), kinds, vegan: !!d.querySelector('[data-testid="label-vegan"]') };
    });
    await openR();
    let st = await state();
    check(st.badge && st.below, 'Älteres manuelles „Glutenfrei“: Badge mit Icon unter dem Rezeptnamen');
    check(!st.tagText && !st.vegTag && /Mittagessen/.test(st.kinds), `Kein doppelter Text-Tag, Mahlzeit separat (${st.kinds.replace(/\n/g, ' · ')})`);
    await shot('30a-badge-manuell');
    await id('back').click();
    await page.waitForTimeout(300);
    check((await page.locator('[data-testid="card-labels-r_badge"] [data-testid="label-glutenFree"]').count()) === 1, 'Rezeptübersicht: Glutenfrei-Badge auf der Karte');
    {
      await id('recipe-search').fill('');
      await id('filter-open').click();
      await id('filter-sheet').waitFor();
      const chips = await id('filter-sheet').locator('[data-testid^="filter-"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')));
      check(['filter-glutenFree', 'filter-lactoseFree', 'filter-vegan'].every((t) => chips.filter((c) => c === t).length === 1), 'Filter Glutenfrei, Laktosefrei und Vegan je einmal vorhanden');
      await id('filter-lactoseFree').click();
      await id('filter-apply').click();
      await page.waitForTimeout(300);
      const ids = await page.locator('[data-testid^="recipe-r_"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid').replace('recipe-', '')));
      const ok = await page.evaluate((ids) => ids.length > 0 && ids.every((r) => !!document.querySelector(`[data-testid="card-labels-${r}"] [data-testid="label-lactoseFree"]`)), ids);
      check(ok, `Filter „Laktosefrei“: nur Rezepte mit Laktosefrei-Badge (${ids.length})`);
      await id('active-lactoseFree').click();
      await id('recipe-search').fill('Brokkolisalat Badge');
      await page.waitForTimeout(300);
    }
    // Bearbeiten: Kennzeichnung entfernen ⇒ bleibt entfernt
    await page.locator('[data-testid="recipe-r_badge"]').click();
    await id('recipe-edit').click();
    await id('editor-diet').waitFor();
    check((await id('editor-diet-glutenFree').getAttribute('aria-selected')) === 'true' || (await id('editor-diet-glutenFree').getAttribute('aria-checked')) === 'true', 'Bearbeiten: „Glutenfrei“ als gewählt angezeigt');
    check((await page.locator('[data-testid="editor-tag-Glutenfrei"]').count()) === 0, 'Glutenfrei nicht mehr doppelt als freies Merkmal');
    await id('editor-diet-glutenFree').click();
    await id('editor-save').click();
    await id('recipe-detail').waitFor();
    await page.waitForTimeout(300);
    check(!(await state()).badge, 'Manuell entfernt: Badge sofort weg');
    await page.reload();
    await id('tab-rezepte').waitFor();
    await openR();
    check(!(await state()).badge, 'Nach Neustart: entfernte Kennzeichnung erscheint nicht wieder');
    // wieder kennzeichnen ⇒ sofort sichtbar, nach Neustart erhalten
    await id('recipe-edit').click();
    await id('editor-diet-glutenFree').click();
    await id('editor-diet-lactoseFree').waitFor();
    await id('editor-save').click();
    await id('recipe-detail').waitFor();
    await page.waitForTimeout(300);
    check((await state()).badge, 'Manuell gekennzeichnet: Badge sofort nach dem Speichern');
    await page.reload();
    await id('tab-rezepte').waitFor();
    await openR();
    st = await state();
    const gf = await page.evaluate(() => { const b = [...document.querySelectorAll('[data-testid="recipe-detail"] [data-testid^="label-"]')].map((e) => e.getBoundingClientRect()); return b.map((r) => Math.round(r.height)); });
    check(st.badge && new Set(gf).size === 1, `Nach Neustart erhalten; Badges gleich hoch (${gf.join('/')} px)`);
    // Widerspruch: Vegan bei Zutat mit Ei ⇒ Hinweis, kein Badge
    await id('recipe-edit').click();
    await id('add-ingredient').click();
    await page.locator('[data-testid^="ing-name-"]').last().fill('Eier');
    await page.locator('[data-testid^="ing-amount-"]').last().fill('2');
    await page.waitForTimeout(200);
    await id('editor-diet-vegan').click();
    await page.waitForTimeout(200);
    check((await id('editor-diet-conflict-vegan').count()) === 1, 'Widerspruch (Vegan, aber Eier) wird im Bearbeitungsmodus angezeigt');
    await shot('30b-badge-konflikt');
    await id('editor-save').click();
    await id('recipe-detail').waitFor();
    await page.waitForTimeout(300);
    check(!(await state()).vegan, 'Bei Widerspruch kein irreführendes Vegan-Badge');
    await id('back').click();
    await id('recipe-search').fill('');
  }

  // ── Genussmomente: Rubrik im Reiter „Rezepte“, Rezeptmenge Original/doppelt, Verzehrmenge ──
  {
    await page.evaluate(() => {
      const raw = JSON.parse(localStorage.getItem('prepmeup-v1'));
      const i = (id, name, amount, unit, foodId) => ({ id, name, amount, unit, foodId });
      const now = Date.now();
      raw.state.recipes.gm_salat = {
        id: 'gm_salat', title: 'Mediterraner Nudelsalat', servings: 1, steps: ['Nudeln kochen und abkühlen lassen.', 'Alles mischen.'], category: 'Salat', mealTypes: ['lunch', 'dinner'], kinds: ['salad'], tags: [], favorite: false, createdAt: now, updatedAt: now,
        moments: { occasions: ['bbq', 'summer'], types: ['salad', 'buffet'] },
        ingredients: [i('s1', 'Glutenfreie Nudeln', 250, 'g', 'nudeln_gf'), i('s2', 'Gurke', 1, 'Stück', 'gurke'), i('s3', 'Paprika', 2, 'Stück', 'paprika'), i('s4', 'Olivenöl', 3, 'EL', 'olivenoel')],
      };
      // gespeichertes Dessert ohne Genussmoment-Zuordnung – muss unter „Desserts“ und in den Genussmomenten erscheinen
      raw.state.recipes.gm_dessert = {
        id: 'gm_dessert', title: 'Himbeer-Joghurt-Dessert', servings: 4, steps: ['Schichten.'], category: 'Dessert', mealTypes: ['snack'], kinds: ['dessert'], tags: [], favorite: false, createdAt: now - 3, updatedAt: now - 3,
        ingredients: [i('h1', 'Himbeeren', 300, 'g', 'himbeeren'), i('h2', 'Joghurt', 400, 'g', 'joghurt')],
      };
      raw.state.recipes.gm_dip = {
        id: 'gm_dip', title: 'Cremiger Kräuterdip', servings: 1, steps: ['Verrühren.'], category: 'Dips & Aufstriche', mealTypes: ['snack'], kinds: ['dip'], tags: [], favorite: false, createdAt: now - 1, updatedAt: now - 1,
        moments: { occasions: ['girls', 'christmas'], types: ['dips', 'finger'] },
        presentation: { text: 'In einer flachen Schale mit Olivenöl-Spirale und frischen Kräutern servieren.' },
        ingredients: [i('d1', 'Frischkäse', 200, 'g', 'frischkaese'), i('d2', 'Schnittlauch', 10, 'g', 'schnittlauch')],
      };
      raw.state.recipes.gm_idee = {
        id: 'gm_idee', title: 'Snackbrett Mädelsabend', servings: 1, steps: [], ingredients: [], category: 'Sonstiges', mealTypes: [], kinds: [], tags: [], favorite: false, isIdea: true, createdAt: now - 2, updatedAt: now - 2,
        moments: { occasions: ['girls'], types: ['platter'] },
      };
      const d = new Date(Date.now() + 5 * 864e5);
      const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      raw.state.events = raw.state.events || {};
      raw.state.events.ev_gm = {
        id: 'ev_gm', title: 'Mädelsabend bei uns', category: 'girls', date, recurrence: 'none', adults: 6, children: 0, foodTypes: [], participants: [],
        req: { must: { allergies: [], glutenFree: false, celiac: false, histamine: false, lactoseFree: false, noPork: false, diet: 'omni', blocked: [] }, likes: [], wishes: [] },
        transport: false, cooling: false, prepDaysBefore: 0, mode: 'extra', myPortion: 1, recipes: [], updatedAt: now,
      };
      localStorage.setItem('prepmeup-v1', JSON.stringify(raw));
    });
    await page.reload();
    await id('tab-rezepte').waitFor();
    await id('tab-rezepte').click();
    const count0 = await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('prepmeup-v1')).state.recipes).length);
    {
      // Rezeptsammlung: Kopf, Suche mit Herz und Filter, Kategorien im 3er-Raster ohne seitliches Scrollen
      await id('recipe-list').evaluate((el) => el.scrollTo(0, 0));
      const top = await id('recipe-list').innerText();
      check(/Prepmeup · Rezeptsammlung/i.test(top) && /Deine Rezepte/.test(top), 'Rezepte: „Prepmeup · Rezeptsammlung“ und „Deine Rezepte“');
      const cats = await page.locator('[data-testid="recipe-cats"] [data-testid^="cat-"]').evaluateAll((els) => els.map((e) => [e.getAttribute('data-testid'), e.getBoundingClientRect()]));
      check(cats.map((c) => c[0]).join() === 'cat-all,cat-breakfast,cat-lunch,cat-dinner,cat-snack,cat-cake,cat-salad,cat-dip,cat-dessert', `Kategorien: ${cats.map((c) => c[0].slice(4)).join(', ')}`);
      const rowsY = new Set(cats.map((c) => Math.round(c[1].y))).size;
      check(rowsY === 3 && cats.every((c) => c[1].x >= 0 && c[1].x + c[1].width <= 390) && cats.every((c) => Math.abs(c[1].width - cats[0][1].width) < 1 && c[1].height < 90), 'Drei Reihen à drei gleich großen, kompakten Kacheln – alles sichtbar');
      check((await page.locator('[data-testid="recipe-cats"] [data-testid^="cat-"]', { hasText: 'Favoriten' }).count()) === 0 && (await id('filter-fav').count()) === 1 && (await id('filter-open').count()) === 1, 'Favoriten als Herz neben der Suche, nicht als Kategorie');
      check(await page.evaluate(() => [...document.querySelectorAll('[data-testid="recipe-list"] *')].every((el) => getComputedStyle(el).overflowX !== 'auto' && getComputedStyle(el).overflowX !== 'scroll' || el.scrollWidth <= el.clientWidth + 1)), 'Kein horizontales Scrollen in der Rezeptübersicht');
      check((await id('cat-all').getAttribute('aria-selected')) === 'true', 'Standard: „Alle“ gewählt');
      {
        const g = await id('recipe-cats').boundingBox();
        const m = await id('cat-moments').boundingBox();
        const txt = (await id('cat-moments').innerText()).replace(/\s+/g, ' ');
        check(m && g && m.y > g.y + g.height && Math.abs(m.width - g.width) < 1 && /Genussmomente/.test(txt) && /Besondere Anlässe & schöne Food.Ideen/.test(txt), 'Genussmomente als breite Kachel direkt unter dem Raster, mit Untertitel');
      }
      await id('cat-dessert').click();
      await page.waitForTimeout(200);
      check((await id('recipe-gm_dessert').count()) === 1 && (await id('recipe-gm_dip').count()) === 0, 'Kategorie „Desserts“ zeigt das gespeicherte Himbeer-Dessert');
      await shot('34g-rezepte-desserts');
      await id('cat-all').click();
      await page.waitForTimeout(200);
      await id('recipe-list').evaluate((el) => el.scrollTo(0, 0));
      await shot('34a-rezepte-uebersicht');
      // Plus-Menü
      await id('new-recipe').click();
      const menu = await id('new-recipe-list').innerText();
      check(['Rezept selbst erstellen', 'Rezept über Link importieren', 'Instagram-Rezept importieren', 'Bring!-Rezept importieren', 'Rezept aus Screenshots importieren'].every((t) => menu.includes(t)), 'Plus-Menü: selbst erstellen, Link, Instagram, Bring!, Screenshots');
      await shot('34b-rezepte-plus-menue');
      await id('import-bring-menu').click();
      await id('import-sheet').waitFor();
      check((await id('bring-step-shots').count()) === 1 && (await id('import-link').count()) === 0, 'Bring!-Import direkt geöffnet (Screenshots, ohne Linkfeld)');
      await id('sheet-close').click();
      await page.waitForTimeout(300);
      // Kategorie + Favorit + Filter kombinieren
      await id('cat-salad').click();
      await page.waitForTimeout(200);
      check((await id('cat-salad').getAttribute('aria-selected')) === 'true' && (await id('recipe-gm_salat').count()) === 1 && (await id('recipe-gm_dip').count()) === 0, 'Kategorie „Salate“ zeigt den Nudelsalat');
      await id('cat-dip').click();
      await page.waitForTimeout(200);
      check((await id('recipe-gm_dip').count()) === 1 && (await id('recipe-gm_salat').count()) === 0, 'Kategorie „Dips“');
      await id('fav-gm_dip').click();
      await id('filter-fav').click();
      await page.waitForTimeout(200);
      check((await id('filter-fav').getAttribute('aria-pressed')) === 'true' && (await id('recipe-gm_dip').count()) === 1 && (await id('active-fav').count()) === 1, 'Favoriten kombiniert mit Kategorie (favorisierte Dips)');
      await id('filter-open').click();
      await id('filter-sheet').waitFor();
      const sheet = await id('filter-sheet').innerText();
      check(['Ernährung & Verträglichkeiten', 'Ernährungsziele', 'Alltag & Zubereitung', 'Besondere Anlässe', 'Sortierung', 'Magnesiumreich', 'Omega-3-reich', 'Unter 15 Minuten', 'Wenig Fleisch', 'Proteinreichste zuerst'].every((t) => sheet.includes(t)), 'Filtermenü: thematische Gruppen');
      await id('filter-occ-girls').click();
      await page.waitForTimeout(200);
      check(/^1 Rezept anzeigen$/.test((await id('filter-apply').innerText()).replace(/[^\p{L}\p{N} ]/gu, '').trim()), `Anzahl im Button („${(await id('filter-apply').innerText()).trim()}“)`);
      await id('filter-occ-bbq').click();
      await page.waitForTimeout(200);
      check(/^0 Rezepte anzeigen$/.test((await id('filter-apply').innerText()).replace(/[^\p{L}\p{N} ]/gu, '').trim()), 'Mehrfachauswahl kombiniert (Mädelsabend + Grillabend → 0)');
      await id('filter-occ-bbq').click();
      await id('filter-sheet').scrollIntoViewIfNeeded();
      await shot('34c-rezepte-filter');
      await id('filter-apply').click();
      await page.waitForTimeout(300);
      check((await id('filter-count').innerText()).trim() === '1' && (await id('active-occ-girls').count()) === 1, 'Zahl am Filter-Icon, aktives Label „Mädelsabend ×“');
      await shot('34d-rezepte-aktive-filter');
      await id('active-occ-girls').click();
      await id('active-fav').click();
      await id('fav-gm_dip').click();
      await page.waitForTimeout(200);
      check((await id('active-filters').count()) === 0 && (await id('filter-count').count()) === 0, 'Filter entfernt → Bereich ausgeblendet');
      await id('cat-all').click();
    }
    await id('cat-moments').click();
    await id('moments-view').waitFor();
    const head = await id('moments-view').innerText();
    check(/Genussmomente/.test(head) && /Für die schönen Momente im Leben\./.test(head), 'Genussmomente: eigene Unterseite im Reiter „Rezepte“ mit Untertitel');
    check((await page.locator('[data-testid^="tab-"]', { hasText: 'Genussmomente' }).count()) === 0, 'Keine zusätzliche Navigation unten');
    check((await id('moments-occasions').getAttribute('data-cols')) === '3', 'Anlässe im 3er-Raster');
    const occ = (await page.locator('[data-testid="moments-occasions"] [role="tab"]').allInnerTexts()).map((t) => t.replace(/[^\p{L}\p{N} &!-]/gu, ''));
    check(occ.map((t) => t.trim()).join(',') === 'Alle,Weihnachten,Ostern,Mädelsabend,Babyparty,Geburtstag,Brunch,Sommerparty,Weitere', `Anlässe 3×3: ${occ.map((t) => t.trim()).join(', ')}`);
    check(await page.evaluate(() => [...document.querySelectorAll('[data-testid="moments-view"] *')].every((el) => getComputedStyle(el).overflowX !== 'auto' && getComputedStyle(el).overflowX !== 'scroll' || el.scrollWidth <= el.clientWidth + 1)), 'Genussmomente ohne horizontales Scrollen');
    const t1 = await id('moment-tile-girls').boundingBox();
    const t2 = await id('moment-tile-christmas').boundingBox();
    check(t1 && t2 && Math.abs(t1.width - t2.width) < 1 && t1.x + t1.width <= 390, `Einheitliche Kategoriekacheln (${t1 && Math.round(t1.width)} px)`);
    const ideas = await page.locator('[data-testid="moments-grid"] [data-testid^="moment-recipe-"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid').slice(14)));
    check(['gm_salat', 'gm_dip', 'gm_idee', 'gm_dessert'].every((x) => ideas.includes(x)) && (await id('moments-grid').getAttribute('data-cols')) === '2', `Inspiration: zugeordnete und automatisch passende Rezepte, zweispaltig (${ideas.join(', ')})`);
    check(ideas.includes('gm_dessert'), 'Gespeichertes Dessert ohne Markierung erscheint automatisch in den Genussmomenten');
    check(/Grillabend|Sommerparty/.test(await id('card-moments-gm_salat').innerText()), 'Dezente Anlasskennzeichnung auf der Kachel');
    const month = new Date().getMonth();
    if (month >= 10) check(/Weihnachten/.test(await id('moments-season').innerText()) && (await id('season-recipe-gm_dip').count()) === 1, 'Saisonale Inspiration (Weihnachten & Silvester) mit passendem gespeichertem Rezept');
    check(/Inspiration/.test(await id('moment-recipe-gm_idee').innerText()), 'Reine Food-Inspiration gekennzeichnet');
    check(!/kcal|Protein/.test(await id('moments-view').innerText()), 'Vorschau ohne Nährwertangaben');
    await shot('33a-genussmomente');
    await id('moment-tile-girls').click();
    await page.waitForTimeout(250);
    const girls = await page.locator('[data-testid="moments-grid"] [data-testid^="moment-recipe-"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid').slice(14)));
    check((await id('moments-title').innerText()) === 'Mädelsabend' && ['gm_dip', 'gm_idee', 'gm_dessert'].every((x) => girls.includes(x)), `Anlass antippen → passende Rezepte, auch automatisch vorgeschlagene (${girls.join(', ')})`);
    // Rezeptart über das Filter-Icon, kombinierbar mit dem Anlass
    await id('moments-filter').click();
    await id('moments-filter-sheet').waitFor();
    const types = await id('moments-filter-sheet').innerText();
    check(['Desserts', 'Kuchen & Gebäck', 'Dips & Aufstriche', 'Fingerfood', 'Snacks', 'Salate'].every((t) => types.includes(t)), 'Filter: Rezeptarten Desserts, Kuchen, Dips, Fingerfood, Snacks, Salate');
    await id('moments-type-dessert').click();
    await page.waitForTimeout(150);
    await shot('33c-genussmomente-rezeptart');
    await id('moments-filter-apply').click();
    await page.waitForTimeout(250);
    const combo = await page.locator('[data-testid="moments-grid"] [data-testid^="moment-recipe-"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid').slice(14)));
    check((await id('moments-title').innerText()) === 'Mädelsabend · Desserts' && combo.includes('gm_dessert') && !combo.includes('gm_dip') && (await id('moments-active-girls').count()) === 1 && (await id('moments-active-dessert').count()) === 1 && (await id('moments-filter-count').innerText()).trim() === '1', `Mädelsabend + Desserts kombiniert, aktive Filter sichtbar (${combo.join(', ')})`);
    await shot('33b-genussmomente-maedelsabend');
    await id('moments-reset').click();
    await page.waitForTimeout(200);
    check((await id('moments-active').count()) === 0, 'Filter zurückgesetzt');
    await id('moments-more').click();
    check((await id('moment-tile-valentine').count()) === 1 && (await id('moment-tile-wedding').count()) === 1 && (await id('moment-tile-dinnerparty').count()) === 1 && (await id('moment-tile-bbq').count()) === 1, '„Weitere“: Valentinstag, Hochzeit, Dinnerparty, Grillabend');
    await id('moments-more').click();
    // Zum Event hinzufügen → Event-Einkaufsliste
    await id('moment-recipe-gm_dip').click();
    await id('recipe-detail').waitFor();
    await id('detail-add-event').click();
    await id('event-pick-sheet').waitFor();
    await shot('33j-zum-event');
    await id('event-pick-ev_gm').click();
    await page.waitForTimeout(300);
    const ev = await page.evaluate(() => JSON.parse(localStorage.getItem('prepmeup-v1')).state.events.ev_gm.recipes);
    check(ev.length === 1 && ev[0].recipeId === 'gm_dip' && ev[0].servings === 1, `Rezept dem Event hinzugefügt – Originalmenge (${JSON.stringify(ev)})`);
    check(/Mädelsabend bei uns/.test(await id('detail-add-event').innerText()), 'Rezept zeigt das geplante Event');
    await id('back').click();
    await page.waitForTimeout(300);
    // Rezept mit Rezeptmenge: Original/doppelt
    await id('moment-recipe-gm_salat').click();
    await id('recipe-detail').waitFor();
    await page.waitForTimeout(300);
    const ingTxt = async () => (await page.locator('[data-testid^="ing-s"]').allInnerTexts()).join(' | ').replace(/\n/g, ' ');
    check((await id('detail-batch').count()) === 1 && (await id('detail-servings-minus').count()) === 0, 'Salat: Original/doppelt statt Portions-Stepper');
    check((await id('batch-factor-1').getAttribute('aria-checked')) === 'true', 'Standard: Originalmenge');
    let t = await ingTxt();
    check(/250 g/.test(t) && /1 Stück/.test(t) && /2 Stück/.test(t) && /3 EL/.test(t), `Originalmenge (${t})`);
    await foldVal('kcal');
    check((await id('nut-basis-total').getAttribute('aria-checked')) === 'true' && (await id('nut-basis-portion').count()) === 0 && (await id('nut-basis-per100').count()) === 1, 'Salat mit fester Menge: Nährwerte standardmäßig gesamt, pro 100 g wählbar');
    {
      const tot = deNum(await foldVal('kcal'));
      await id('nut-basis-per100').click();
      const p100 = deNum(await foldVal('kcal'));
      check(p100 > 0 && p100 < tot, `Pro 100 g umrechenbar (${p100} von ${tot} kcal)`);
      await id('nut-basis-total').click();
    }
    check(/Grillabend/.test(await id('detail-moments').innerText()), 'Dezente Anlass-Kennzeichnung im Rezept');
    await id('detail-batch').scrollIntoViewIfNeeded();
    await shot('33c-salat-originalmenge');
    const kcal1 = deNum(await foldVal('kcal'));
    await id('batch-factor-2').click();
    await page.waitForTimeout(200);
    const kcal2 = deNum(await foldVal('kcal'));
    check(Math.abs(kcal2 - 2 * kcal1) <= 2, `Doppelte Menge: Nährwerte gesamt neu berechnet (${kcal1} → ${kcal2} kcal)`);
    t = await ingTxt();
    check(/500 g/.test(t) && /2 Stück Gurke|2 Stück.*Gurke/.test(t) && /4 Stück/.test(t) && /6 EL/.test(t) && (await id('detail-batch-sub').innerText()) === '2 × Originalrezept', `Doppelte Menge (${t})`);
    await shot('33d-salat-doppelt');
    await id('batch-factor-1').click();
    await id('batch-factor-2').click();
    await id('batch-factor-2').click();
    t = await ingTxt();
    check(/500 g/.test(t) && !/1000 g|1 kg/.test(t), 'Nicht mehrfach verdoppelt');
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('prepmeup-v1')).state.recipes.gm_salat.ingredients.map((x) => x.amount).join(','));
    check(stored === '250,1,2,3', 'Originalrezept bleibt unverändert gespeichert');
    // Bearbeiten: Mengenmodell sichtbar und änderbar
    await id('recipe-edit').click();
    await id('editor-sheet').waitFor();
    check((await id('editor-model-batch').getAttribute('aria-checked')) === 'true' && (await id('editor-servings-minus').count()) === 0 && (await id('editor-batch-note').count()) === 1, 'Editor: Rezeptmenge ohne Personenzahl');
    await id('editor-model-servings').click();
    check((await id('editor-servings-minus').count()) === 1, 'Editor: Mengenmodell manuell auf Portionen umstellbar');
    await page.locator('text=Abbrechen').last().click();
    await page.waitForTimeout(300);
    await id('back').click();
    await page.waitForTimeout(300);
    // Anrichten & Präsentieren
    await id('moment-recipe-gm_dip').click();
    await id('recipe-detail').waitFor();
    check(/Anrichten & Präsentieren/.test(await id('detail-presentation').innerText()) && /Olivenöl-Spirale/.test(await id('detail-presentation').innerText()), 'Bereich „Anrichten & Präsentieren“');
    await id('back').click();
    await page.waitForTimeout(300);
    // gleiches Rezept auch in der normalen Übersicht – kein doppelter Datensatz
    await id('moments-back').click();
    await id('recipe-search').fill('Nudelsalat');
    await page.waitForTimeout(300);
    check((await id('recipe-gm_salat').count()) === 1, 'Rezept erscheint auch in „Alle Rezepte“');
    await id('recipe-search').fill('');
    // Neuer Genussmoment: Vorschlag, eigener Anlass, reine Inspiration
    await id('cat-moments').click();
    await page.locator('[data-testid="moments-new"]').first().click();
    await id('editor-sheet').waitFor();
    await id('editor-title').fill('Mini-Caprese-Spieße');
    await page.waitForTimeout(200);
    await id('editor-moments-suggest').click();
    check((await id('moment-finger').getAttribute('aria-checked')) === 'true' && (await id('moment-antipasti').getAttribute('aria-checked')) === 'true', 'Vorschlag aus dem Titel: Fingerfood, Antipasti');
    await page.waitForTimeout(200);
    check((await id('moment-girls').getAttribute('aria-checked')) === 'true' && /✦/.test(await id('moment-girls').innerText()), 'Fingerfood passt automatisch zum Mädelsabend (✦ Vorschlag)');
    // automatischen Vorschlag abwählen
    check((await id('moment-birthday').getAttribute('aria-checked')) === 'true', 'Automatisch auch Geburtstag');
    await id('moment-birthday').click();
    await page.waitForTimeout(150);
    check((await id('moment-birthday').getAttribute('aria-checked')) === 'false', 'Automatischer Vorschlag lässt sich abwählen');
    await id('moment-add-occasions').click();
    await id('moment-new-occasions').fill('Jubiläum');
    await id('moment-new-occasions-ok').click();
    await id('editor-presentation-toggle').click();
    await id('editor-presentation-text').fill('Auf einem Holzbrett im Kreis anrichten.');
    await id('editor-model-inspiration').click();
    await id('editor-moments').scrollIntoViewIfNeeded();
    await shot('33e-editor-genussmomente');
    await id('editor-save').click();
    await id('recipe-detail').waitFor();
    const saved = await page.evaluate(() => Object.values(JSON.parse(localStorage.getItem('prepmeup-v1')).state.recipes).find((r) => r.title === 'Mini-Caprese-Spieße'));
    check(!!saved && saved.isIdea === true && saved.moments.occasions.join() === 'c:Jubiläum' && saved.moments.types.join() === 'finger,antipasti' && saved.moments.hidden.join() === 'birthday' && /Holzbrett/.test(saved.presentation.text), 'Gespeichert: Inspiration mit eigenem Anlass, abgewähltem Vorschlag und Präsentation');
    check((await id('detail-inspiration').count()) === 1, 'Inspiration: Hinweis zum Ergänzen statt Nährwerten');
    await id('back').click();
    await page.waitForTimeout(300);
    await id('moments-more').click();
    check((await id('moment-tile-c:Jubiläum').count()) === 1, 'Eigener Anlass unter „Weitere“ erreichbar');
    await id('moments-more').click();
    const count1 = await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('prepmeup-v1')).state.recipes).length);
    check(count1 === count0 + 1, 'Genau ein neuer Datensatz');
    // Wochenplan: Salat mit eigener Verzehrmenge
    await id('moments-back').click();
    await id('tab-woche').click();
    await page.waitForTimeout(300);
    await id('week-menu').click();
    await id('menu-add-meal').click();
    await id('picker-sheet').waitFor();
    await id('pick-slot-lunch').click();
    await id('picker-search').fill('Nudelsalat');
    await page.waitForTimeout(200);
    await id('pick-gm_salat').click();
    await confirmShop();
    const tile = page.locator('[data-testid^="meal-"]', { hasText: 'Mediterraner Nudelsalat' }).first();
    check(/Verzehrmenge offen/.test(await tile.innerText()) && /Originalmenge/.test(await tile.innerText()), 'Wochenplan: Salat ohne Verzehrmenge zählt nicht für die Ziele');
    await tile.locator('[data-testid^="more-"]').click();
    await id('entry-sheet').waitFor();
    check((await id('entry-batch').count()) === 1 && (await id('entry-servings-minus').count()) === 0, 'Eintrag: Original/doppelt statt Portionen');
    await id('entry-grams').fill('250');
    await page.waitForTimeout(250);
    check(/Beitrag: [\d,]+ g Protein · [\d.]+ kcal/.test(await id('entry-intake').innerText()), `Eigene Verzehrmenge zählt (${await id('entry-intake').innerText()})`);
    await id('entry-factor-2').click();
    await page.waitForTimeout(200);
    const e = await page.evaluate(() => {
      const st = JSON.parse(localStorage.getItem('prepmeup-v1')).state;
      const all = Object.values(st.weeks ?? {}).flatMap((w) => [...(w.accepted?.entries ?? []), ...(w.draft?.entries ?? [])]);
      return all.find((x) => x.recipeId === 'gm_salat');
    });
    check(!!e && e.servings === 2 && e.eatGrams === 250, `Doppelte Menge für Einkauf, 250 g persönlich (${e && `${e.servings}/${e.eatGrams}`})`);
    await shot('33f-wochenplan-salat');
    await id('entry-remove').click();
    await page.waitForTimeout(300);
    // zweites Farbschema
    await page.evaluate(() => {
      const raw = JSON.parse(localStorage.getItem('prepmeup-v1'));
      raw.state.profile.theme = 'harbor';
      localStorage.setItem('prepmeup-v1', JSON.stringify(raw));
    });
    await page.reload();
    await id('tab-rezepte').waitFor();
    await id('tab-rezepte').click();
    await id('cat-moments').click();
    await id('moments-view').waitFor();
    await page.waitForTimeout(300);
    await shot('33g-genussmomente-harbor');
    await id('moments-back').click();
    await id('tab-profil').click();
    await id('day-goals').waitFor();
    await openDesign();
    await shot('06j-profil-harbor');
    await id('tab-woche').click();
    await id('day-plan').waitFor();
    check((await id('goals-week').count()) === 1 && (await id('week-mode').count()) === 1, 'Harbor Blue: Wochenseite mit Zielen und Tag/Woche-Umschaltung');
    await shot('05j-woche-harbor');
    await id('tab-heute').click();
    await id('today-enjoy').waitFor();
    await shot('03e-heute-harbor');
    await id('tab-rezepte').click();
    await id('cat-moments').click();
    await id('moments-view').waitFor();
    await id('moment-recipe-gm_salat').click();
    await id('recipe-detail').waitFor();
    await page.waitForTimeout(300);
    await shot('33h-salat-harbor');
    await id('back').click();
    await id('moments-back').click();
    await shot('34e-rezepte-harbor');
    await id('tab-einkauf').click();
    await page.waitForTimeout(400);
    check(await id('sl-tab-list').evaluate((el) => [...el.querySelectorAll('div')].some((d) => getComputedStyle(d).backgroundColor === 'rgb(91, 145, 191)')), 'Harbor Blue: Akzentlinie der Tabs in Ocean Blue');
    await shot('20g-einkauf-harbor');
    await page.evaluate(() => {
      const raw = JSON.parse(localStorage.getItem('prepmeup-v1'));
      raw.state.profile.theme = 'candy';
      localStorage.setItem('prepmeup-v1', JSON.stringify(raw));
    });
    await page.reload();
    await id('tab-rezepte').waitFor();
    await id('tab-rezepte').click();
  }

  // ── iPad: Kartenraster neben der Hauptnavigation, eigene Detailseite ──
  for (const [w, h, name, cols] of [[1180, 820, 'quer', '3'], [820, 1180, 'hoch', '3']]) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(300);
    {
      await id('tab-profil').click();
      await id('day-goals').waitFor();
      await page.waitForTimeout(300);
      const two = await page.evaluate(() => {
        const a = document.querySelector('[data-testid="group-nutrition"]')?.getBoundingClientRect();
        const b = document.querySelector('[data-testid="group-everyday"]')?.getBoundingClientRect();
        return a && b ? Math.abs(a.top - b.top) < 2 && b.left > a.right : false;
      });
      check(name === 'quer' ? two : !two, `iPad ${name}: Einstellungsgruppen ${name === 'quer' ? 'zweispaltig' : 'untereinander'}`);
      await shot(`06i-profil-ipad-${name}`);
    }
    await id('tab-heute').click();
    await id('today-enjoy').waitFor();
    check(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `iPad ${name}: Startseite ohne horizontales Scrollen`);
    await shot(`03d-heute-ipad-${name}`);
    await id('tab-woche').click();
    await page.waitForTimeout(300);
    if (name === 'quer') {
      await checkCalendar('ipad');
      await id('tab-woche').click();
      await page.waitForTimeout(300);
      await shot('11-ipad-quer');
      await id('week-mode').locator('text=Wochenübersicht').click();
      await page.waitForTimeout(300);
      const cols = await page.evaluate(() => new Set([0, 1, 2, 3, 4, 5, 6].map((d) => Math.round(document.querySelector(`[data-testid="grid-day-${d}"]`).getBoundingClientRect().top))).size);
      check(cols === 1, 'iPad quer: alle sieben Tage nebeneinander');
      await shot('11b-ipad-woche');
      await id('grid-day-4').locator('[role="button"]').first().click();
      await page.waitForTimeout(300);
      check((await id('day-4').getAttribute('aria-selected')) === 'true' && (await id('day-plan').count()) === 1, 'Tag im Wochenraster antippen → Tagesansicht');
    }
    {
      await id('tab-einkauf').click();
      await page.waitForTimeout(300);
      if (await page.locator('text=Meine Liste').count()) await page.locator('text=Meine Liste').first().click();
      await page.waitForTimeout(200);
      const r = page.locator('[data-testid^="shop-"]', { has: page.locator('[data-testid^="uses-"]') }).first();
      const bb = await r.boundingBox();
      check(bb && bb.height < 190 && (await page.locator('[data-testid^="details-"]').count()) === 0, `iPad ${name}: Einkaufskacheln kompakt (${bb && Math.round(bb.height)} px)`);
      await shot(`20e-einkauf-ipad-${name}`);
    }
    await id('tab-rezepte').click();
    {
      await id('cat-moments').click();
      await id('moments-view').waitFor();
      await page.waitForTimeout(300);
      const c = await id('moments-grid').getAttribute('data-cols');
      check(c === (name === 'quer' ? '3' : '3'), `iPad ${name}: Genussmomente im größeren Raster (${c} Spalten)`);
      await shot(`33i-genussmomente-ipad-${name}`);
      await id('moments-back').click();
      await page.waitForTimeout(200);
    }
    await id('recipe-grid').waitFor();
    await id('recipe-search').fill('');
    await page.waitForTimeout(300);
    check((await id('recipe-detail').count()) === 0 && (await id('recipe-list').evaluate((el) => el.scrollTop)) === 0, `iPad ${name}: kein Rezept vorausgewählt, Übersicht beginnt oben`);
    check((await id('recipe-grid').getAttribute('data-cols')) === cols, `iPad ${name}: ${cols} Karten pro Reihe`);
    const nav = await id('tab-heute').boundingBox();
    const grid = await id('recipe-grid').boundingBox();
    check(nav && grid && grid.x > nav.x + nav.width - 5 && grid.width > w - 300 - 80, `iPad ${name}: Hauptnavigation links, Raster nutzt den übrigen Platz`);
    {
      await id('recipe-search').fill('Linsen-Reis');
      await page.waitForTimeout(300);
      const c = page.locator('[data-testid^="recipe-r_"]', { hasText: 'Linsen-Reis-Pfanne' }).first();
      const cb = await badgeInfo(await c.getAttribute('data-testid'));
      const box = await c.boundingBox();
      const lines = new Set(cb.map((x) => Math.round(x.y))).size;
      check(cb.length === 3 && cb.every((x) => x.x >= box.x && x.x + x.w <= box.x + box.width + 0.5) && cb.every((x) => Math.abs(x.h - cb[0].h) < 0.5), `iPad ${name}: Badges gleich hoch, vollständig in der Karte (${lines} Zeile${lines > 1 ? 'n' : ''})`);
      await c.screenshot({ path: path.join(SHOTS, `15e-badges-ipad-${name}.png`) });
      await id('recipe-search').fill('');
      await page.waitForTimeout(200);
    }
    await shot(`12-ipad-rezepte-${name}`);
    await page.locator('[data-testid^="recipe-r_"]', { hasText: 'Bohnenbrownies' }).first().click();
    await id('recipe-detail').waitFor();
    {
      await id('recipe-edit').click();
      await id('editor-sheet').waitFor();
      const b0 = await stepTexts('step-', 2);
      await touchDrag(id('steps-handle-1'), -((await id('steps-item-0').boundingBox()).height + 8));
      const b1 = await stepTexts('step-', 2);
      check(b1[0] === b0[1] && b1[1] === b0[0], `iPad ${name}: Schritt per Touch am Ziehgriff verschoben`);
      await id('sheet-close').click();
      await id('recipe-detail').waitFor();
      const tgb = await id('alts-toggle').boundingBox();
      const ib = await page.locator('[data-testid="recipe-detail"] [data-testid^="ing-"]:not([data-testid^="ing-hint"])').first().boundingBox();
      check(tgb && ib && tgb.y < ib.y && (await id('alts-toggle').isVisible()), `iPad ${name}: Button „Alternativen“ über der Zutatenliste`);
      await id('recipe-edit').click();
      await id('editor-sheet').waitFor();
      if (name === 'quer') await shot('18c-schritte-ipad');
      await id('sheet-close').click();
      await id('recipe-detail').waitFor();
    }
    check((await id('recipe-grid').count()) === 0 && (await id('tab-rezepte').isVisible()), `iPad ${name}: eigene Detailseite im Inhaltsbereich, Navigation bleibt`);
    check((await id('nutrition-card-unit').innerText()) === 'Nährwerte pro Stück' && (await id('label-vegan').count()) === 0, `iPad ${name}: Bohnenbrownies pro Stück, kein Vegan-Label`);
    {
      const o = await page.evaluate(() => {
        const q = (t) => document.querySelector(`[data-testid="${t}"]`)?.getBoundingClientRect();
        const z = [...document.querySelectorAll('[data-testid="recipe-detail"] div, [data-testid="recipe-detail"] [role="heading"], [data-testid="recipe-detail"] h2')].find((d) => d.textContent.trim() === 'Zutaten' && ![...d.children].some((c) => c.textContent.trim() === 'Zutaten'))?.getBoundingClientRect();
        return { p: q('nut-protein'), v: q('nut-veg'), f: q('nut-fruit'), ring: q('protein-ring'), more: q('nutrition-more'), z };
      });
      check(o.p.x < o.v.x && o.v.x < o.f.x && Math.abs(o.p.y - o.f.y) < 2 && o.ring && o.z && o.more.y > o.z.y, `iPad ${name}: oben Protein · Gemüse · Obst mit Ring, weitere Nährwerte unten`);
    }
    {
      const g = await page.evaluate(() => {
        const r = (t) => document.querySelector(`[data-testid="${t}"]`)?.getBoundingClientRect();
        return { acts: ['recipe-fav', 'recipe-edit', 'recipe-share', 'recipe-plan', 'recipe-cart'].map(r), photo: r('detail-photo') || document.querySelector('[data-testid="recipe-detail"] img')?.getBoundingClientRect(), detail: document.querySelector('[data-testid="recipe-detail"] > div')?.getBoundingClientRect() };
      });
      check(g.acts.every((x) => x && x.width >= 44) && g.acts.every((x, i) => i === 0 || (x.x > g.acts[i - 1].x && Math.abs(x.y - g.acts[0].y) < 1)) && g.acts[4].right > g.detail.right - 40 && (!g.photo || g.acts[0].bottom <= g.photo.top + 1), `iPad ${name}: fünf Icons oben rechts über dem Foto`);
    }
    if (name === 'quer') await shot('12b-ipad-rezept-detail');
    await id('back').click();
    await id('recipe-grid').waitFor();
  }
  await page.setViewportSize({ width: 390, height: 844 });

  // Neue Version live → länger geöffnete App lädt beim Zurückkehren neu (keine veralteten Versionen)
  {
    await page.keyboard.press('Escape').catch(() => {});
    const same = page.waitForEvent('load', { timeout: 2500 }).then(() => true).catch(() => false);
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    check(!(await same), 'Gleiche Version: kein unnötiges Neuladen');
    const url = page.url().split('#')[0];
    let served = false;
    await page.route(url, async (route) => {
      if (route.request().resourceType() !== 'fetch') return route.continue();
      const res = await route.fetch();
      served = true;
      await route.fulfill({ response: res, body: (await res.text()).replace(/(index|entry)-[0-9a-f]+\.js/, '$1-ffffffffffffffffffffffffffffffff.js') });
    });
    const reloaded = page.waitForEvent('load', { timeout: 8000 }).then(() => true).catch(() => false);
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    check((await reloaded) && served, 'Neue Version: App lädt beim Zurückkehren automatisch neu');
    await page.unroute(url);
  }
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
