/**
 * Prepmeup – Rezept-Bilderkennung (Cloudflare Worker).
 *
 * Liest Rezeptfotos (Handschrift, Kochbuch, Rezeptkarte, Screenshot) mit einem multimodalen KI-Modell (Claude)
 * direkt aus dem Bild und liefert eine gegliederte, wortgetreue Fassung zurück. Die App bereitet sie mit
 * derselben Kette auf wie alle anderen Quellen (Einheiten, Zutatenabgleich, Nährwerte).
 *
 * Sicherheit und Datenschutz:
 * - Der API-Schlüssel liegt nur hier als Worker-Secret (ANTHROPIC_API_KEY), nie in der App.
 * - Nur angemeldete Prepmeup-Nutzer: Firebase-ID-Token wird geprüft (Signatur, Projekt, Ablauf).
 * - Antwortet nur der eigenen App-Adresse (ALLOWED_ORIGIN); höchstens 6 Bilder, 8 MB je Anfrage.
 * - Bilder werden nicht gespeichert; die App schickt nur den ausgeschnittenen Rezeptbereich.
 *
 * Einrichtung: README → „Rezept-Bilderkennung (KI) einrichten“.
 */
import Anthropic from '@anthropic-ai/sdk';

const MAX_IMAGES = 6;
const MAX_BYTES = 8 * 1024 * 1024;
const DEFAULT_MODEL = 'claude-opus-5-6';
const GOOGLE_JWKS = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
const MEDIA = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);

export const PROMPT = `Du liest Rezepte aus Fotos und Screenshots für die Rezept-App „Prepmeup“.
Die Bilder gehören zu EINEM Rezept (z. B. Vorder- und Rückseite oder mehrere Screenshots). Lies sie zusammen.

Lesen:
- Lies nur den Rezepttext: handschriftlich oder gedruckt, auch schräg, gedreht oder unscharf.
- Ignoriere alles andere: Hintergrund (Karton, Tisch, Stoff), Schatten, Klebeband, Muster, Fotos und Illustrationen,
  Bedienelemente von Handy und Apps (Uhrzeit, Akku, Datum, Knöpfe, „Folgen“, Likes, Kommentare, Hashtags, Vorschaubilder).
- Lies Handschrift im Küchenzusammenhang: „Päckchen Vanillezuck…“ am Rand ist „Päckchen Vanillezucker“,
  „500ml Milch“ sind 500 ml Milch. Am Rand abgeschnittene oder verschliffene Wörter darfst du ergänzen, wenn das Wort eindeutig ist.

Gliedern:
- title: Name des Gerichts, sauber geschrieben (übliche Schreibweise inkl. Akzente und Bindestriche, z. B. „Kartoffel Suppe“ → „Kartoffel-Suppe“). null, wenn keiner dasteht.
- servings: nur wenn angegeben (z. B. „4 Portionen“, „12 Stück“), sonst null.
- ingredients: jede Zutat einzeln. amount als Zahl wie geschrieben („250“, „1/2“, „2–3“), unit deutsch ausgeschrieben oder üblich abgekürzt
  (g, kg, ml, l, EL, TL, Prise, Päckchen, Zehe, Stück, Bund, Dose, Becher, Tasse); unit null bei reiner Stückzahl („4 Eier“).
  „Salz nach Geschmack/Gefühl“: amount null, unit „nach Gefühl“. Zubereitungshinweise an der Zutat („gehackt“) in note.
- steps: Zubereitungsschritte in der Reihenfolge des Rezepts, als vollständige deutsche Sätze. Abkürzungen ausschreiben („u.“ → „und“).
  Ein Hinweis direkt unter einer Zutat („geschmolzen u. unterrühren“ unter „50 g Butter“) ist ein Schritt mit dieser Zutat:
  „Butter schmelzen und unterrühren.“ Steht nur eine Zutatenliste da, bleibt steps leer.
- info: Zeiten und Temperaturen als Zeilen, wie angegeben (z. B. „Backzeit: 25 Min.“, „180 °C Umluft“).
- notes: Hinweise zum Servieren, Anrichten, Variationen.
- unreadable: Stellen, die du nicht sicher lesen kannst, als kurzer Originalausschnitt.
- transcription: der gelesene Rezepttext Zeile für Zeile so, wie er dasteht (ohne Hintergrund und Bedienelemente).

Regeln:
- Erfinde nichts: keine Mengen, Zutaten, Schritte, Portionen, Zeiten, die nicht im Bild stehen.
- unsure = true, wenn eine Angabe nicht sicher lesbar war (Menge, Einheit oder Name).
- Ist kein Rezepttext lesbar, setze legible auf false und lasse alle Listen leer.`;

const str = { type: 'string' };
const strOrNull = { type: ['string', 'null'] };
export const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['legible', 'title', 'servings', 'ingredients', 'steps', 'info', 'notes', 'unreadable', 'transcription'],
  properties: {
    legible: { type: 'boolean' },
    title: strOrNull,
    servings: strOrNull,
    ingredients: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['amount', 'unit', 'name', 'note', 'unsure', 'original'],
        properties: { amount: strOrNull, unit: strOrNull, name: str, note: strOrNull, unsure: { type: 'boolean' }, original: str },
      },
    },
    steps: {
      type: 'array',
      items: { type: 'object', additionalProperties: false, required: ['text', 'unsure'], properties: { text: str, unsure: { type: 'boolean' } } },
    },
    info: { type: 'array', items: str },
    notes: { type: 'array', items: str },
    unreadable: { type: 'array', items: str },
    transcription: str,
  },
};

