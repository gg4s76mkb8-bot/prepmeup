/**
 * End-to-End: „Essen fotografieren“ ohne Anmeldung (Smartphone + iPad, Candy + Harbor).
 *
 *   npx expo export --platform web && node e2e/mealphoto.e2e.js   # optional: SHOTS=/pfad
 *
 * Ohne Anmeldung bzw. ohne eingerichteten Server gibt es keine KI-Analyse – das sagt die App klar und bietet an,
 * die Mahlzeit aus einzelnen Lebensmitteln zusammenzustellen. Geprüft wird dieser Weg samt Berechnung aus der
 * Lebensmitteltabelle, Bearbeiten einzelner Bestandteile, Hinweistext, gegessener Anteil, Mahlzeit nach Uhrzeit,
 * Erkennen der geplanten Mahlzeit (kein doppelter Eintrag), Empfehlungen, späteres Bearbeiten und Löschen.
 * Die KI-Analyse selbst prüft e2e/mealphoto-ai.e2e.js (angemeldet, gemockter Server).
 * Das Testfoto ist eine gezeichnete Illustration (kein fremdes Foto).
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const DIST = process.env.DIST || path.join(__dirname, '..', 'dist');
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

/** gezeichneter Teller: Lachs, Kartoffeln, Brokkoli (eigene Illustration) */
const PLATE = `<html><body style="margin:0;background:#cdb9a6">
<div style="width:900px;height:675px;position:relative;background:repeating-linear-gradient(90deg,#c9b29c 0 40px,#c4ad96 40px 80px)">
  <div style="position:absolute;left:150px;top:40px;width:600px;height:600px;border-radius:50%;background:#f7f4ef;box-shadow:0 12px 30px rgba(0,0,0,.25)">
    <div style="position:absolute;left:70px;top:70px;width:460px;height:460px;border-radius:50%;background:#fbfaf7"></div>
    <div style="position:absolute;left:250px;top:120px;width:230px;height:120px;border-radius:30px 60px 40px 30px;background:linear-gradient(160deg,#f08a62,#e8734d);transform:rotate(-12deg);box-shadow:inset 0 -14px 0 #c95c3c"></div>
    ${[[130, 260], [200, 300], [150, 350], [220, 380]].map(([x, y]) => `<div style="position:absolute;left:${x}px;top:${y}px;width:80px;height:62px;border-radius:45%;background:#e9c873;box-shadow:inset -8px -8px 0 #d6ad4f"></div>`).join('')}
    ${[[330, 300], [380, 330], [420, 290], [360, 380], [430, 370]].map(([x, y]) => `<div style="position:absolute;left:${x}px;top:${y}px;width:70px;height:70px;border-radius:50%;background:radial-gradient(circle at 35% 35%,#6fa84a,#3d7a2a)"></div>`).join('')}
  </div>
</div></body></html>`;

const bowl = {
  id: 'r_bowl',
  title: 'Hähnchen-Reis-Bowl',
  servings: 2,
  ingredients: [
    { id: 'b1', name: 'Hähnchenbrust', amount: 300, unit: 'g', kcalPer100: 110, proteinPer100: 23 },
    { id: 'b2', name: 'Reis', amount: 150, unit: 'g', kcalPer100: 350, proteinPer100: 7 },
  ],
  steps: ['Kochen'],
  category: 'Hauptgericht',
  mealTypes: ['lunch'],
  kinds: [],
  tags: [],
  favorite: false,
  createdAt: 1,
  updatedAt: 1,
};

