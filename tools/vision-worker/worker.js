/**
 * Prepmeup – Rezept-Bilderkennung und Textanalyse (Cloudflare Worker).
 *
 * Zusätzlich gliedert er eingefügte Rezepttexte ({ text }) inhaltlich (Gruppen, Zeiten, Temperaturen, Nährwerte);
 * die App prüft das Ergebnis mit derselben Analyse wie jeden anderen Text.
 *
 * Mahlzeitenfotos ({ mode: 'meal', images, note? }): erkennt die einzelnen Bestandteile eines Tellers mit geschätzten
 * Mengen, Zubereitung und Sichtbarkeit. Die Nährwerte berechnet die App aus ihrer Lebensmitteltabelle – das Modell
 * liefert nur für unbekannte Lebensmittel grobe Richtwerte je 100 g, die die App als Schätzung kennzeichnet.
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
const MAX_TEXT = 30000;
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

/** Mahlzeitenfoto: Bestandteile, Mengen, Zubereitung – keine Nährwerttabelle, keine erfundenen Zutaten */
export const MEAL_PROMPT = `Du analysierst Fotos von Mahlzeiten für das Ernährungstagebuch der App „Prepmeup“.
Alle Bilder zeigen DIESELBE Mahlzeit (z. B. von oben und von der Seite). Ziel ist eine realistische Schätzung, keine Bewertung.

Erkennen:
- items: jeden erkennbaren Bestandteil einzeln, nicht nur den Namen des Gerichts. „Lachs mit Kartoffeln und Brokkoli“ sind drei items.
  Zusammengesetzte Speisen (Lasagne, Curry, Eintopf, Bowl) in ihre sichtbaren Hauptbestandteile zerlegen, wenn sie erkennbar sind;
  sonst als ein item mit dem Gerichtnamen.
- name: übliche deutsche Bezeichnung des Lebensmittels, ohne Zubereitung („Lachsfilet“, „Kartoffeln“, „Brokkoli“, „Kräuterquark“).
- grams: geschätzte essbare Menge in Gramm, so wie sie auf dem Teller liegt (gegart, ohne Knochen und Schale).
  grams_min/grams_max: realistische Spanne. Orientiere dich an Tellergröße (ca. 26–28 cm), Besteck und typischen Portionen.
- preparation: sichtbare Zubereitung („gebraten“, „gekocht“, „gedünstet“, „gebacken“, „gegrillt“, „roh“, „frittiert“) oder null, wenn nicht erkennbar.
- cooked: true, wenn das Lebensmittel gegart ist.
- role: „hauptbestandteil“, „beilage“, „gemuese“, „obst“, „sauce“ (auch Dip, Dressing), „fett“ (Öl, Butter), „getraenk“, „sonstiges“.
- visible: true nur, wenn der Bestandteil im Bild zu sehen ist.
- confidence: „hoch“, „mittel“ oder „niedrig“.
- per100: grobe Richtwerte je 100 g (kcal, protein, carbs, fat, fiber) in der gezeigten Zubereitung – nur als Rückfallwert.

Unsichtbares:
- Bratöl, Butter, Zucker, Sahne in Saucen und ähnliche nicht sichtbare Zutaten NIE als items mit visible true angeben.
  Ist ihre Verwendung wahrscheinlich (z. B. gebratener Fisch mit glänzender Oberfläche), nimm sie als item mit visible false,
  confidence „niedrig“ und einer vorsichtigen Menge auf und stelle in questions eine kurze Rückfrage („Wurde der Lachs mit Öl gebraten?“).
- questions: höchstens drei kurze Rückfragen zu relevanten Unsicherheiten (Fett, Sauce, Portion). Keine Fragen zu Offensichtlichem.

Weiteres:
- dish: kurzer Name der Mahlzeit („Lachs mit Kartoffeln und Brokkoli“).
- note: Hinweise der Person (falls angegeben) haben Vorrang vor deiner Schätzung, z. B. „mit einem Esslöffel Olivenöl gebraten“ ⇒ Olivenöl 10 g, visible false, confidence „hoch“.
- Ist keine Mahlzeit oder kein Lebensmittel erkennbar (Person, Landschaft, Dokument, zu dunkel, zu unscharf), setze recognized auf false,
  reason mit einer kurzen deutschen Begründung und items leer.
- Bewerte das Essen nicht und gib keine Diät- oder Gesundheitsratschläge.`;

