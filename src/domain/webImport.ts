/**
 * Automatischer Rezeptimport über Links (Rezeptwebsites, Pinterest, Instagram) und Text.
 *
 * Reihenfolge der Quellen auf einer Seite:
 *  1. strukturierte Rezeptdaten (schema.org/Recipe als JSON-LD – nutzen die meisten Rezeptseiten)
 *  2. Microdata (itemprop="recipeIngredient" …)
 *  3. Open-Graph-Angaben (Titel, Bild, Beschreibung) + Rezepttext in der Beschreibung (Instagram)
 *
 * Es wird nichts erfunden: Fehlende Zutaten, Mengen oder Schritte bleiben leer und werden markiert.
 * Social-Media-Texte werden von Hashtags, Emojis, Werbung, Aufrufen und persönlichen Einleitungen bereinigt.
 */
import { DraftIngredient, RecipeDraft, extractInstagramUrl, parseCaption, parseIngredientLine } from './instagram';
import { amountMissing } from './units';
import { guessLine } from './lineKind';

/** Zutatenliste einer Website: eindeutige Handlungssätze gehören zur Zubereitung (nichts geht verloren) */
function splitIngLines(lines: string[]): { ingredients: DraftIngredient[]; steps: string[] } {
  const steps: string[] = [];
  const ingredients: DraftIngredient[] = [];
  for (const l of lines) {
    const g = guessLine(l, { section: 'ing' });
    if (g.kind === 'step' && !g.unsure) steps.push(l.trim());
    else ingredients.push(parseIngredientLine(l));
  }
  return { ingredients, steps };
}

export type SourceKind = 'instagram' | 'pinterest' | 'web';

export function detectSource(url: string): SourceKind {
  if (extractInstagramUrl(url)) return 'instagram';
  if (/https?:\/\/([a-z]+\.)?(pinterest\.[a-z.]+|pin\.it)\//i.test(url)) return 'pinterest';
  return 'web';
}

/** Ersten Link im Text finden (geteilter Text enthält oft zusätzlich Beschreibung). */
export function extractUrl(text: string): string | undefined {
  const ig = extractInstagramUrl(text);
  if (ig) return ig;
  const m = text.match(/https?:\/\/[^\s<>"']+/i);
  return m ? m[0].replace(/[),.;!?]+$/, '') : undefined;
}

export const siteName = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return undefined;
  }
};

// ---------- Text bereinigen ----------

const EMOJI = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}\u{200D}\u{1F1E6}-\u{1F1FF}]/gu;
const CTA =
  /(link in (der )?bio|folg(e|t) (mir|uns)|follow|speicher(e|t)? (dir|euch)|save (this|for later)|teil(e|t) (das|dieses|mit)|tag (a|deine?n?)|markier(e|t)|kommentier|comment|like (this|für)|werbung|anzeige|\bad\b|sponsored|in kooperation|rabatt(code)?|code\s+[A-Z0-9]{3,}|gutschein|shop now|jetzt (kaufen|bestellen)|newsletter|abonnier|subscribe|mehr rezepte|more recipes|verlinkt|affiliate|\*werbung)/i;
/** Bedienelemente aus App-Screenshots (z. B. Bring!, Rezept-Apps) – keine Rezeptinhalte */
const APP_UI =
  /^(alle )?(\d+ )?(zutaten |artikel )?(zur|auf die) (einkaufs)?liste( hinzufügen| setzen)?$|^(alle )?\d+ artikel hinzufügen$|^ausgewählte liste\b|^öffne (die )?website$|^website öffnen$|^(alle )?(zutaten |artikel )?hinzufügen$|^(teilen|bearbeiten|speichern|fertig|zurück|abbrechen|mehr|vorlage|rezept|rezepte|inspirationen?|listen?|profil|suche|einstellungen|portionen?)$|^[<>‹›+\-−×✕]+$/i;