(async () => {
  await new Promise((r) => server.listen(0, r));
  const base = `http://localhost:${server.address().port}/`;
  const browser = await chromium.launch();
  const file = path.join(SHOTS, 'tmp-teller.png');
  {
    const p = await browser.newPage({ viewport: { width: 900, height: 675 } });
    await p.setContent(PLATE);
    await p.screenshot({ path: file });
    await p.close();
  }
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'de-DE' });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
  await ctx.route(/chatgpt\.com/, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<title>ChatGPT</title>' }));
  // feste Uhrzeit 12:30 ⇒ Mittagessen wird vorgeschlagen
  const t0 = new Date();
  t0.setHours(12, 30, 0, 0);
  await ctx.clock.install({ time: t0 });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const id = (t) => page.locator(`[data-testid="${t}"]`);
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, `${n}.png`) });
  const tile = async (k) => (await id(`meal-tile-${k}-value`).innerText()).trim();
  const protein = async () => num(await id('diary-protein-value').innerText());

  // ── kurzes Onboarding, dann: Mittagessen geplant, persönliche Ziele ──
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
  await page.evaluate((r) => {
    const raw = JSON.parse(localStorage.getItem('prepmeup-v1'));
    const d = new Date();
    const day = (d.getDay() + 6) % 7;
    const mon = new Date(d.getFullYear(), d.getMonth(), d.getDate() - day);
    const pad = (n) => String(n).padStart(2, '0');
    const w = `${mon.getFullYear()}-${pad(mon.getMonth() + 1)}-${pad(mon.getDate())}`;
    raw.state.recipes = { ...raw.state.recipes, [r.id]: r };
    raw.state.weeks = { [w]: { accepted: { weekStart: w, entries: [{ id: 'e_lunch', day, slot: 'lunch', recipeId: r.id, servings: 1, pinned: false }], batches: [], createdAt: 1, auto: false } } };
    raw.state.profile = { ...raw.state.profile, manualProteinTarget: 130, vegGoalG: 450, fruitGoalG: 250 };
    localStorage.setItem('prepmeup-v1', JSON.stringify(raw));
  }, bowl);
  await page.reload();
  await id('diary').waitFor();

  // ── Schnellaktion ──
  const tops = await page.evaluate(() => ['diary-energy', 'diary-photo', 'diary-add', 'diary-scan'].map((t) => Math.round(document.querySelector(`[data-testid="${t}"]`).getBoundingClientRect().top)));
  check((await id('diary-photo').innerText()).includes('Essen fotografieren') && tops[0] < tops[1] && tops[1] < tops[2] && tops[2] === tops[3], 'Heute: „Essen fotografieren“ neben „Essen eintragen“ und „Barcode scannen“');
  check((await id('diary-photo-breakfast').count()) === 1 && (await id('diary-photo-dinner').count()) === 1, 'Kamera-Knopf bei jeder Mahlzeit im Tagebuch');
  await shot('110-heute-essen-fotografieren');

  await id('diary-photo').click();
  await id('meal-pick').waitFor();
  check((await id('diary-sheet').innerText()).includes('Essen fotografieren'), 'Sheet „Essen fotografieren“');
  check(/nicht eingerichtet[\s\S]*Kostenlos geht es mit ChatGPT/.test(await id('meal-unavailable').innerText()), 'Ohne Server: klarer Hinweis statt simulierter Analyse, kostenloser Weg über ChatGPT');
  check((await id('meal-camera').count()) === 1 && (await id('meal-gallery').count()) === 1, 'Foto aufnehmen · aus der Galerie wählen');
  const [fc] = await Promise.all([page.waitForEvent('filechooser'), id('meal-gallery').click()]);
  await fc.setFiles([file]);
  await id('meal-photo-0').waitFor();
  const shown = await page.waitForFunction(() => { const im = document.querySelector('[data-testid="meal-photo-0"] img'); return im && im.complete && im.naturalWidth > 0; }, null, { timeout: 8000 }).then(() => true).catch(() => false);
  check(shown, 'Foto der Mahlzeit wird angezeigt');
  check((await id('meal-gallery').innerText()).includes('Weitere Fotos derselben Mahlzeit'), 'Danach: weitere Fotos derselben Mahlzeit hinzufügen');
  check((await id('meal-analyze').count()) === 0, '„Mahlzeit analysieren“ erscheint ohne KI nicht');
  check((await id('meal-chatgpt').innerText()).includes('ChatGPT-Antwort einfügen') && (await id('meal-manual').count()) === 1, 'Drei Wege: Foto analysieren · ChatGPT-Antwort einfügen · ohne Foto zusammenstellen');
  await shot('111-foto-gewaehlt-ohne-ki');

  // ── von Hand zusammenstellen ──
  await id('meal-manual').click();
  await id('meal-review').waitFor();
  const addFood = async (name, g) => {
    if (!(await id('meal-new').count())) await id('meal-add').click();
    await id('meal-new-name').fill(name);
    await id('meal-new-grams').fill(String(g));
    await id('meal-new-add').click();
    await page.waitForTimeout(150);
  };
  await addFood('Lachs', 150);
  await addFood('Kartoffeln', 200);
  await addFood('Brokkoli', 180);
  check((await id('meal-item-Lachs-grams').innerText()) === '150 g' && (await id('meal-item-Brokkoli-grams').innerText()) === '180 g', 'Kompakte Liste mit Grammangaben');
  check((await tile('veg')) === 'ca. 180 g' && (await tile('fruit')) === 'ca. 0 g', `Gemüse und Obst nach Tellergewicht (${await tile('veg')} · ${await tile('fruit')}) – Kartoffeln zählen nicht als Gemüse`);
  const p0 = num(await tile('protein'));
  const k0 = num(await tile('kcal'));
  check(/^ca\. /.test(await tile('protein')) && p0 > 35 && p0 < 60 && k0 > 400 && k0 < 800, `Protein und Energie aus der Lebensmitteltabelle, als Schätzung markiert (${await tile('protein')} · ${await tile('kcal')})`);

  // einzeln bearbeiten
  await id('meal-item-Brokkoli').locator('[role="button"]').first().click();
  await id('meal-edit-Brokkoli').waitFor();
  check((await page.locator('[data-testid^="meal-edit-"][data-testid$="-done"]').count()) === 1, 'Nur der angetippte Bestandteil öffnet seine Felder');
  await id('meal-edit-Brokkoli-plus').click();
  await page.waitForTimeout(150);
  check((await tile('veg')) === 'ca. 190 g', `Menge korrigiert ⇒ sofort neu berechnet (${await tile('veg')})`);
  await id('meal-edit-Brokkoli-prep-gedünstet').click();
  await id('meal-edit-Brokkoli-done').click();
  await shot('112-kurz-pruefen');

  // Öl ergänzen, Hinweistext ersetzt statt doppelt zu zählen
  await id('meal-quick-Öl').click();
  await page.waitForTimeout(150);
  const k1 = num(await tile('kcal'));
  check(k1 - k0 > 100 && k1 - k0 < 140, `+ Öl (1 EL) erhöht die Energie (${k0} → ${k1} kcal)`);
  await id('meal-note').fill('Der Lachs wurde mit einem Esslöffel Olivenöl gebraten.');
  await id('meal-note-apply').click();
  await page.waitForTimeout(150);
  const oils = await page.locator('[data-testid^="meal-item-Oliven"][data-testid$="-grams"]').count();
  check(oils === 1 && Math.abs(num(await tile('kcal')) - k1) < 20, `„… mit einem Esslöffel Olivenöl gebraten“: neu berechnet, Öl nur einmal (${oils}×, ${k1} → ${await tile('kcal')})`);

  // gegessener Anteil
  await id('meal-share-50').click();
  check((await tile('veg')) === 'ca. 95 g', `Hälfte gegessen ⇒ Werte halbiert (${await tile('veg')})`);
  await id('meal-share-100').click();

  // weitere Nährwerte eingeklappt
  check((await id('meal-more').count()) === 0, 'Weitere Nährwerte zunächst eingeklappt');
  await id('meal-more-toggle').click();
  const more = await id('meal-more').innerText();
  check(['Kohlenhydrate', 'Ballaststoffe', 'Gesättigte Fettsäuren', 'Eisen', 'Magnesium', 'Calcium', 'Vitamin C', 'Vitamin B12', 'Vitamin D', 'Omega-3', 'Zink', 'Zucker'].every((w) => more.includes(w)), 'Weitere Nährwerte: KH, Fett, Ballaststoffe, Zucker, gesättigte FS, Eisen, Mg, Ca, Vit C, B12, Vit D, Omega-3, Zink');
  check(/Vitamin D\s*ca\. \d/.test(more), 'Vitamin D aus der Tabelle (Lachs)');

  // Mahlzeit nach Uhrzeit, geplante Mahlzeit erkannt
  check((await id('meal-slot-lunch').getAttribute('aria-checked')) === 'true', 'Mittagessen nach Uhrzeit vorgeschlagen');
  check((await id('meal-plan-match').innerText()).includes('Hähnchen-Reis-Bowl'), 'Geplante Mahlzeit erkannt: „Ist das diese Mahlzeit?“');
  check((await id('meal-save').getAttribute('aria-disabled')) === 'true', 'Eintragen erst nach der Wahl (kein versehentlicher Doppeleintrag)');
  await id('meal-plan-yes').click();
  await shot('113-eintragen');
  const pBefore = await protein();
  const pMeal = num(await tile('protein'));
  await id('meal-save').click();
  await page.waitForTimeout(600);
  check((await id('diary-sheet').count()) === 0 || !(await id('meal-review').count()), 'Eingetragen, Sheet geschlossen');
  check(Math.abs((await protein()) - pBefore - pMeal) < 1.5, `Tagesübersicht sofort aktualisiert (+${pMeal} g Protein)`);
  check((await id('diary-eat-lunch').count()) === 0, 'Geplantes Mittagessen nicht mehr offen – kein Doppeleintrag');
  check((await id('diary-slot-lunch-text').innerText()).includes('Lachs'), 'Fotomahlzeit im Mittagessen');

  // Empfehlungen
  const ins = await id('day-insights').innerText();
  check(/Dir fehlen heute noch ca\. \d+ g Protein/.test(ins), `Empfehlung zum Protein aus dem eigenen Ziel (${(ins.match(/Dir fehlen[^\n]*/) || [''])[0]})`);
  check(/Gegessen: ca\./.test(ins), 'Gegessen und Geplant getrennt');
  check((await id('day-insight-protein-ideas').count()) === 1, 'Passende Lebensmittel-Ideen');
  check(!/zu wenig|schlecht/i.test(ins), 'Ermutigender Ton');
  await id('day-insights').scrollIntoViewIfNeeded();
  await shot('114-dein-tag');

  // nach dem Neuladen bearbeiten (Anteil ändern) – Bilanz passt sich an
  await page.reload();
  await id('diary').waitFor();
  const rowId = await page.evaluate(() => [...document.querySelectorAll('[data-testid^="diary-row-plan_"]')].map((e) => e.getAttribute('data-testid')).find((t) => !/-open$|-delete$/.test(t)));
  await id(rowId).click();
  await id('meal-review').waitFor();
  check((await id('diary-sheet').innerText()).includes('Eintrag bearbeiten') && (await id('meal-item-Lachs-grams').innerText()) === '150 g', 'Eintrag später wieder öffnen: Bestandteile bleiben erhalten');
  await id('meal-share-75').click();
  const p75 = num(await tile('protein'));
  await id('meal-save').click();
  await page.waitForTimeout(500);
  check(Math.abs((await protein()) - p75) < 1.5, `Anteil geändert ⇒ Summen neu (${p75} g)`);

  // löschen ⇒ geplante Mahlzeit wieder offen
  await id(rowId).click();
  await id('meal-delete').waitFor();
  await id('meal-delete').click();
  await page.waitForTimeout(500);
  check((await protein()) < 1 && (await id('diary-eat-lunch').count()) === 1, 'Gelöscht: Summen zurück, geplantes Mittagessen wieder offen');
  check((await id('toast').innerText()).includes('Eintrag gelöscht'), 'Löschen mit „Rückgängig“');

  // ── ChatGPT-Antwort einfügen (kostenlos, ohne KI in Prepmeup) ──
  await id('diary-photo').click();
  await id('meal-chatgpt').click();
  await id('meal-import').waitFor();
  check((await id('diary-sheet').innerText()).includes('Mahlzeit importieren'), 'Sheet „Mahlzeit importieren“');
  await id('meal-import-copy').click();
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  check(clip.startsWith('Analysiere das Foto meiner Mahlzeit') && clip.includes('Lebensmittel | Menge in g | gegart oder roh | Zubereitung | sicher/wahrscheinlich/unsicher'), '„Anweisung kopieren“ legt die hinterlegte Anweisung in die Zwischenablage');
  const [popup] = await Promise.all([page.waitForEvent('popup', { timeout: 5000 }).catch(() => undefined), id('meal-import-open').click()]);
  check(!!popup && /chatgpt\.com/.test(popup.url()), '„ChatGPT öffnen“');
  if (popup) await popup.close();
  check((await id('meal-import-go').getAttribute('aria-disabled')) === 'true', 'Leeres Feld: „Lebensmittel übernehmen“ nicht möglich');
  await id('meal-import-text').fill('Keine Mahlzeit erkannt');
  await id('meal-import-go').click();
  check(/keine Mahlzeit erkannt/.test(await id('meal-error').innerText()), '„Keine Mahlzeit erkannt“: verständliche Meldung');
  await id('meal-import-text').fill('Das sieht lecker aus! Guten Appetit.');
  await id('meal-import-go').click();
  check(/keine Lebensmittel mit Mengen gefunden/.test(await id('meal-error').innerText()), 'Fehlerhafte Antwort: Hinweis auf das erwartete Format');
  const ANSWER = [
    'Hier ist die Analyse deiner Mahlzeit:',
    '```',
    '| Lebensmittel | Menge in g | gegart oder roh | Zubereitung | Sicherheit |',
    '|---|---|---|---|---|',
    '| Reis | 180 | gegart | gekocht | sicher |',
    '| Hähnchenbrust | 120,5 | gegart | gebraten | sicher |',
    '| Paprika | 80 | roh | – | wahrscheinlich |',
    '| Teriyakisauce Spezial | 40 | – | – | unsicher |',
    '| Olivenöl (nicht sichtbar) | 10 | roh | – | unsicher |',
    '```',
    'Wurde das Hähnchen mit Öl gebraten?',
  ].join('\n');
  await page.evaluate((t) => navigator.clipboard.writeText(t), ANSWER);
  await id('meal-import-paste').click();
  await page.waitForTimeout(150);
  await shot('119-chatgpt-import');
  await id('meal-import-go').click();
  await id('meal-review').waitFor();
  const names = await page.evaluate(() => [...document.querySelectorAll('[data-testid^="meal-item-"]')].map((e) => e.getAttribute('data-testid')).filter((t) => /^meal-item-[^]*$/.test(t) && !/-grams$/.test(t)));
  check(names.join(',') === 'meal-item-Reis,meal-item-Hähnchenbrust,meal-item-Paprika,meal-item-Teriyakisauce-Spezial', `Alle Lebensmittel auf einmal übernommen, Kopfzeile/Codeblock/Frage ignoriert (${names.join(', ')})`);
  check((await id('meal-item-Hähnchenbrust-grams').innerText()) === '121 g', 'Kommazahl „120,5“ verstanden');
  check((await id('meal-questions').innerText()).includes('Wurde das Hähnchen mit Öl gebraten?') && (await id('meal-questions').innerText()).includes('Wurde Olivenöl verwendet?'), 'Rückfrage aus ChatGPT und „Wurde Olivenöl verwendet?“ – Öl noch nicht mitgerechnet');
  check((await id('meal-match-Teriyakisauce-Spezial').count()) === 1 && (await id('meal-match-Reis').count()) === 0 && (await id('meal-match-Paprika').count()) === 0, 'Nur das nicht zugeordnete Lebensmittel muss geprüft werden');
  check((await id('meal-tile-kcal-value').innerText()).startsWith('mind.'), 'Ohne Werte für die Sauce: Energie als Mindestwert, nicht erfunden');
  check((await tile('veg')) === 'ca. 80 g', 'Gemüse aus der Antwort');
  const kReis = num(await tile('kcal'));
  check(kReis > 350 && kReis < 700, `Gekochter Reis mit Werten für gekochten Reis (${await tile('kcal')})`);
  await id('meal-edit-Teriyakisauce-Spezial').count();
  await id('meal-item-Teriyakisauce-Spezial').locator('[role="button"]').first().click();
  await id('meal-edit-Teriyakisauce-Spezial-delete').click();
  await id('meal-pending-edit-Olivenöl').click();
  await id('meal-edit-Olivenöl').waitFor();
  await id('meal-edit-Olivenöl-minus').click();
  await page.waitForTimeout(150);
  check((await id('meal-item-Olivenöl-grams').innerText()) === '5 g' && !(await id('meal-tile-kcal-value').innerText()).startsWith('mind.'), 'Öl bestätigt und Menge geändert; Sauce entfernt ⇒ vollständige Summe');
  await shot('120-chatgpt-kurz-pruefen');
  await id('meal-plan-yes').click();
  await id('meal-save').click();
  await page.waitForTimeout(600);
  check((await id('diary-eat-lunch').count()) === 0 && (await id('diary-slot-lunch-text').innerText()).includes('Reis'), 'Importierte Mahlzeit eingetragen, geplantes Mittagessen verknüpft (kein Doppeleintrag)');

  // ── iPad + Harbor ──
  await id('diary-photo-dinner').click();
  await id('meal-manual').click();
  await addFood('Linsen', 200);
  await addFood('Paprika', 120);
  for (const [w, h, name] of [[1180, 820, 'ipad-quer'], [820, 1180, 'ipad-hoch']]) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(400);
    check(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `${name}: kein horizontales Scrollen`);
    await shot(`115-fotoanalyse-${name}`);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await id('meal-save').click();
  await page.waitForTimeout(500);
  await id('tab-profil').click();
  await id('row-design').waitFor();
  if (!(await id('design-card').count())) await id('row-design').click();
  await id('design-harbor').click();
  await page.waitForTimeout(500);
  await id('tab-heute').click();
  await id('diary').waitFor();
  await id('diary-photo').click();
  await id('meal-manual').click();
  await addFood('Skyr', 200);
  await addFood('Heidelbeeren', 100);
  check((await tile('fruit')) === 'ca. 100 g', 'Obst nach Tellergewicht');
  await shot('116-fotoanalyse-harbor');

  check(errors.length === 0, `Keine Laufzeitfehler${errors.length ? ': ' + errors.join(' | ') : ''}`);
  fs.rmSync(file, { force: true });
  await browser.close();
  server.close();
  console.log(failures ? `${failures} Prüfung(en) fehlgeschlagen` : 'Alle Prüfungen bestanden');
  process.exit(failures ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