const numNull = { type: ['number', 'null'] };
export const MEAL_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['recognized', 'reason', 'dish', 'items', 'questions'],
  properties: {
    recognized: { type: 'boolean' },
    reason: strOrNull,
    dish: strOrNull,
    items: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['name', 'grams', 'grams_min', 'grams_max', 'preparation', 'cooked', 'role', 'visible', 'confidence', 'per100'],
        properties: {
          name: str,
          grams: { type: 'number' },
          grams_min: numNull,
          grams_max: numNull,
          preparation: strOrNull,
          cooked: { type: 'boolean' },
          role: { type: 'string', enum: ['hauptbestandteil', 'beilage', 'gemuese', 'obst', 'sauce', 'fett', 'getraenk', 'sonstiges'] },
          visible: { type: 'boolean' },
          confidence: { type: 'string', enum: ['hoch', 'mittel', 'niedrig'] },
          per100: {
            type: 'object',
            additionalProperties: false,
            required: ['kcal', 'protein', 'carbs', 'fat', 'fiber'],
            properties: { kcal: numNull, protein: numNull, carbs: numNull, fat: numNull, fiber: numNull },
          },
        },
      },
    },
    questions: { type: 'array', items: str },
  },
};
const MAX_MEAL_IMAGES = 4;
const MAX_NOTE = 600;

/** Textanalyse: eingefügter Rezepttext (ChatGPT, Notizen, Webseiten) – gegliedert, wortgetreu, ohne Ergänzungen */
export const TEXT_PROMPT = `Du gliederst eingefügte Rezepttexte für die Rezept-App „Prepmeup“. Der Text kann aus ChatGPT, einer Notiz,
einer Webseite oder einer Nachricht stammen: mit Markdown, Emojis, Tabellen, beliebigen Überschriften oder als Fließtext.
Verstehe den Inhalt, nicht nur die Überschriften.

Gliedern:
- title: Name des Gerichts ohne Emojis und Einleitungssätze.
- categories: genannte Rezeptkategorien wörtlich (z. B. „Kuchen“, „Dessert“, „Frühstück“) – nur wenn sie im Text stehen.
- yield: Mengenangabe wie im Text („1 Springform (26 cm), 12 Stücke“, „4 Portionen“), sonst null.
- times: Zeitangaben je Zeile mit Bezeichnung, wie im Text („Zubereitung: ca. 50 Minuten“, „Backzeit: ca. 60 Minuten plus 10 Minuten für das Baiser“,
  „Anschließend vollständig auskühlen lassen“). Nichts addieren oder schätzen.
- temperatures: Backtemperaturen mit Heizart wie im Text („180 °C Ober-/Unterhitze“, „160 °C Heißluft“).
- groups: Zutatengruppen in Textreihenfolge. name wie im Text („Für den Knetteig“), null bei nur einer Liste ohne Namen.
  Jede Zutat: amount wie geschrieben („1“, „2–3“, „½“) oder null, unit („g“, „ml“, „EL“, „TL“, „Päckchen“, „Dose“, „Prise“ …) oder null bei Stückzahl,
  name ohne Zusätze, note mit Zusätzen („gestrichen“, „Größe M“, „285 g Abtropfgewicht“) oder null.
  „Salz nach Gefühl/Geschmack“: amount null, unit „nach Gefühl“.
- steps: Zubereitungsschritte vollständig und in Reihenfolge; ein nummerierter Schritt bleibt ein Schritt.
- nutrition: jeder Nährwertblock einzeln mit scope „gesamt“, „pro Portion“ oder „pro Stück“ und den Werten wie im Text.
- description, storage: kurze Beschreibung bzw. Aufbewahrung, wenn vorhanden.
- notes: Tipps, Alternativen, Serviervorschläge, Meal-Prep-Hinweise.

Regeln:
- Erfinde nichts: keine Zutaten, Mengen, Zeiten, Portionen, Temperaturen oder Nährwerte, die nicht im Text stehen.
- Übernimm Zahlen exakt wie im Text. Überschriften, Zeiten, Nährwerte und Sätze sind keine Zutaten.
- Ist kein Rezept erkennbar, setze recipe auf false und lasse alle Listen leer.`;

const strArr = { type: 'array', items: str };
export const TEXT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['recipe', 'title', 'categories', 'yield', 'times', 'temperatures', 'groups', 'steps', 'nutrition', 'description', 'storage', 'notes'],
  properties: {
    recipe: { type: 'boolean' },
    title: strOrNull,
    categories: strArr,
    yield: strOrNull,
    times: strArr,
    temperatures: strArr,
    groups: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['name', 'ingredients'],
        properties: {
          name: strOrNull,
          ingredients: {
            type: 'array',
            items: { type: 'object', additionalProperties: false, required: ['amount', 'unit', 'name', 'note'], properties: { amount: strOrNull, unit: strOrNull, name: str, note: strOrNull } },
          },
        },
      },
    },
    steps: strArr,
    nutrition: {
      type: 'array',
      items: { type: 'object', additionalProperties: false, required: ['scope', 'text'], properties: { scope: { type: 'string', enum: ['gesamt', 'pro Portion', 'pro Stück'] }, text: str } },
    },
    description: strOrNull,
    storage: strOrNull,
    notes: strArr,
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