const UNIT_WORDS = 'g|gr|kg|mg|ml|l|cl|dl|el|tl|msp|stück|stk|st|prise|prisen|bund|dose|dosen|packung|packungen|päckchen|pck|pkg|becher|zehe|zehen|scheibe|scheiben|handvoll|tasse|tassen|glas|gläser|würfel|blatt|blätter|zweig|zweige|stange|stangen|knolle|kopf|köpfe|beutel|flasche|esslöffel|teelöffel';
/** nur eine Menge (ggf. mit Einheit und kurzem Zusatz) – in App-Screenshots oft unter dem Zutatennamen */
const AMOUNT_ONLY = new RegExp(`^((?:ca\\.?\\s*)?(?:\\d+(?:[.,]\\d+)?(?:\\s*[½¼¾⅓⅔])?|[½¼¾⅓⅔])(?:\\s*[-–]\\s*\\d+(?:[.,]\\d+)?)?\\s*(?:${UNIT_WORDS})?\\.?)(?:\\s*,\\s*(.{1,30})|\\s*(\\(.{1,30}\\)))?$`, 'i');
/** Mengen in Worten (Bring!: „Gute Prise“, „Ein Schuss“) */
const WORD_AMOUNT: [RegExp, string][] = [
  [/^(?:eine?|1|gute|große|kleine)?\s*prise$/i, '1 Prise'],
  [/^(?:ein|1|kleiner|guter)?\s*schuss$/i, '1 Schuss'],
  [/^(?:ein|1)?\s*spritzer$/i, '1 Schuss'],
  [/^(?:eine?|1)?\s*(?:messerspitze|msp\.?)$/i, '1 Messerspitze'],
  [/^(?:eine?|1)?\s*handvoll$/i, '1 Handvoll'],
  [/^(?:etwas|nach geschmack|nach belieben|n\. ?b\.)$/i, ''],
];
const HAS_AMOUNT = new RegExp(`(^|\\s)(\\d+(?:[.,]\\d+)?|[½¼¾⅓⅔])\\s*(${UNIT_WORDS})?(\\s|$)`, 'i');
const SERVINGS_LINE = /^[-−–]?\s*(?:zutaten\s+)?(?:für\s+)?(\d+)\s*(portionen|portion|personen|person|servings)\s*[+]?$/i;

/**
 * Screenshot-Text: Name in einer Zeile, Menge darunter („Brokkoli“ / „250 g“) → „250 g Brokkoli“;
 * Bedienelemente entfernen; „4 Portionen“ als Portionsangabe stehen lassen (nicht als Zutat).
 */
export function joinSplitIngredients(lines: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (APP_UI.test(l) || APP_UI.test(l.replace(/^[^\p{L}\d½¼¾]+/u, '').trim())) continue;
    const next = lines[i + 1];
    const m = next?.match(AMOUNT_ONLY);
    const wa = next ? WORD_AMOUNT.find(([re]) => re.test(next.trim())) : undefined;
    const nameLike = l.length <= 40 && /\p{L}{2,}/u.test(l) && !HAS_AMOUNT.test(l) && !/[:.]$/.test(l) && !ING_HEAD.test(l) && !/^(zubereitung|anleitung|schritte|steps)/i.test(l) && !SERVINGS_LINE.test(l);
    if (m && nameLike) {
      out.push(`${m[1].trim()} ${l}${m[2] ? `, ${m[2].trim()}` : m[3] ? ` ${m[3].trim()}` : ''}`);
      i++;
      continue;
    }
    if (wa && nameLike) {
      out.push(wa[1] ? `${wa[1]} ${l}` : `${l} (${next.trim()})`);
      i++;
      continue;
    }
    out.push(l);
  }
  return out;
}

const INTRO = /\b(ich|mein|meine|meinen|wir|unser|heute|endlich|ihr habt|habt ihr|leute|hey|hallo|hi\b|omg|i\b|my\b|we\b|today)\b/i;
const ING_HEAD = /^(zutaten|zutate\w*|ingredients|du brauchst|ihr braucht|für den teig|für das topping|für die sauce|einkaufsliste)\b/i;

/**
 * Entfernt Hashtags, @-Erwähnungen, Emojis, Links, Werbung und Social-Media-Aufrufe sowie
 * persönliche Einleitungen vor der Zutatenliste. Rezeptinhalt bleibt unverändert.
 */
