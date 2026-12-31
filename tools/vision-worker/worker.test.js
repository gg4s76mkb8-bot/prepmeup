// Tests für den Worker ohne echten API-Schlüssel: Anmelde-Token mit eigenem Testschlüssel signiert,
// Modell-Schnittstelle durch einen lokalen Server ersetzt (prüft die gesendete Anfrage).
import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, test } from 'node:test';
import worker from './worker.js';

const PROJECT = 'demo-prepmeup';
const ORIGIN = 'https://example.github.io';
let server, base, keys, lastBody;
let modelReply = () => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(FAKE) }] });

const FAKE = {
  legible: true,
  title: 'Test',
  servings: null,
  ingredients: [{ amount: '250', unit: 'g', name: 'Mehl', note: null, unsure: false, original: '250g Mehl' }],
  steps: [],
  info: [],
  notes: [],
  unreadable: [],
  transcription: 'Test\n250g Mehl',
};

const b64url = (buf) => Buffer.from(buf).toString('base64url');
async function token(claims = {}) {
  const now = Math.floor(Date.now() / 1000);
  const h = b64url(JSON.stringify({ alg: 'RS256', kid: 'k1', typ: 'JWT' }));
  const p = b64url(JSON.stringify({ aud: PROJECT, iss: `https://securetoken.google.com/${PROJECT}`, sub: 'uid1', iat: now, exp: now + 3600, ...claims }));
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', keys.privateKey, new TextEncoder().encode(`${h}.${p}`));
  return `${h}.${p}.${b64url(sig)}`;
}

before(async () => {
  keys = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
  const jwk = { ...(await crypto.subtle.exportKey('jwk', keys.publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' };
  server = http.createServer((req, res) => {
    let data = '';
    req.on('data', (c) => (data += c));
    req.on('end', () => {
      res.setHeader('Content-Type', 'application/json');
      if (req.url === '/jwks') return res.end(JSON.stringify({ keys: [jwk] }));
      lastBody = { url: req.url, headers: req.headers, body: JSON.parse(data) };
      res.end(JSON.stringify({ id: 'msg_1', type: 'message', role: 'assistant', model: lastBody.body.model, usage: { input_tokens: 10, output_tokens: 5 }, ...modelReply() }));
    });
  });
  await new Promise((r) => server.listen(0, r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

const env = () => ({ ANTHROPIC_API_KEY: 'test-key', ANTHROPIC_BASE_URL: base, JWKS_URL: `${base}/jwks`, FIREBASE_PROJECT_ID: PROJECT, ALLOWED_ORIGIN: ORIGIN });
const call = async (body, { auth, origin = ORIGIN, e = env() } = {}) => {
  const headers = { 'Content-Type': 'application/json', Origin: origin };
  if (auth !== null) headers.Authorization = `Bearer ${auth ?? (await token())}`;
  return worker.fetch(new Request('https://w.example/', { method: 'POST', headers, body: JSON.stringify(body) }), e);
};
const img = { type: 'image/jpeg', data: Buffer.from('fake-jpeg').toString('base64') };

test('liest ein Bild: Bild + Anweisung + Schema gehen an das Modell, Ergebnis kommt gegliedert zurück', async () => {
  const res = await call({ images: [img] });
  assert.equal(res.status, 200);
  const out = await res.json();
  assert.deepEqual(out.result, FAKE);
  const b = lastBody.body;
  assert.match(lastBody.url, /^\/v1\/messages/);
  assert.match(lastBody.headers['anthropic-beta'], /server-side-fallback-2026-07-01/);
  assert.equal(lastBody.headers.authorization, 'Bearer test-key');
  assert.equal(b.model, 'claude-opus-5-6');
  assert.equal(b.output_config.format.type, 'json_schema');
  assert.equal(b.output_config.effort, 'medium');
  assert.equal(b.fallbacks, 'default');
  assert.equal(b.messages[0].content[0].type, 'image');
  assert.equal(b.messages[0].content[0].source.data, img.data);
  assert.match(b.system, /Erfinde nichts/);
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), ORIGIN);
});

test('mehrere Bilder in einer Anfrage', async () => {
  await call({ images: [img, img, img] });
  assert.equal(lastBody.body.messages[0].content.filter((c) => c.type === 'image').length, 3);
  assert.match(lastBody.body.messages[0].content.at(-1).text, /3 Bilder desselben Rezepts/);
});

test('ohne gültige Anmeldung: 401, das Modell wird nicht gefragt', async () => {
  lastBody = undefined;
  assert.equal((await call({ images: [img] }, { auth: null })).status, 401);
  assert.equal((await call({ images: [img] }, { auth: await token({ aud: 'anderes-projekt' }) })).status, 401);
  assert.equal((await call({ images: [img] }, { auth: await token({ exp: Math.floor(Date.now() / 1000) - 10 }) })).status, 401);
  const t = await token();
  assert.equal((await call({ images: [img] }, { auth: t.slice(0, -4) + 'AAAA' })).status, 401);
  assert.equal(lastBody, undefined);
});

test('fremde Website: 403; ungültige Bilder: 400; ohne Schlüssel: 503', async () => {
  assert.equal((await call({ images: [img] }, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await call({ images: [] })).status, 400);
  assert.equal((await call({ images: Array(7).fill(img) })).status, 400);
  assert.equal((await call({ images: [{ type: 'text/html', data: 'PGI+' }] })).status, 400);
  assert.equal((await call({ images: [img] }, { e: { ...env(), ANTHROPIC_API_KEY: '' } })).status, 503);
});

test('abgelehnte oder unvollständige Antwort ⇒ verständliche Meldung statt kaputter Daten', async () => {
  modelReply = () => ({ stop_reason: 'schema_enforcement_failed', content: [] });
  const res = await call({ images: [img] });
  assert.equal(res.status, 502);
  assert.match((await res.json()).error, /nicht ausgewertet/);
  modelReply = () => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(FAKE) }] });
});

const FAKE_TEXT = {
  recipe: true,
  title: 'Tränchentorte',
  categories: ['Kuchen', 'Dessert'],
  yield: '1 Springform (26 cm), 12 Stücke',
  times: ['Zubereitung: ca. 50 Minuten'],
  temperatures: ['180 °C Ober-/Unterhitze'],
  groups: [{ name: 'Für den Knetteig', ingredients: [{ amount: '150', unit: 'g', name: 'Weizenmehl', note: null }] }],
  steps: ['Mehl sieben.'],
  nutrition: [{ scope: 'pro Stück', text: '378 kcal' }],
  description: null,
  storage: null,
  notes: [],
};

test('Textanalyse: Text + Anweisung + Schema gehen an das Modell, gegliedertes Ergebnis zurück', async () => {
  modelReply = () => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(FAKE_TEXT) }] });
  const res = await call({ text: 'Tränchentorte\nZutaten für den Knetteig\n150 g Weizenmehl' });
  assert.equal(res.status, 200);
  assert.deepEqual((await res.json()).result, FAKE_TEXT);
  const sent = lastBody.body;
  assert.match(sent.system, /Erfinde nichts/);
  assert.equal(sent.output_config.format.schema.required.includes('groups'), true);
  assert.match(sent.messages[0].content[0].text, /<rezepttext>\nTränchentorte/);
  assert.equal(sent.messages[0].content.some((c) => c.type === 'image'), false);
  modelReply = () => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(FAKE) }] });
});

