/**
 * End-to-End: Geführter Kochmodus „Jetzt kochen“ – Start aus der Rezeptansicht (Menge und Alternativen),
 * Vollbild ohne Navigation, Zutaten je Schritt (Tränchentorte mit Gruppen), Portionsumrechnung, parallele Timer
 * mit Zeitspanne, Pause/Fortsetzen/Zurücksetzen und Signal, Bildschirm aktiv halten (Wake Lock inkl. App-Wechsel),
 * Fortschritt nach Neustart („Weiterkochen“/„Von vorne beginnen“), Abschluss mit Tagebucheintrag,
 * Korrektur der Zuordnung im Editor, iPad quer und Harbor Blue.
 *
 *   npx expo export --platform web && node e2e/cooking.e2e.js   # optional: SHOTS=/pfad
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
  // Uhr steuerbar (Timer), Wake-Lock-Attrappe: zählt Anforderungen/Freigaben, gibt bei verdecktem Tab frei wie der Browser
  await ctx.clock.install();
  await ctx.addInitScript(() => {
    window.__wl = { requests: 0, releases: 0, active: 0 };
    if (localStorage.getItem('e2e-no-wakelock')) {
      Object.defineProperty(Navigator.prototype, 'wakeLock', { get: () => undefined, configurable: true });
      return;
    }
    let vis = 'visible';
    Object.defineProperty(Document.prototype, 'visibilityState', { get: () => vis, configurable: true });
    window.__setVisible = (v) => {
      vis = v ? 'visible' : 'hidden';
      if (!v) for (const s of window.__sentinels) if (!s.released) { s.released = true; window.__wl.active--; }
      document.dispatchEvent(new Event('visibilitychange'));
    };
    window.__sentinels = [];
    Object.defineProperty(Navigator.prototype, 'wakeLock', {
      configurable: true,
      get: () => ({
        request: async () => {
          window.__wl.requests++;
          window.__wl.active++;
          const s = { released: false, release: async () => { if (!s.released) { s.released = true; window.__wl.active--; window.__wl.releases++; } } };
          window.__sentinels.push(s);
          return s;
        },
      }),
    });
  });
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
  const FX = (f) => fs.readFileSync(path.join(__dirname, '..', 'src', 'domain', '__fixtures__', 'text', f), 'utf8');
  const noHScroll = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
  const state = () => page.evaluate(() => JSON.parse(localStorage.getItem('prepmeup-v1')).state);
  const cooking = () => page.evaluate(() => JSON.parse(localStorage.getItem('prepmeup-cooking') || '{"state":{"sessions":{}}}').state.sessions);
  const wl = () => page.evaluate(() => window.__wl);
  const items = async () => (await page.locator('[data-testid^="cook-item-"]').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim());
  const title = async () => (await id('cook-step-title').innerText()).trim();
  const counter = async () => (await id('cook-counter').innerText()).split('\n')[0].replace(/[^\p{L}\p{N} ]/gu, '').trim();
  const importText = async (text) => {
    await id('tab-rezepte').click();
    await id('new-recipe').click();
    await id('import-text-menu').click();
    await id('import-text-input').fill(text);
    await id('import-text-create').click();
    await id('import-review').waitFor();
    await page.waitForTimeout(300);
    await id('import-save').click();
    await id('recipe-detail').waitFor({ timeout: 5000 });
    await page.waitForTimeout(300);
  };

  // ── 1. Tränchentorte aus Text importieren, „Jetzt kochen“ über den Zutaten ──
  await importText(FX('traenchentorte.txt'));
  const torte = Object.values((await state()).recipes).find((r) => r.title.startsWith('Tränchentorte'));
  await id('cook-start').waitFor();
  const yStart = (await id('cook-start').boundingBox()).y;
  const yIng = (await page.locator('[data-testid^="detail-group-"]').first().boundingBox()).y;
  check(yStart < yIng && (await id('cook-start').innerText()).includes('Jetzt kochen'), 'Rezeptansicht: „▶ Jetzt kochen“ über der Zutatenliste');
  await id('cook-start').scrollIntoViewIfNeeded();
  await shot('101-jetzt-kochen-button');
  await id('cook-start').click();
  await id('cook-mode').waitFor();
  await page.waitForTimeout(300);
  check((await id('tab-rezepte').count()) === 0 && (await id('recipe-detail').count()) === 0, 'Kochmodus im Vollbild – ohne Tab-Leiste');
  check((await id('cook-recipe').innerText()).startsWith('Tränchentorte') && (await counter()) === 'Schritt 1 von 6', 'Kopf: Rezeptname und „Schritt 1 von 6“');
  check((await title()) === 'Knetteig zubereiten', `Schritt 1: Überschrift „${await title()}“`);
  check((await id('cook-step-text').innerText()).startsWith('Mehl und Backpulver mischen und in eine Schüssel sieben.'), 'Schritt 1: vollständige Anweisung');
  const s1 = await items();
  check(s1.length === 6 && s1[0] === '150 g Weizenmehl' && s1.includes('75 g Zucker') && s1.some((t) => /^1 Stück Ei \(Größe M\)/.test(t)) && s1.includes('50 g Butter'), `Schritt 1: nur die Knetteig-Zutaten (${s1.join(' | ')})`);
  check((await id('cook-items').innerText()).includes('DAS BRAUCHST DU JETZT') || (await id('cook-items').innerText()).includes('Das brauchst du jetzt'), '„Das brauchst du jetzt“');
  // Wake Lock beim Start
  let w = await wl();
  check(w.requests === 1 && w.active === 1 && (await id('cook-awake-on').count()) === 1, 'Bildschirm bleibt an: Wake Lock beim Start angefordert');
  await shot('102-kochmodus-schritt1');
  // App-Wechsel: Browser gibt die Sperre frei, beim Zurückkehren wird sie neu angefordert
  await page.evaluate(() => window.__setVisible(false));
  await page.waitForTimeout(100);
  await page.evaluate(() => window.__setVisible(true));
  await page.waitForTimeout(300);
  w = await wl();
  check(w.requests === 2 && w.active === 1, `Nach App-Wechsel erneut angefordert (${JSON.stringify(w)})`);

  // ── 2. Weiter/Zurück, Quarkfüllung mit gleichnamigen Zutaten aus der richtigen Gruppe ──
  check((await id('cook-prev').getAttribute('aria-disabled')) === 'true', 'Schritt 1: „Zurück“ deaktiviert');
  await id('cook-next').click();
  check((await counter()) === 'Schritt 2 von 6' && (await title()) === 'Teig ausrollen' && (await id('cook-items').count()) === 0, `Schritt 2: „Teig ausrollen“ ohne neue Zutaten (${await counter()} · ${await title()} · ${(await items()).join(' | ')})`);
  await id('cook-next').click();
  const s3 = await items();
  check((await title()) === 'Quarkfüllung zubereiten' && s3.length === 9 && s3.includes('150 g Zucker') && s3.includes('500 g Magerquark') && s3.includes('250 ml Milch') && !s3.includes('75 g Zucker'), `Schritt 3: Quarkfüllung, 9 Zutaten (${s3.join(' | ')})`);
  const segs = await page.locator('[data-testid^="cook-seg-"]').evaluateAll((els) => els.map((e) => getComputedStyle(e).backgroundColor));
  check(segs.length === 6 && segs[0] === 'rgb(242, 117, 166)' && segs[2] === 'rgb(242, 117, 166)' && segs[3] !== segs[0], `Fortschritt: erledigte Schritte in Akzentfarbe (Candy Pink) – ${segs.join(', ')}`);
  await shot('103-kochmodus-quarkfuellung');

  // ── 3. Timer: 60 Minuten backen, parallel 10 Minuten, Pause/Fortsetzen/Zurücksetzen, Ablauf mit Signal ──
  await id('cook-next').click();
  check((await title()) === 'Backen', 'Schritt 4: „Backen“');
  const t60 = 't_3_3-0';
  check((await id(`cook-clock-${t60}`).innerText()) === '1:00:00' && (await id(`cook-timer-${t60}`).innerText()).includes('Backen · 1 Std.'), 'Timer automatisch angeboten: 1:00:00 Backen (1 Std.)');
  await id(`cook-timer-plus-${t60}`).click();
  check((await id(`cook-clock-${t60}`).innerText()) === '1:01:00', 'Timer manuell angepasst: +1 Min.');
  await id(`cook-timer-minus-${t60}`).click();
  await id(`cook-timer-start-${t60}`).click();
  await page.clock.fastForward('05:00');
  await page.waitForTimeout(400);
  check((await id(`cook-clock-${t60}`).innerText()) === '55:00', `Timer läuft: 55:00 nach 5 Minuten (${await id(`cook-clock-${t60}`).innerText()})`);
  await id(`cook-timer-pause-${t60}`).click();
  await page.clock.fastForward('03:00');
  await page.waitForTimeout(300);
  check((await id(`cook-clock-${t60}`).innerText()) === '55:00' && (await id(`cook-timer-${t60}`).innerText()).includes('pausiert'), 'Pausiert: Zeit bleibt stehen');
  await id(`cook-timer-resume-${t60}`).click();
  await id('cook-next').click();
  check((await title()) === 'Baiser zubereiten' && (await items()).join('|') === '3 Stück Eiweiß (Größe M)|100 g Feinkörniger Zucker', `Schritt 5: Baiser (${(await items()).join(' | ')})`);
  check((await id(`cook-running-${t60}`).count()) === 1 && /Backen · 5\d:\d\d/.test(await id(`cook-running-${t60}`).innerText()), 'Timer läuft beim Schrittwechsel weiter (oben sichtbar)');
  const t10 = 't_4_4-0';
  await id(`cook-timer-start-${t10}`).click();
  await page.clock.fastForward('02:00');
  await page.waitForTimeout(400);
  check(/^0?7:5\d|^08:00/.test(await id(`cook-clock-${t10}`).innerText()), `Zweiter Timer parallel (${await id(`cook-clock-${t10}`).innerText()})`);
  await id(`cook-timer-reset-${t10}`).click();
  check((await id(`cook-clock-${t10}`).innerText()) === '10:00', 'Zurücksetzen: 10:00');
  await shot('104-kochmodus-timer');

  // ── 4. Fortschritt nach Neustart: Weiterkochen, Restzeit aus dem Zeitstempel ──
  await page.reload();
  await id('today-screen').waitFor();
  w = await wl();
  const sess = (await cooking())[torte.id];
  check(sess && sess.step === 4 && sess.done.join(',') === '0,1,2,3' && sess.timers.some((t) => t.id === t60 && t.state === 'running' && t.endsAt), 'Fortschritt gespeichert: Schritt 5, erledigte Schritte, laufender Timer mit Endzeit');
  await page.clock.fastForward('10:00');
  await id('tab-rezepte').click();
  await id(`recipe-${torte.id}`).click();
  await id('cook-start').waitFor();
  check((await id('cook-start').innerText()).includes('Weiterkochen'), 'Rezeptansicht nach Neustart: „Weiterkochen“');
  await id('cook-start').click();
  check((await id('cook-resume-continue').count()) === 1 && (await id('cook-resume-restart').count()) === 1, 'Auswahl „Weiterkochen“ / „Von vorne beginnen“');
  await shot('105-weiterkochen');
  await id('cook-resume-continue').click();
  await id('cook-mode').waitFor();
  await page.waitForTimeout(400);
  const left = await id(`cook-running-${t60}`).innerText();
  check((await counter()) === 'Schritt 5 von 6' && /Backen · 4[23]:\d\d/.test(left), `Weitergekocht bei Schritt 5, Backtimer ohne Unterbrechung weitergelaufen (${left})`);
  // Schrittanzeige: direkt zu einem Schritt springen
  await id('cook-counter').click();
  await id('cook-list-1').click();
  check((await counter()) === 'Schritt 2 von 6', 'Schrittliste: direkt zu Schritt 2');
  await id('cook-seg-4').click();
  check((await counter()) === 'Schritt 5 von 6', 'Fortschrittsleiste: Sprung zu Schritt 5');
  // Ablauf: Signal + Anzeige
  await page.evaluate(() => {
    window.__beeps = 0;
    const o = window.AudioContext.prototype.createOscillator;
    window.AudioContext.prototype.createOscillator = function () { window.__beeps++; return o.call(this); };
  });
  await page.clock.fastForward('45:00');
  await page.waitForTimeout(600);
  check((await id(`cook-running-${t60}`).innerText()).includes('fertig') && (await page.evaluate(() => window.__beeps)) > 0, 'Timer abgelaufen: Ton und Hinweis');
  await id(`cook-running-${t60}`).click();
  check((await id(`cook-clock-${t60}`).innerText()) === 'Zeit ist um!', 'Abgelaufener Timer deutlich markiert');
  await shot('106-timer-abgelaufen');

  // ── 5. Abschluss: als gegessen eintragen – nur die gegessene Menge ──
  await id('cook-seg-5').click();
  await id('cook-next').click();
  await id('cook-finish').waitFor();
  check((await id('cook-finish').innerText()).includes('Guten Appetit!') && (await id('cook-finish').innerText()).includes('Dein Rezept ist fertig.'), 'Abschluss: „Guten Appetit! Dein Rezept ist fertig.“');
  await id('cook-eat-open').click();
  await id('cook-eat-amount-plus').click();
  check((await id('cook-eat-amount-value').innerText()).includes('1,5 Stück'), 'Gegessene Menge wählbar (1,5 Stück)');
  await id('cook-eat-slot-snack').click();
  await shot('107-abschluss');
  await id('cook-eat-save').click();
  await id('cook-logged').waitFor();
  const entry = Object.values((await state()).diary).find((e) => e.recipeId === torte.id);
  check(entry && entry.amount === 1.5 && entry.unit === 'piece' && entry.slot === 'snack', `Tagebuch: 1,5 Stück als Snack (nicht alle 12) – ${JSON.stringify(entry && { amount: entry.amount, unit: entry.unit, slot: entry.slot })}`);
  await id('cook-finish-back').click();
  await id('recipe-detail').waitFor();
  w = await wl();
  check(w.active === 0 && !(await cooking())[torte.id] && (await id('cook-start').innerText()).includes('Jetzt kochen'), 'Nach dem Kochen: Wake Lock freigegeben, Fortschritt abgeschlossen');

  // ── 6. Portionen: Suppe für 2 statt 4, Zeitspanne „20–25 Minuten“, nach Gefühl ──
  await importText('Kartoffelsuppe\nFür 4 Portionen\n\nZutaten\n800 g Kartoffeln\n1 l Gemüsebrühe\nSalz\n\nZubereitung\n1. Kartoffeln schälen und würfeln.\n2. Die Kartoffeln in der Gemüsebrühe 20–25 Minuten köcheln lassen.\n3. Pürieren und mit Salz abschmecken.');
  const soup = Object.values((await state()).recipes).find((r) => r.title === 'Kartoffelsuppe');
  for (let k = 0; k < 10 && (await id('detail-servings-value').innerText()).trim() !== '2 Port.'; k++) await id((await id('detail-servings-value').innerText()).trim().startsWith('1') ? 'detail-servings-plus' : 'detail-servings-minus').click();
  await id('cook-start').click();
  await id('cook-mode').waitFor();
  check((await title()) === 'Kartoffeln vorbereiten' && (await items()).join('|') === '400 g Kartoffeln', `Portionsumrechnung: 400 g Kartoffeln für 2 Portionen (${(await items()).join(' | ')})`);
  await id('cook-next').click();
  const s2 = await items();
  check(s2.includes('0,5 l Gemüsebrühe') && s2.some((t) => t.startsWith('Kartoffeln') && t.includes('aus Schritt 1')), `Schritt 2: Brühe umgerechnet, Kartoffeln als Rückverweis (${s2.join(' | ')})`);
  const tr = 't_1_1-0';
  check((await id(`cook-clock-${tr}`).innerText()) === '20:00' && (await id(`cook-opt-${tr}-25`).count()) === 1, 'Zeitspanne: 20–25 Minuten wählbar');
  await id(`cook-opt-${tr}-25`).click();
  check((await id(`cook-clock-${tr}`).innerText()) === '25:00', 'Spanne: 25 Minuten gewählt');
  await id('cook-next').click();
  check((await items()).some((t) => /^Nach Gefühl Salz/.test(t)), `„nach Gefühl“ ohne erfundene Menge (${(await items()).join(' | ')})`);
  await id('cook-close').click();
  await id('recipe-detail').waitFor();
  check((await id('cook-start').innerText()).includes('Weiterkochen'), 'Schließen: Fortschritt bleibt erhalten');
  await id('cook-start').click();
  await id('cook-resume-restart').click();
  await id('cook-mode').waitFor();
  check((await counter()) === 'Schritt 1 von 3', '„Von vorne beginnen“ startet bei Schritt 1');
  await id('cook-close').click();

  // ── 7. Zuordnung im Editor korrigieren ──
  await id('recipe-edit').click();
  await id('editor-steps').waitFor();
  await id('step-2').scrollIntoViewIfNeeded();
  await id('step-2').click();
  const brueheId = soup.ingredients.find((i) => i.name === 'Gemüsebrühe').id;
  await id(`step-ings-2`).waitFor();
  check((await id(`step-ing-2-${brueheId}`).getAttribute('aria-checked')) !== 'true', 'Editor: Zutaten je Schritt (automatisch erkannt)');
  await id(`step-ing-2-${brueheId}`).click();
  await shot('108-editor-zuordnung');
  await id('editor-save').click();
  await id('recipe-detail').waitFor();
  const soup2 = Object.values((await state()).recipes).find((r) => r.id === soup.id);
  check(Array.isArray(soup2.stepIngredients) && soup2.stepIngredients[2].includes(brueheId) && soup2.stepIngredients[0].length === 1, `Gespeichert: korrigierte Zuordnung (${JSON.stringify(soup2.stepIngredients)})`);
  await id('cook-start').click();
  if (await id('cook-resume-restart').count()) await id('cook-resume-restart').click();
  await id('cook-mode').waitFor();
  await id('cook-seg-2').click();
  check((await items()).some((t) => t.includes('Gemüsebrühe')), 'Kochmodus nutzt die korrigierte Zuordnung');
  await id('cook-close').click();

  // ── 8. iPad quer, Harbor Blue ──
  await id('tab-profil').click();
  await id('row-design').waitFor();
  if (!(await id('design-card').count())) await id('row-design').click();
  await id('design-harbor').click();
  await page.waitForTimeout(300);
  await page.setViewportSize({ width: 1180, height: 820 });
  await id('tab-rezepte').click();
  await id(`recipe-${torte.id}`).click();
  await id('cook-start').click();
  await id('cook-mode').waitFor();
  await id('cook-seg-2').click();
  await page.waitForTimeout(300);
  const segH = await page.locator('[data-testid="cook-seg-0"]').evaluate((e) => getComputedStyle(e).backgroundColor);
  check(segH === 'rgb(91, 145, 191)', `Harbor Blue: Fortschritt in Ocean Blue (${segH})`);
  const tb = await id('cook-step-text').boundingBox();
  const ib = await id('cook-items').boundingBox();
  check(ib.x > tb.x + tb.width - 5 && (await noHScroll()), 'iPad quer: Anleitung und Zutaten nebeneinander, kein horizontales Scrollen');
  check((await id('cook-next').boundingBox()).height >= 52, 'Große Bedienflächen');
  await shot('109-kochmodus-ipad-harbor');
  await page.setViewportSize({ width: 820, height: 1180 });
  await page.waitForTimeout(300);
  check(await noHScroll(), 'iPad hoch: kein horizontales Scrollen');
  await shot('110-kochmodus-ipad-hoch');
  await id('cook-close').click();

  // ── 9. Gerät ohne Wake Lock: dezenter Hinweis ──
  await page.evaluate(() => localStorage.setItem('e2e-no-wakelock', '1'));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await id('today-screen').waitFor();
  await id('tab-rezepte').click();
  await id(`recipe-${soup.id}`).click();
  await id('cook-start').click();
  if (await id('cook-resume-continue').count()) await id('cook-resume-continue').click();
  await id('cook-mode').waitFor();
  check((await id('cook-awake-hint').count()) === 1 && (await id('cook-awake-hint').innerText()).includes('nicht wach halten'), 'Ohne Wake Lock: dezenter Hinweis');
  await id('cook-close').click();

  check(errors.length === 0, `Keine Laufzeitfehler${errors.length ? ': ' + errors.join(' | ') : ''}`);
  console.log(failures ? `${failures} Prüfung(en) fehlgeschlagen` : 'Alle Prüfungen bestanden');
  await browser.close();
  server.close();
  process.exit(failures ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