export function cleanRecipeText(text: string): string {
  const lines = text
    .replace(/\r/g, '')
    .replace(/\\n/g, '\n')
    .split('\n')
    .map((l) =>
      l
        .replace(EMOJI, ' ')
        .replace(/https?:\/\/\S+/g, ' ')
        .replace(/(^|\s)#[\p{L}\p{N}_]+/gu, ' ')
        .replace(/(^|\s)@[\w.]+/g, ' ')
        .replace(/\s{2,}/g, ' ')
        .trim(),
    );
  const firstIng = lines.findIndex((l) => ING_HEAD.test(l) || /^\d+([.,]\d+)?\s*(g|kg|ml|l|el|tl|stück)\b/i.test(l));
  // nach „Zubereitung:“ ist alles Rezepttext – auch Sätze mit „wir“/„ich“
  const fs = lines.findIndex((l) => /\b(zubereitung|anleitung)\s*:/i.test(l));
  const firstStep = fs < 0 ? Infinity : fs;
  const out: string[] = [];
  lines.forEach((l, i) => {
    if (!l || /^[\s\-–•*·.]+$/.test(l)) return;
    if (CTA.test(l)) return;
    // persönliche Einleitung vor den Zutaten (lang, Ich-Form) weglassen – kurzer Titel bleibt
    if (firstIng > 0 && i < firstIng && i < firstStep && l.length > 40 && INTRO.test(l)) return;
    out.push(l);
  });
  return joinSplitIngredients(out).join('\n');
}

// ---------- HTML ----------

const ENT: Record<string, string> = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ', frac12: '½', frac14: '¼', frac34: '¾', deg: '°', auml: 'ä', ouml: 'ö', uuml: 'ü', Auml: 'Ä', Ouml: 'Ö', Uuml: 'Ü', szlig: 'ß', eacute: 'é', ndash: '–', mdash: '—', hellip: '…', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“' };
export const decode = (s: string) =>
  s
    .replace(/&#x([0-9a-f]+);/gi, (_m, h: string) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_m, d: string) => String.fromCodePoint(Number(d)))
    .replace(/&([a-z]+\d*);/gi, (m, n: string) => ENT[n] ?? m);
const stripTags = (s: string) => decode(s.replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|li|div|h\d)>/gi, '\n').replace(/<[^>]+>/g, ' ')).replace(/[ \t]{2,}/g, ' ').trim();

function metaAll(html: string, prop: string): string[] {
  const out: string[] = [];
  const re = /<meta\s+[^>]*>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    const tag = m[0];
    const key = tag.match(/(?:property|name|itemprop)\s*=\s*["']([^"']+)["']/i)?.[1];
    if (key?.toLowerCase() !== prop.toLowerCase()) continue;
    const content = tag.match(/content\s*=\s*"([^"]*)"/i)?.[1] ?? tag.match(/content\s*=\s*'([^']*)'/i)?.[1];
    if (content) out.push(decode(content));
  }
  return out;
}
const meta = (html: string, prop: string) => metaAll(html, prop)[0];

type Json = string | number | boolean | null | Json[] | { [k: string]: Json };

function findRecipe(node: Json): Record<string, Json> | undefined {
  if (!node || typeof node !== 'object') return undefined;
  if (Array.isArray(node)) {
    for (const n of node) {
      const r = findRecipe(n);
      if (r) return r;
    }
    return undefined;
  }
  const t = node['@type'];
  if (t === 'Recipe' || (Array.isArray(t) && t.includes('Recipe'))) return node;
  for (const k of ['@graph', 'mainEntity', 'itemListElement']) {
    const r = node[k] ? findRecipe(node[k]) : undefined;
    if (r) return r;
  }
  return undefined;
}

const str = (v: Json | undefined): string | undefined => (typeof v === 'string' ? stripTags(v) : typeof v === 'number' ? String(v) : undefined);

function images(v: Json | undefined): string[] {
  if (!v) return [];
  if (typeof v === 'string') return [v];
  if (Array.isArray(v)) return v.flatMap(images);
  if (typeof v === 'object') return images((v as Record<string, Json>).url ?? (v as Record<string, Json>).contentUrl);
  return [];
}

function instructions(v: Json | undefined): string[] {
  if (!v) return [];
  if (typeof v === 'string') {
    const t = stripTags(v);
    const parts = t.split(/\n+/).flatMap((x) => x.split(/\s+(?=\d+[.)]\s)/)).map((x) => x.replace(/^\d+[.)]\s*/, '').trim());
    return parts.filter((x) => x.length > 2);
  }
  if (Array.isArray(v)) return v.flatMap(instructions);
  if (typeof v === 'object') {
    const o = v as Record<string, Json>;
    if (o.itemListElement) return instructions(o.itemListElement);
    return instructions(o.text ?? o.name);
  }
  return [];
}

/** ISO-8601-Dauer (PT1H20M) → Minuten */
export function isoMinutes(v?: Json): number | undefined {
  if (typeof v !== 'string') return undefined;
  const m = v.match(/P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?/i);
  if (!m) return undefined;
  const total = Number(m[1] ?? 0) * 1440 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0);
  return total > 0 ? total : undefined;
}

function servingsOf(v: Json | undefined): number | undefined {
  const s = Array.isArray(v) ? v.map((x) => str(x) ?? '').join(' ') : str(v);
  const m = s?.match(/(\d+)/);
  const n = m ? Number(m[1]) : undefined;
  return n && n > 0 && n < 100 ? n : undefined;
}

