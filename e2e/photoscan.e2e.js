/**
 * End-to-End: „Neues Rezept anlegen“ → „Text aus Foto oder Screenshot auslesen“ mit echter Texterkennung.
 *
 * Abnahmefälle (im Browser nachgestellte, neutrale Bilder – keine fremden Fotos):
 *   1. gedrucktes Kochbuch (zweispaltig, leicht schief, Seitenzahl, Ornament)
 *   2. handschriftliches Rezept (Handschrift-Schrift „Caveat“, SIL Open Font License, liniertes Papier)
 *   3. digitaler Screenshot (Social-Media-Ansicht mit Bedienelementen) – in zwei Bildern, das zweite später ergänzt
 *   4. Foto mit überlagertem Text (unruhiger Bildhintergrund)
 *   5. Zutaten und Zubereitung im Fließtext (Notiz-App)
 * Geprüft: kein Zeichensalat, keine doppelten Zutaten, Schritte richtig zugeordnet, Unsicheres markiert,
 * Lesebild wird nicht automatisch Rezeptfoto, eigene Eingaben bleiben erhalten.
 *
 *   npx expo export --platform web && node e2e/photoscan.e2e.js   # optional: SHOTS=/pfad
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const DIST = path.join(__dirname, '..', 'dist');
const SHOTS = process.env.SHOTS || path.join(__dirname, 'screenshots');
fs.mkdirSync(SHOTS, { recursive: true });
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.ttf': 'font/ttf', '.png': 'image/png', '.webp': 'image/webp', '.ico': 'image/x-icon', '.json': 'application/json', '.wasm': 'application/wasm' };
const server = http.createServer((req, res) => {
  let p = path.join(DIST, decodeURIComponent(req.url.split('?')[0]));
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(DIST, 'index.html');
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(res);
});
const CAVEAT = `data:font/woff2;base64,${fs.readFileSync(path.join(__dirname, 'fixtures', 'caveat-latin.woff2')).toString('base64')}`;
const DEBUG = !!process.env.DEBUG;

let failures = 0;
const check = (cond, msg) => {
  console.log(`${cond ? '✔' : '✘'} ${msg}`);
  if (!cond) failures++;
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

  // ── kurzes Onboarding (lokal) ──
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
  if (DEBUG) await page.evaluate(() => { window.__ocrDebug = []; });

  // ── Testbilder ──
  const render = async (file, w, h, html) => {
    const p2 = await ctx.newPage();
    await p2.setViewportSize({ width: w, height: h });
    await p2.setContent(`<html><head><style>@font-face{font-family:Caveat;src:url(${CAVEAT}) format('woff2')}body{margin:0}</style></head><body>${html}</body></html>`);
    await p2.evaluate(() => document.fonts.ready);
    await p2.waitForTimeout(150);
    await p2.screenshot({ path: file });
    await p2.close();
    return file;
  };
  const img = (n) => path.join(SHOTS, `tmp-scan-${n}.png`);

  // 1. Kochbuchseite: zweispaltig, leicht schief, Seitenzahl, Ornament
  await render(img('kochbuch'), 900, 1180, `
    <div style="width:900px;height:1180px;background:#f6f0e4;font-family:'DejaVu Serif',Georgia,serif;color:#2b2622;overflow:hidden">
      <div style="transform:rotate(1.2deg);transform-origin:50% 50%;padding:60px 70px">
        <div style="height:40px;background:repeating-linear-gradient(45deg,#d9c7a8 0 6px,transparent 6px 14px);opacity:.8;margin-bottom:28px"></div>
        <div style="font-size:46px;font-weight:700">Apfel-Zimt-Muffins</div>
        <div style="font-size:21px;margin:10px 0 30px;color:#5b5048">Für 12 Stück · Zubereitungszeit: 20 Min. · Backzeit: 25 Min.</div>
        <div style="display:flex;gap:50px">
          <div style="width:260px;font-size:22px;line-height:1.75">
            <div style="font-weight:700;letter-spacing:2px">ZUTATEN</div>
            2 Äpfel<br>250 g Mehl<br>2 TL Backpulver<br>1 TL Zimt<br>100 g Zucker<br>2 Eier<br>125 ml Milch<br>80 ml Öl
          </div>
          <div style="flex:1;font-size:22px;line-height:1.6">
            <div style="font-weight:700;letter-spacing:2px">ZUBEREITUNG</div>
            1. Den Backofen auf 180 °C (Umluft 160 °C) vorheizen.<br>
            2. Äpfel schälen und in kleine Würfel schneiden.<br>
            3. Mehl, Backpulver, Zimt und Zucker mischen. Eier, Milch und Öl verrühren und unter die Mehlmischung rühren.<br>
            4. Teig in die Mulden füllen und 25 Minuten backen.
          </div>
        </div>
        <div style="font-size:20px;font-style:italic;margin-top:34px">Serviervorschlag: Mit Puderzucker bestäubt servieren.</div>
        <div style="text-align:center;font-size:18px;margin-top:60px">42</div>
      </div>
    </div>`);

  // 2. Handschrift auf liniertem Papier
  await render(img('handschrift'), 760, 1000, `
    <div style="width:760px;height:1000px;background:#fffdf6 repeating-linear-gradient(transparent 0 47px,#bcd3ea 47px 49px);font-family:Caveat,cursive;color:#1f3b8a;overflow:hidden">
      <div style="transform:rotate(-1deg);padding:30px 60px;font-size:40px;line-height:48px">
        <div style="font-size:52px;line-height:64px">Omas Linsensuppe</div>
        250 g Linsen<br>2 Möhren<br>1 Zwiebel<br>2 Knoblauchzehen<br>1 l Gemüsebrühe<br>Salz nach Gefühl<br>
        Linsen waschen. Gemüse klein<br>schneiden und mit der Brühe<br>30 Min. kochen.
      </div>
    </div>`);

  // 3. Social-Media-Screenshots (zwei Bilder mit Überlappung)
  const phone = (body) => `
    <div style="width:390px;height:844px;background:#fff;font-family:-apple-system,Helvetica,Arial;color:#111">
      <div style="display:flex;justify-content:space-between;padding:14px 26px;font-weight:600;font-size:16px"><span>13:13</span><span>LTE 80 %</span></div>
      <div style="padding:6px 16px;font-size:17px">‹ Zurück</div>
      <div style="padding:8px 16px;font-weight:700;font-size:16px">foodblog.beispiel · Folgen</div>${body}</div>`;
  await render(img('social-1'), 390, 844, phone(`
      <div style="height:300px;background:linear-gradient(135deg,#f3c9a0,#e9925f 60%,#c76a3d)"></div>
      <div style="padding:10px 16px;font-size:15px">♡ 💬 ➤ <b style="margin-left:6px">Gefällt 1.234 Mal</b></div>
      <div style="padding:4px 16px;font-size:17px;line-height:1.45"><b>Cremige One-Pot-Pasta</b><br>Zutaten für 2 Portionen:<br>200 g Spaghetti<br>1 Zwiebel<br>400 ml Gemüsebrühe</div>`));
  await render(img('social-2'), 390, 844, phone(`
      <div style="padding:4px 16px;font-size:17px;line-height:1.45">400 ml Gemüsebrühe<br>100 g Frischkäse<br>1 Handvoll Spinat<br><br>Zubereitung:<br>Zwiebel würfeln und in einem Topf anbraten.<br>Spaghetti und Brühe zugeben und 10 Minuten köcheln.<br>Frischkäse und Spinat unterrühren.<br><span style="color:#2b6cb0">#pasta #onepot</span></div>
      <div style="padding:14px 16px;color:#777;font-size:15px">Alle 48 Kommentare ansehen</div>`));

  // 4. Foto mit überlagertem Text (unruhiger Hintergrund, Muster)
  await render(img('overlay'), 600, 900, `
    <div style="position:relative;width:600px;height:900px;overflow:hidden;background:radial-gradient(circle at 30% 30%,#8fbf6a,#3d6b2a 45%,#1f3a17);font-family:Helvetica,Arial">
      <div style="position:absolute;inset:0;background:repeating-radial-gradient(circle at 70% 60%,rgba(255,255,255,.18) 0 9px,transparent 9px 23px)"></div>
      <div style="position:absolute;top:40px;left:0;right:0;text-align:center;color:#fff;font-size:44px;font-weight:800;text-shadow:0 2px 6px rgba(0,0,0,.5)">ZUCCHINI-PUFFER</div>
      <div style="position:absolute;left:40px;right:40px;top:300px;background:rgba(255,255,255,.92);border-radius:18px;padding:24px 28px;font-size:23px;line-height:1.55;color:#222">
        <b>Zutaten</b><br>2 Zucchini<br>1 Ei<br>4 EL Mehl<br><b>Zubereitung</b><br>Zucchini raspeln, ausdrücken und mit Ei und Mehl verrühren.<br>In Öl goldbraun braten.
      </div>
    </div>`);

  // 5. Fließtext in einer Notiz-App
  await render(img('fliesstext'), 390, 844, `
    <div style="width:390px;height:844px;background:#fbfaf7;font-family:Helvetica,Arial;color:#1c1c1e">
      <div style="padding:18px 18px 6px;color:#d4a017;font-size:17px">‹ Notizen</div>
      <div style="padding:6px 18px;font-size:26px;font-weight:700">Kartoffelpuffer</div>
      <div style="padding:6px 18px;font-size:17px;line-height:1.5">Für 4 Personen 500 g Kartoffeln schälen und fein reiben. 1 Zwiebel fein würfeln. Beides mit 2 Eiern und 3 EL Mehl vermengen, mit Salz und Pfeffer würzen. In heißem Öl portionsweise goldbraun braten.</div>
    </div>`);

  // 6. Bild ohne lesbaren Text (Foto/Muster) – gezielter Hinweis statt Zeichensalat
  await render(img('ohne-text'), 600, 800, `
    <div style="width:600px;height:800px;background:radial-gradient(circle at 40% 40%,#e9b38a,#a5562f 50%,#3b1d10);position:relative">
      <div style="position:absolute;inset:0;background:repeating-conic-gradient(from 10deg,rgba(255,255,255,.14) 0 8deg,transparent 8deg 22deg)"></div>
    </div>`);


  // 7. Foto eines Rezeptzettels als Screenshot aus der Fotomediathek: Statusleiste, Datum, Karton, schräger Zettel,
  //    leeres weißes Blatt, Vorschaubilder – nur der Zettel darf gelesen werden (Rauschen wie bei einer Kamera)
  await render(img('zettel-foto'), 390, 844, `
    <svg width="0" height="0" style="position:absolute"><filter id="n"><feTurbulence type="fractalNoise" baseFrequency="1.4" numOctaves="2" seed="4"/><feColorMatrix values="0 0 0 0 .5  0 0 0 0 .5  0 0 0 0 .5  0 0 0 .55 0"/></filter></svg>
    <div style="width:390px;height:844px;background:#000;position:relative;overflow:hidden;font-family:'DejaVu Sans',Arial,sans-serif">
      <div style="position:absolute;top:12px;left:28px;color:#fff;font-size:16px;font-weight:600">16:08</div>
      <div style="position:absolute;top:44px;left:0;right:0;text-align:center;color:#fff;font-size:15px;font-weight:600">Fotos<br><span style="font-weight:400;font-size:12px">1. November 14:47</span></div>
      <div style="position:absolute;top:118px;left:22px;color:#fff;font-size:12px;border:1px solid #666;border-radius:10px;padding:2px 8px">LIVE</div>
      <div style="position:absolute;top:150px;left:0;width:390px;height:560px;background:#9a7650;overflow:hidden">
        <div style="position:absolute;left:52px;top:70px;width:250px;height:280px;background:#efe9b8;transform:rotate(7deg);padding:22px 20px;box-sizing:border-box;color:#1f2a6b;box-shadow:2px 3px 6px rgba(0,0,0,.35)">
          <div style="font-size:23px;font-weight:700;border-bottom:2px solid #1f2a6b;padding-bottom:4px;margin-bottom:12px">Pfannkuchen</div>
          <div style="font-size:18px;line-height:1.6">200 g Mehl<br>3 Eier<br>400 ml Milch<br>1 Prise Salz</div>
          <div style="font-size:15px;margin-top:8px">Alles verrühren und ausbacken.</div>
        </div>
        <div style="position:absolute;left:150px;top:400px;width:300px;height:200px;background:#e8e8ec;transform:rotate(-8deg)"></div>
      </div>
      <div style="position:absolute;top:730px;left:6px;display:flex;gap:4px">${['#3a6','#a63','#36a','#aa3','#6a3','#a36','#3aa'].map((c) => `<div style="width:48px;height:48px;background:${c}"></div>`).join('')}</div>
      <div style="position:absolute;inset:0;filter:url(#n);opacity:.5"></div>
    </div>`);

  // ── Helfer: neues Rezept, Bilder auslesen, Editor-Inhalt lesen ──
  const newRecipe = async () => {
    await id('tab-rezepte').click();
    await id('new-recipe').click();
    await id('add-own').click();
    await id('editor-sheet').waitFor();
  };
  const scan = async (files, first = true) => {
    const [fc] = await Promise.all([page.waitForEvent('filechooser'), id('editor-scan-library').click()]);
    if (first) check(fc.isMultiple(), 'Mehrere Bilder auf einmal auswählbar');
    await fc.setFiles(files);
    await id('editor-scan-busy').waitFor({ timeout: 10000 }).catch(() => undefined);
    await id('editor-scan-library').waitFor({ timeout: 240000 });
    await page.waitForTimeout(400);
  };
  const editor = () =>
    page.evaluate(() => {
      const q = (s) => [...document.querySelectorAll(s)];
      const val = (t) => document.querySelector(`[data-testid="${t}"] input, input[data-testid="${t}"], [data-testid="${t}"] textarea, textarea[data-testid="${t}"]`)?.value ?? '';
      return {
        title: val('editor-title'),
        servings: document.querySelector('[data-testid="editor-servings-value"]')?.innerText ?? '',
        minutes: val('editor-minutes'),
        bake: val('editor-bake-time'),
        temp: val('editor-temperature'),
        ings: q('[data-testid^="ing-row-"]').map((a) => {
          const k = a.getAttribute('data-testid').slice(8);
          return `${a.innerText.trim()} | ${document.querySelector(`[data-testid="ing-label-${k}"]`)?.innerText.trim() ?? ''}`.trim();
        }),
        steps: q('[data-testid^="step-"]').filter((e) => /^step-\d+$/.test(e.getAttribute('data-testid'))).map((e) => e.innerText.trim()),
        open: document.querySelector('[data-testid="editor-check"]')?.innerText ?? '',
        hint: document.querySelector('[data-testid="editor-scan-hint"]')?.innerText ?? '',
        unclear: q('[data-testid^="editor-unclear-"]').filter((e) => /^editor-unclear-\d+$/.test(e.getAttribute('data-testid'))).map((e) => e.innerText.split('\n')[0]),
        pres: val('editor-presentation-text'),
        photo: !!document.querySelector('[data-testid="editor-photo-frame"]'),
      };
    });
  const names = (e) => e.ings.map((x) => x.split(' | ')[1].split('\n')[0]);
  const gibberish = (e) => [...names(e), ...e.steps, e.title].some((t) => /[|~^_{}<>\\]|(?:\b[A-ZÄÖÜ]{2,}\b.*){3}/.test(t));
  const dump = async (n, e) => {
    if (!DEBUG) return;
    await id('editor-scan-raw-toggle').click();
    const raw = await id('editor-scan-raw').innerText();
    await id('editor-scan-raw-toggle').click();
    const layout = await page.evaluate(() => JSON.stringify(window.__ocrDebug ?? []));
    await page.evaluate(() => { window.__ocrDebug = []; });
    console.log(n, JSON.stringify(e, null, 1), '\nRAW:\n' + raw, '\nLAYOUT:\n' + layout);
  };

  // ── Einstieg: zwei kleine Optionen unter „Neues Rezept anlegen“ ──
  await newRecipe();
  check((await page.locator('[data-testid="editor-sheet"]').innerText()).includes('Neues Rezept anlegen'), 'Überschrift „Neues Rezept anlegen“');
  check((await id('editor-entry-manual').getAttribute('aria-checked')) === 'true', '„Manuell eingeben“ ist vorausgewählt – Formular wie bisher');
  check((await id('editor-entry-scan').innerText()).includes('Text aus Foto oder Screenshot auslesen'), 'Option „Text aus Foto oder Screenshot auslesen“');
  check(!(await id('editor-scan-library').isVisible()), 'Bildauswahl erst nach Wahl der Foto-Option');
  await shot('80-neues-rezept-optionen');
  await id('editor-entry-scan').click();
  check((await id('editor-scan-library').isVisible()) && (await id('editor-scan-camera').isVisible()), 'Mediathek und Kamera');

  // ── 1. Kochbuch ──
  const [fc0] = await Promise.all([page.waitForEvent('filechooser'), id('editor-scan-library').click()]);
  check(fc0.isMultiple(), 'Mehrere Bilder auf einmal auswählbar');
  await fc0.setFiles([img('kochbuch')]);
  await id('editor-scan-busy').waitFor({ timeout: 10000 });
  check((await id('editor-scan-busy').innerText()).includes('Wir bereiten dein Rezept für dich auf'), 'Dezenter Ladehinweis „Wir bereiten dein Rezept für dich auf …“');
  await shot('81-foto-wird-gelesen');
  await id('editor-scan-library').waitFor({ timeout: 240000 });
  await page.waitForTimeout(400);
  let e = await editor();
  await dump('kochbuch', e);
  check(e.title === 'Apfel-Zimt-Muffins', `Kochbuch: Titel (${e.title})`);
  check(e.servings === '12', `Kochbuch: 12 Stück als Menge (${e.servings})`);
  check(e.minutes === '20', `Kochbuch: Zubereitungszeit 20 Min. (${e.minutes})`);
  check(e.bake === '25 Min.' && /^180 °C/.test(e.temp), `Kochbuch: Backzeit und Temperatur (${e.bake} / ${e.temp})`);
  check(names(e).join(',') === 'Äpfel,Mehl,Backpulver,Zimt,Zucker,Eier,Milch,Öl', `Kochbuch: 8 Zutaten in Reihenfolge, ohne Dubletten (${names(e).join(',')})`);
  check(e.ings.some((x) => /^250 g \| Mehl/.test(x)) && e.ings.some((x) => /^80 ml \| Öl/.test(x)), 'Kochbuch: Mengen und Einheiten (250 g Mehl, 80 ml Öl)');
  check(e.steps.length === 4 && /25 Minuten backen/.test(e.steps[3]), `Kochbuch: 4 Schritte, getrennt von den Zutaten (${e.steps.length})`);
  check(!e.steps.some((s) => /Puderzucker/.test(s)) && /Puderzucker/.test(e.pres), 'Kochbuch: Serviervorschlag unter „Anrichten & Präsentieren“, nicht als Schritt');
  check(!e.steps.concat(e.ings).some((s) => /^42\b|\b42$/.test(s)), 'Kochbuch: Seitenzahl und Ornament werden kein Text');
  check(!gibberish(e), 'Kochbuch: kein Zeichensalat');
  check(!e.photo, 'Lesebild wird nicht automatisch Rezeptfoto');
  await id('editor-scan-raw-toggle').click();
  check((await id('editor-scan-raw').innerText()).includes('Muffins'), '„Originaltext anzeigen“ zeigt den erkannten Rohtext');
  await id('editor-scan-raw-toggle').click();
  const shifted = await page.evaluate(() =>
    [...document.querySelectorAll('*')]
      .filter((el) => el.scrollLeft > 0)
      .map((el) => `${el.getAttribute('data-testid') || el.tagName}:${el.scrollLeft}/${el.scrollWidth}/${el.clientWidth}`),
  );
  check(shifted.length === 0, `Kein seitlich verschobener Inhalt nach dem Einlesen (${shifted.join(', ')})`);
  if (DEBUG && shifted.length)
    console.log(
      await page.evaluate(() => {
        const c = [...document.querySelectorAll('*')].find((el) => el.scrollLeft > 0);
        const r = c.getBoundingClientRect();
        return [...c.querySelectorAll('*')]
          .filter((el) => el.getBoundingClientRect().right > r.right + 1 && el.getBoundingClientRect().width > 0)
          .slice(0, 8)
          .map((el) => `${el.getAttribute('data-testid') || el.tagName} ${Math.round(el.getBoundingClientRect().right)} ${(el.innerText || '').slice(0, 40).replace(/\n/g, ' ')}`)
          .join('\n');
      }),
    );
  await shot('82-kochbuch-erkannt');
  await id('editor-scan-as-photo').click();
  await id('editor-scan-image-0').click();
  await id('editor-photo-frame').waitFor();
  check(true, 'Bild nur auf ausdrücklichen Wunsch als Rezeptfoto übernommen');
  await id('editor-kind-cake').click();
  await id('editor-save').click();
  await id('recipe-detail').waitFor().catch(() => undefined);
  await page.waitForTimeout(600);
  check(/Backen 25 Min\..*180 °C/.test(await id('detail-bake').innerText()), 'Rezeptseite: Backzeit und Temperatur');
  await shot('83-kochbuch-gespeichert');
  if (await id('back').count()) await id('back').click();
  await page.waitForTimeout(400);

  // ── 2. Handschrift + eigene Eingaben bleiben erhalten ──
  await newRecipe();
  await id('editor-title').locator('input').fill('Meine Linsensuppe').catch(async () => id('editor-title').fill('Meine Linsensuppe'));
  await id('editor-entry-scan').click();
  await scan([img('handschrift')], false);
  e = await editor();
  await dump('handschrift', e);
  check(e.title === 'Meine Linsensuppe', 'Handschrift: bereits eingegebener Titel wird nicht überschrieben');
  check(names(e).join(',') === 'Linsen,Möhren,Zwiebel,Knoblauch,Gemüsebrühe,Salz', `Handschrift: alle 6 Zutaten erkannt (${names(e).join(', ')})`);
  check(e.ings.some((x) => /^2 Zehen \| Knoblauch/.test(x)) && e.ings.some((x) => /^1 l \| Gemüsebrühe/.test(x)) && e.ings.some((x) => /^Nach Gefühl \| Salz/.test(x)), 'Handschrift: „2 Knoblauchzehen“ ⇒ 2 Zehen, „1 l“, „Salz nach Gefühl“ ohne Zahl');
  check(e.ings.some((x) => /Unsicher gelesen/.test(x)), 'Handschrift: unsicher gelesene Angaben zur Prüfung markiert');
  check(!gibberish(e), 'Handschrift: kein Zeichensalat');
  check(e.steps.length >= 1 && !names(e).some((n) => /waschen|schneiden|kochen/.test(n)), 'Handschrift: Schritte nicht unter den Zutaten');
  await shot('84-handschrift-erkannt');
  await id('sheet-close').click();
  await page.waitForTimeout(300);
  if (await id('discard-confirm').count()) await id('discard-confirm').click();

  // ── 3. Screenshots: erst eins, dann ein weiteres ergänzen ──
  await newRecipe();
  await id('editor-entry-scan').click();
  await scan([img('social-1')], false);
  await scan([img('social-2')], false);
  e = await editor();
  await dump('social', e);
  check(e.title === 'Cremige One-Pot-Pasta', `Screenshot: Titel (${e.title})`);
  check(e.servings === '2', 'Screenshot: 2 Portionen');
  check(names(e).join(',') === 'Spaghetti,Zwiebel,Gemüsebrühe,Frischkäse,Spinat', `Screenshot: überlappende Zutat nur einmal (${names(e).join(',')})`);
  check(e.steps.length === 3, `Screenshot: 3 Schritte aus dem zweiten Bild ergänzt (${e.steps.length})`);
  check(![e.title, ...names(e), ...e.steps].some((t) => /13:13|Zurück|Folgen|Gefällt|Kommentare|#pasta/.test(t)), 'Screenshot: Bedienelemente, Hashtags und Statusleiste entfernt');
  await shot('85-screenshots-ergaenzt');
  await id('sheet-close').click();
  await page.waitForTimeout(300);
  if (await id('discard-confirm').count()) await id('discard-confirm').click();

  // ── 4. Foto mit überlagertem Text ──
  await newRecipe();
  await id('editor-entry-scan').click();
  await scan([img('overlay')], false);
  e = await editor();
  await dump('overlay', e);
  check(names(e).join(',') === 'Zucchini,Ei,Mehl', `Foto mit Text: nur die Zutaten, kein Bildinhalt (${names(e).join(',')})`);
  check(e.steps.length === 2 && !gibberish(e), `Foto mit Text: 2 Schritte, kein Zeichensalat (${e.steps.length})`);
  await id('sheet-close').click();
  await page.waitForTimeout(300);
  if (await id('discard-confirm').count()) await id('discard-confirm').click();

  // ── 5. Fließtext ──
  await newRecipe();
  await id('editor-entry-scan').click();
  await scan([img('fliesstext')], false);
  e = await editor();
  await dump('fliesstext', e);
  check(e.title === 'Kartoffelpuffer' && e.servings === '4', `Fließtext: Titel und Portionen (${e.title}, ${e.servings})`);
  check(['Kartoffeln', 'Zwiebel', 'Eier', 'Mehl'].every((n) => names(e).includes(n)), `Fließtext: genannte Zutaten übernommen (${names(e).join(', ')})`);
  check(e.ings.some((x) => /^500 g \| Kartoffeln/.test(x)), 'Fließtext: Menge aus dem Satz (500 g Kartoffeln)');
  check(/prüfen/i.test(e.open), 'Fließtext: übernommene Zutaten zur Prüfung markiert');
  check(e.steps.length >= 3 && /goldbraun braten/.test(e.steps[e.steps.length - 1]), `Fließtext: Schritte vollständig (${e.steps.length})`);
  await shot('86-fliesstext-erkannt');

  // ── 6. Bild ohne Text ──
  await id('sheet-close').click();
  await page.waitForTimeout(300);
  if (await id('discard-confirm').count()) await id('discard-confirm').click();
  await newRecipe();
  await id('editor-entry-scan').click();
  await scan([img('ohne-text')], false);
  e = await editor();
  check(/Kein Rezepttext erkannt/.test(e.hint) && e.ings.length === 0 && !e.title, `Bild ohne Text: gezielter Hinweis, kein Zeichensalat (${e.hint})`);
  await shot('88-kein-text-hinweis');


  // ── 7. Rezeptzettel im Foto: Bereich erkennen, Ausschnitt anpassen ──
  await id('sheet-close').click();
  await page.waitForTimeout(300);
  if (await id('discard-confirm').count()) await id('discard-confirm').click();
  await newRecipe();
  await id('editor-entry-scan').click();
  await scan([img('zettel-foto')], false);
  e = await editor();
  await dump('zettel-foto', e);
  check(await id('editor-scan-detected').isVisible(), '„Rezeptbereich erkannt“ beim fotografierten Zettel');
  await id('editor-scan-raw-toggle').click();
  const zettelRaw = await id('editor-scan-raw').innerText();
  await id('editor-scan-raw-toggle').click();
  check(!/16:08|November|LIVE|Fotos/.test(zettelRaw), `Uhrzeit, Datum und Bedienelemente der Fotomediathek werden nicht gelesen (${zettelRaw.replace(/\n/g, ' / ')})`);
  check(e.title === 'Pfannkuchen', `Zettel: Titel (${e.title})`);
  check(names(e).join(',') === 'Mehl,Eier,Milch,Salz', `Zettel: Zutaten ohne Hintergrund (${names(e).join(', ')})`);
  check(!gibberish(e), 'Zettel: kein Zeichensalat aus Karton, Blatt und Vorschaubildern');
  await shot('89-rezeptbereich-erkannt');
  // Ausschnitt anpassen: Ecke ziehen, neu auslesen – das frühere Ergebnis wird ersetzt, nicht verdoppelt
  await id('editor-scan-crop-open').click();
  await id('editor-scan-crop').waitFor();
  for (const i of [0, 1, 2, 3]) check(!!(await id(`editor-scan-crop-corner-${i}`).boundingBox())?.width, `Ecke ${i + 1} zum Ziehen (${JSON.stringify(await id(`editor-scan-crop-corner-${i}`).boundingBox())})`);
  const c0 = await id('editor-scan-crop-corner-0').boundingBox();
  await page.mouse.move(c0.x + c0.width / 2, c0.y + c0.height / 2);
  await page.mouse.down();
  await page.mouse.move(c0.x + c0.width / 2 - 12, c0.y + c0.height / 2 - 12, { steps: 6 });
  await page.mouse.up();
  const c0b = await id('editor-scan-crop-corner-0').boundingBox();
  check(Math.abs(c0b.x - c0.x) > 5, 'Ecke lässt sich verschieben');
  await shot('90-bildausschnitt-anpassen');
  await id('editor-scan-crop-apply').click();
  await id('editor-scan-busy').waitFor({ timeout: 10000 }).catch(() => undefined);
  await id('editor-scan-library').waitFor({ timeout: 240000 });
  await page.waitForTimeout(400);
  e = await editor();
  check(names(e).join(',') === 'Mehl,Eier,Milch,Salz' && e.steps.length === 1, `Nach „Rezept auslesen“: Ergebnis ersetzt, keine Dubletten (${names(e).join(', ')} / ${e.steps.length} Schritt)`);
  check(await id('editor-scan-review').isVisible(), '„Entwurf prüfen“ nach dem Auslesen');

  // ── iPad + Harbor Blue ──
  await id('sheet-close').click();
  await page.waitForTimeout(300);
  if (await id('discard-confirm').count()) await id('discard-confirm').click();
  await id('tab-profil').click();
  await id('row-design').waitFor();
  if (!(await id('design-card').count())) await id('row-design').click();
  await id('design-harbor').click();
  await page.waitForTimeout(300);
  await page.setViewportSize({ width: 1180, height: 820 });
  await newRecipe();
  await id('editor-entry-scan').click();
  await scan([img('kochbuch')], false);
  check(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'iPad: kein horizontales Scrollen');
  await shot('87-foto-rezept-ipad-harbor');

  check(errors.length === 0, `Keine Laufzeitfehler (${errors.join(' | ')})`);
  if (!DEBUG) for (const n of ['kochbuch', 'handschrift', 'social-1', 'social-2', 'overlay', 'fliesstext', 'ohne-text', 'zettel-foto']) fs.rmSync(img(n), { force: true });
  await browser.close();
  server.close();
  if (failures) {
    console.log(`\n${failures} Prüfung(en) fehlgeschlagen`);
    process.exit(1);
  }
  console.log('\nAlle Prüfungen bestanden');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