test('Textanalyse: leer oder zu lang ⇒ 400, ohne Anmeldung ⇒ 401', async () => {
  lastBody = undefined;
  assert.equal((await call({ text: '  ' })).status, 400);
  assert.equal((await call({ text: 'x'.repeat(30001) })).status, 400);
  assert.equal((await call({ text: 'Kuchen' }, { auth: null })).status, 401);
  assert.equal(lastBody, undefined);
});

const FAKE_MEAL = {
  recognized: true,
  reason: null,
  dish: 'Lachs mit Kartoffeln und Brokkoli',
  items: [
    { name: 'Lachsfilet', grams: 150, grams_min: 130, grams_max: 170, preparation: 'gebraten', cooked: true, role: 'hauptbestandteil', visible: true, confidence: 'hoch', per100: { kcal: 210, protein: 22, carbs: 0, fat: 13, fiber: 0 } },
    { name: 'Bratöl', grams: 5, grams_min: 0, grams_max: 10, preparation: null, cooked: false, role: 'fett', visible: false, confidence: 'niedrig', per100: { kcal: 880, protein: 0, carbs: 0, fat: 100, fiber: 0 } },
  ],
  questions: ['Wurde der Lachs mit Öl gebraten?'],
};

test('Mahlzeitenfoto: eigene Anweisung und eigenes Schema, Hinweis der Person geht mit, höchstens 4 Fotos', async () => {
  modelReply = () => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(FAKE_MEAL) }] });
  const res = await call({ mode: 'meal', images: [img, img], note: 'Mit einem Esslöffel Olivenöl gebraten.' });
  assert.equal(res.status, 200);
  assert.deepEqual((await res.json()).result, FAKE_MEAL);
  const sent = lastBody.body;
  assert.match(sent.system, /Mahlzeiten/);
  assert.match(sent.system, /NIE als items mit visible true/);
  assert.equal(sent.output_config.format.schema.required.includes('items'), true);
  assert.equal(sent.messages[0].content.filter((c) => c.type === 'image').length, 2);
  assert.match(sent.messages[0].content.at(-1).text, /2 Fotos derselben Mahlzeit[\s\S]*<hinweis_der_person>\nMit einem Esslöffel Olivenöl gebraten\./);
  assert.equal((await call({ mode: 'meal', images: Array(5).fill(img) })).status, 400);
  lastBody = undefined;
  assert.equal((await call({ mode: 'meal', images: [img] }, { auth: null })).status, 401);
  assert.equal(lastBody, undefined);
  modelReply = () => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(FAKE) }] });
});