export interface WebDraft extends RecipeDraft {
  photoCandidates: string[];
  from: SourceKind | 'text';
  site?: string;
  /** Text der Seite, falls kein strukturiertes Rezept gefunden wurde */
  description?: string;
  /** Für Pinterest: Link zum Originalrezept */
  followUrl?: string;
}

const absUrl = (u: string, base: string) => {
  try {
    return new URL(u, base).toString();
  } catch {
    return u;
  }
};

function finish(d: Omit<WebDraft, 'taken' | 'missing' | 'titleFromSource' | 'mealTypes' | 'tags'>): WebDraft {
  const taken: string[] = [];
  const missing: string[] = [];
  (d.title ? taken : missing).push('Titel');
  (d.photoCandidates.length ? taken : missing).push('Foto');
  if (d.ingredients.length) taken.push(`${d.ingredients.length} Zutaten`);
  else missing.push('Zutaten');
  const noAmount = d.ingredients.filter(amountMissing).length;
  if (noAmount) missing.push(`Mengen bei ${noAmount} Zutat${noAmount > 1 ? 'en' : ''}`);
  (d.steps.length ? taken : missing).push(d.steps.length ? `${d.steps.length} Schritte` : 'Zubereitungsschritte');
  (d.servings ? taken : missing).push('Portionen');
  if (d.minutes) taken.push('Zeit');
  if (d.sourceUrl) taken.push('Quelle');
  return { ...d, taken, missing, titleFromSource: !!d.title, mealTypes: [], tags: [] };
}