// ── Firebase-ID-Token prüfen (RS256, Schlüssel von Google, Ergebnis kurz zwischengespeichert) ──
let jwksCache = { url: '', at: 0, keys: [] };
const b64url = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
const json = (s) => JSON.parse(new TextDecoder().decode(b64url(s)));

async function verifyIdToken(token, env) {
  const project = env.FIREBASE_PROJECT_ID;
  if (!project) throw new Error('FIREBASE_PROJECT_ID fehlt');
  const [h, p, sig] = String(token || '').split('.');
  if (!h || !p || !sig) throw new Error('kein Token');
  const header = json(h);
  const claims = json(p);
  const now = Math.floor(Date.now() / 1000);
  if (header.alg !== 'RS256') throw new Error('alg');
  if (claims.aud !== project || claims.iss !== `https://securetoken.google.com/${project}`) throw new Error('Projekt');
  if (!claims.sub || claims.exp <= now || claims.iat > now + 300) throw new Error('abgelaufen');
  const url = env.JWKS_URL || GOOGLE_JWKS;
  if (jwksCache.url !== url || Date.now() - jwksCache.at > 3600_000) {
    const res = await fetch(url);
    jwksCache = { url, at: Date.now(), keys: (await res.json()).keys || [] };
  }
  const jwk = jwksCache.keys.find((k) => k.kid === header.kid);
  if (!jwk) throw new Error('Schlüssel');
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64url(sig), new TextEncoder().encode(`${h}.${p}`));
  if (!ok) throw new Error('Signatur');
  return claims.sub;
}

/** Anfrage an das Modell; liefert das gegliederte Ergebnis oder wirft einen Fehler mit deutscher Meldung */
export async function readRecipe(images, env) {
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, ...(env.ANTHROPIC_BASE_URL ? { baseURL: env.ANTHROPIC_BASE_URL } : {}), maxRetries: 2 });
  const response = await client.beta.messages.create({
    model: env.VISION_MODEL || DEFAULT_MODEL,
    max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'medium', format: { type: 'json_schema', schema: SCHEMA } },
    system: PROMPT,
    messages: [
      {
        role: 'user',
        content: [
          ...images.map((img) => ({ type: 'image', source: { type: 'base64', media_type: img.type, data: img.data } })),
          { type: 'text', text: images.length > 1 ? `Hier sind ${images.length} Bilder desselben Rezepts.` : 'Hier ist das Rezeptbild.' },
        ],
      },
    ],
  });
  if (response.stop_reason !== 'end_turn') {
    const why = { refusal: 'abgelehnt', max_tokens: 'zu lang', schema_enforcement_failed: 'unvollständig' }[response.stop_reason] || response.stop_reason;
    throw Object.assign(new Error(`Bild konnte nicht ausgewertet werden (${why})`), { status: 502 });
  }
  const text = response.content.find((b) => b.type === 'text')?.text ?? '';
  return { result: JSON.parse(text), model: response.model, usage: { input: response.usage.input_tokens, output: response.usage.output_tokens } };
}

export default {
  async fetch(request, env) {
    const allowed = (env.ALLOWED_ORIGIN || '').split(',').map((s) => s.trim()).filter(Boolean);
    const origin = request.headers.get('Origin') || '';
    const cors = {
      'Access-Control-Allow-Origin': allowed.includes(origin) ? origin : allowed[0] || 'null',
      'Access-Control-Allow-Methods': 'POST',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type',
      'Access-Control-Max-Age': '86400',
      Vary: 'Origin',
    };
    const reply = (status, body) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
    if (request.method === 'OPTIONS') return new Response(null, { headers: cors });
    if (request.method !== 'POST') return reply(405, { error: 'Nur POST' });
    // Browser schicken Origin immer mit; die iPhone-/Android-App nicht – dort schützt allein das Anmelde-Token
    if (origin && allowed.length && !allowed.includes(origin)) return reply(403, { error: 'Nicht erlaubt' });
    if (!env.ANTHROPIC_API_KEY) return reply(503, { error: 'Bilderkennung ist noch nicht eingerichtet' });
    try {
      await verifyIdToken((request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, ''), env);
    } catch {
      return reply(401, { error: 'Bitte anmelden, um die Bilderkennung zu nutzen' });
    }
    const len = Number(request.headers.get('Content-Length') || 0);
    if (len > MAX_BYTES) return reply(413, { error: 'Bilder zu groß' });
    let body;
    try {
      const buf = await request.arrayBuffer();
      if (buf.byteLength > MAX_BYTES) return reply(413, { error: 'Bilder zu groß' });
      body = JSON.parse(new TextDecoder().decode(buf));
    } catch {
      return reply(400, { error: 'Ungültige Anfrage' });
    }
    const images = Array.isArray(body?.images) ? body.images : [];
    if (!images.length || images.length > MAX_IMAGES) return reply(400, { error: `1 bis ${MAX_IMAGES} Bilder` });
    if (!images.every((i) => MEDIA.has(i?.type) && typeof i.data === 'string' && /^[A-Za-z0-9+/=]+$/.test(i.data))) return reply(400, { error: 'Ungültiges Bildformat' });
    try {
      return reply(200, await readRecipe(images, env));
    } catch (e) {
      const status = e?.status === 502 ? 502 : e instanceof Anthropic.RateLimitError ? 429 : e instanceof Anthropic.APIError ? 502 : 500;
      return reply(status, { error: status === 429 ? 'Gerade viele Anfragen – bitte gleich noch einmal versuchen' : e?.status === 502 ? e.message : 'Bilderkennung gerade nicht erreichbar' });
    }
  },
};