async function ask(env, { system, schema, content, what }) {
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, ...(env.ANTHROPIC_BASE_URL ? { baseURL: env.ANTHROPIC_BASE_URL } : {}), maxRetries: 2 });
  const response = await client.beta.messages.create({
    model: env.VISION_MODEL || DEFAULT_MODEL,
    max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'medium', format: { type: 'json_schema', schema } },
    system,
    messages: [{ role: 'user', content }],
  });
  if (response.stop_reason !== 'end_turn') {
    const why = { refusal: 'abgelehnt', max_tokens: 'zu lang', schema_enforcement_failed: 'unvollständig' }[response.stop_reason] || response.stop_reason;
    throw Object.assign(new Error(`${what} konnte nicht ausgewertet werden (${why})`), { status: 502 });
  }
  return response;
}

/** Text gliedern; liefert das gegliederte Ergebnis oder wirft einen Fehler mit deutscher Meldung */
export async function readRecipeText(text, env) {
  const response = await ask(env, { system: TEXT_PROMPT, schema: TEXT_SCHEMA, what: 'Text', content: [{ type: 'text', text: `<rezepttext>\n${text}\n</rezepttext>` }] });
  const out = response.content.find((b) => b.type === 'text')?.text ?? '';
  return { result: JSON.parse(out), model: response.model, usage: { input: response.usage.input_tokens, output: response.usage.output_tokens } };
}

/** Anfrage an das Modell; liefert das gegliederte Ergebnis oder wirft einen Fehler mit deutscher Meldung */
export async function readRecipe(images, env) {
  const response = await ask(env, {
    system: PROMPT,
    schema: SCHEMA,
    what: 'Bild',
    content: [
      ...images.map((img) => ({ type: 'image', source: { type: 'base64', media_type: img.type, data: img.data } })),
      { type: 'text', text: images.length > 1 ? `Hier sind ${images.length} Bilder desselben Rezepts.` : 'Hier ist das Rezeptbild.' },
    ],
  });
  const text = response.content.find((b) => b.type === 'text')?.text ?? '';
  return { result: JSON.parse(text), model: response.model, usage: { input: response.usage.input_tokens, output: response.usage.output_tokens } };
}

/** Mahlzeitenfoto auswerten; liefert die erkannten Bestandteile oder wirft einen Fehler mit deutscher Meldung */
export async function readMeal(images, note, env) {
  const response = await ask(env, {
    system: MEAL_PROMPT,
    schema: MEAL_SCHEMA,
    what: 'Foto',
    content: [
      ...images.map((img) => ({ type: 'image', source: { type: 'base64', media_type: img.type, data: img.data } })),
      { type: 'text', text: `${images.length > 1 ? `Hier sind ${images.length} Fotos derselben Mahlzeit.` : 'Hier ist das Foto der Mahlzeit.'}${note ? `\n<hinweis_der_person>\n${note}\n</hinweis_der_person>` : ''}` },
    ],
  });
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
    // Textanalyse: eingefügter Rezepttext statt Bilder
    if (typeof body?.text === 'string') {
      const text = body.text.trim();
      if (!text || text.length > MAX_TEXT) return reply(400, { error: `Text leer oder länger als ${MAX_TEXT} Zeichen` });
      try {
        return reply(200, await readRecipeText(text, env));
      } catch (e) {
        const status = e?.status === 502 ? 502 : e instanceof Anthropic.RateLimitError ? 429 : e instanceof Anthropic.APIError ? 502 : 500;
        return reply(status, { error: status === 429 ? 'Gerade viele Anfragen – bitte gleich noch einmal versuchen' : e?.status === 502 ? e.message : 'Rezeptanalyse gerade nicht erreichbar' });
      }
    }
    const images = Array.isArray(body?.images) ? body.images : [];
    const meal = body?.mode === 'meal';
    const max = meal ? MAX_MEAL_IMAGES : MAX_IMAGES;
    if (!images.length || images.length > max) return reply(400, { error: `1 bis ${max} Bilder` });
    if (!images.every((i) => MEDIA.has(i?.type) && typeof i.data === 'string' && /^[A-Za-z0-9+/=]+$/.test(i.data))) return reply(400, { error: 'Ungültiges Bildformat' });
    // Mahlzeitenfoto: Bestandteile und Mengen (Nährwerte rechnet die App)
    if (meal) {
      const note = typeof body.note === 'string' ? body.note.trim().slice(0, MAX_NOTE) : '';
      try {
        return reply(200, await readMeal(images, note, env));
      } catch (e) {
        const status = e?.status === 502 ? 502 : e instanceof Anthropic.RateLimitError ? 429 : e instanceof Anthropic.APIError ? 502 : 500;
        return reply(status, { error: status === 429 ? 'Gerade viele Anfragen – bitte gleich noch einmal versuchen' : e?.status === 502 ? e.message : 'Fotoanalyse gerade nicht erreichbar' });
      }
    }
    try {
      return reply(200, await readRecipe(images, env));
    } catch (e) {
      const status = e?.status === 502 ? 502 : e instanceof Anthropic.RateLimitError ? 429 : e instanceof Anthropic.APIError ? 502 : 500;
      return reply(status, { error: status === 429 ? 'Gerade viele Anfragen – bitte gleich noch einmal versuchen' : e?.status === 502 ? e.message : 'Bilderkennung gerade nicht erreichbar' });
    }
  },
};