/** Rezeptdaten aus einer HTML-Seite lesen. */
export function parseRecipeHtml(html: string, url: string): WebDraft {
  const from = detectSource(url);
  const site = siteName(url);
  const ogImages = [...metaAll(html, 'og:image'), ...metaAll(html, 'og:image:secure_url'), ...metaAll(html, 'twitter:image')];
  // 1) JSON-LD
  const blocks = [...html.matchAll(/<script[^>]+type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
  for (const b of blocks) {
    let j: Json;
    try {
      j = JSON.parse(b.trim().replace(/^<!--|-->$/g, ''));
    } catch {
      continue;
    }
    const r = findRecipe(j);
    if (!r) continue;
    const ingLines = (Array.isArray(r.recipeIngredient) ? r.recipeIngredient : Array.isArray(r.ingredients) ? r.ingredients : []).map((x) => str(x) ?? '').filter(Boolean);
    const { ingredients, steps: extraSteps } = splitIngLines(ingLines);
    const minutes = isoMinutes(r.totalTime) ?? ((isoMinutes(r.prepTime) ?? 0) + (isoMinutes(r.cookTime) ?? 0) || undefined);
    return finish({
      title: (str(r.name) ?? meta(html, 'og:title') ?? '').trim(),
      ingredients,
      steps: [...extraSteps, ...instructions(r.recipeInstructions)],
      servings: servingsOf(r.recipeYield),
      minutes,
      sourceUrl: url,
      photoCandidates: dedupeImgs([...images(r.image), ...ogImages].map((u) => absUrl(u, url))),
      from,
      site,
    });
  }
  // 2) Microdata
  // bis zum schließenden Tag desselben Elements – Zutaten sind oft in mehrere <span> aufgeteilt (Menge, Einheit, Name)
  const micro = [...html.matchAll(/<(li|span|p|div|td)\b[^>]*\bitemprop\s*=\s*["'](?:recipeIngredient|ingredients)["'][^>]*>([\s\S]*?)<\/\1>/gi)]
    .map((m) => stripTags(m[2]).replace(/\s+/g, ' ').replace(/\s+,/g, ',').trim())
    .filter(Boolean);
  const title = (meta(html, 'og:title') ?? stripTags(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? '')).trim();
  if (micro.length >= 2) {
    const steps = [...html.matchAll(/itemprop\s*=\s*["']recipeInstructions["'][^>]*>([\s\S]*?)<\/(li|div|p|ol)>/gi)].flatMap((m) => instructions(m[1]));
    const yieldTxt = html.match(/itemprop\s*=\s*["']recipeYield["'][^>]*?(?:content\s*=\s*["']([^"']+)["'][^>]*)?>([^<]*)/i);
    const servings = servingsOf((yieldTxt?.[1] ?? yieldTxt?.[2] ?? '').trim() || undefined);
    return finish({ title, servings, ingredients: micro.map((l) => parseIngredientLine(l)), steps, sourceUrl: url, photoCandidates: dedupeImgs(ogImages.map((u) => absUrl(u, url))), from, site });
  }
  // 3) Beschreibung (Instagram-Caption steht in og:description: „… on Instagram: "Caption"“)
  let description = meta(html, 'og:description') ?? meta(html, 'description') ?? '';
  const quoted = description.match(/:\s*[“"]([\s\S]+)[”"]\s*$/);
  if (quoted) description = quoted[1];
  const followUrl = from === 'pinterest' ? pinterestTarget(html) : undefined;
  const d = description ? parseCaption(cleanRecipeText(description), url) : undefined;
  return finish({
    title: d?.title || title.replace(/\s*[|·–-]\s*(Instagram|Pinterest).*$/i, '').replace(/^.*? on Instagram:\s*/i, ''),
    ingredients: d?.ingredients ?? [],
    steps: d?.steps ?? [],
    unclear: d?.unclear,
    notes: d?.notes,
    servings: d?.servings,
    minutes: d?.minutes,
    sourceUrl: url,
    photoCandidates: dedupeImgs(ogImages.map((u) => absUrl(u, url))),
    from,
    site,
    description: description || undefined,
    followUrl,
  });
}

function dedupeImgs(xs: string[]): string[] {
  const seen = new Set<string>();
  return xs.filter((u) => /^https?:\/\//.test(u) && !/\.(svg|gif)(\?|$)/i.test(u) && (seen.has(u) ? false : (seen.add(u), true))).slice(0, 8);
}

/** Pinterest-Pins verlinken das Originalrezept – diesem Link wird gefolgt. */
export function pinterestTarget(html: string): string | undefined {
  const cands = [
    meta(html, 'og:see_also'),
    ...[...html.matchAll(/"(?:link|url|sourceUrl|tracked_link)"\s*:\s*"(https?:[^"]+)"/g)].map((m) => m[1].replace(/\\u002F/g, '/').replace(/\\\//g, '/')),
  ].filter((u): u is string => !!u && !/pinterest\.|pinimg\.com|pin\.it/i.test(u));
  return cands[0];
}

/** Rezept aus eingefügtem Text (Caption, Transkript, kopierte Seite). */
export function draftFromText(text: string, sourceUrl?: string, photo?: string): WebDraft {
  const d = parseCaption(cleanRecipeText(text), sourceUrl);
  return finish({ ...d, photoCandidates: photo ? [photo] : [], from: 'text', site: sourceUrl ? siteName(sourceUrl) : undefined });
}

export type ImportError = 'blocked' | 'network' | 'not-found' | 'no-recipe';
export class ImportFailure extends Error {
  constructor(
    public reason: ImportError,
    public partial?: WebDraft,
  ) {
    super(reason);
  }
}

/** HTML laden – direkt (App) oder über einen optionalen eigenen Import-Proxy (Web, wegen CORS). */
export async function fetchHtml(url: string, opts: { proxy?: string; fetchImpl?: typeof fetch; signal?: AbortSignal } = {}): Promise<string> {
  const f = opts.fetchImpl ?? fetch;
  const target = opts.proxy ? `${opts.proxy.replace(/\/$/, '')}/?url=${encodeURIComponent(url)}` : url;
  let res: Response;
  try {
    res = await f(target, { signal: opts.signal, headers: { Accept: 'text/html,application/xhtml+xml' } });
  } catch {
    // Browser: fehlende CORS-Freigabe der Seite äußert sich als Netzwerkfehler
    throw new ImportFailure('blocked');
  }
  if (res.status === 404) throw new ImportFailure('not-found');
  if (!res.ok) throw new ImportFailure(res.status === 401 || res.status === 403 || res.status === 429 ? 'blocked' : 'network');
  return res.text();
}

/**
 * Link vollständig importieren: Seite laden, Rezept erkennen, bei Pinterest dem Originalrezept folgen.
 * Wirft ImportFailure, wenn nichts Verwertbares gefunden wurde – mit Teilergebnis (z. B. Titel/Bild).
 */
export async function importFromUrl(url: string, opts: { proxy?: string; fetchImpl?: typeof fetch; signal?: AbortSignal } = {}): Promise<WebDraft> {
  let d = parseRecipeHtml(await fetchHtml(url, opts), url);
  if (!d.ingredients.length && d.followUrl) {
    try {
      const next = parseRecipeHtml(await fetchHtml(d.followUrl, opts), d.followUrl);
      if (next.ingredients.length) d = { ...next, from: 'pinterest', photoCandidates: dedupeImgs([...next.photoCandidates, ...d.photoCandidates]) };
    } catch {
      /* Teilergebnis vom Pin behalten */
    }
  }
  if (!d.ingredients.length) throw new ImportFailure(d.from === 'instagram' ? 'blocked' : 'no-recipe', d);
  return d;
}
