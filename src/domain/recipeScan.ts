/**
 * Gemeinsame Verarbeitungskette „Bild → Rezept“ für alle Wege, auf denen Rezepttext aus Fotos oder Screenshots
 * kommt: Bring!-Screenshots, Screenshot-Import, „Text aus Foto oder Screenshot auslesen“ beim Anlegen und weitere
 * Bilder zu einem bestehenden Entwurf.
 *
 *   Texterkennung je Bild (ui/ocr) → Bereinigung (ocrText) → Zusammenführen mehrerer Bilder ohne Dubletten
 *   (mergeShots) → Gliederung von Beschreibung und Zutatenübersicht (structureScreenshotText) → Zeiten,
 *   Temperatur und Präsentationshinweise → Rezeptentwurf (parseCaption) → Prüfhinweise.
 *
 * Es wird nichts erfunden: Fehlendes bleibt leer und wird markiert, unsicher Gelesenes wird zur Prüfung markiert.
 */
import { FOOD_BY_ID, matchFood } from './foods';
import { hasActionVerb } from './lineKind';
import { DraftIngredient, parseIngredientLine } from './instagram';
import { PageQuality, mergeShots } from './ocrText';
import { fixUmlauts } from './umlauts';
import { structureScreenshotText } from './recipeText';
import { WebDraft, draftFromText } from './webImport';
import { TextGroup, TextInfo, prepareRecipeText } from './textImport';

/** ein gelesenes Bild */
export interface ScanPage {
  /** bereinigter Text */
  text: string;
  /** Rohtext der Erkennung („Originaltext anzeigen“) */
  raw: string;
  quality?: PageQuality;
  /** unsicher gelesene Wörter, die im bereinigten Text stehen geblieben sind */
  unsure?: string[];
}

export interface ScanExtras {
  /** Arbeits-/Zubereitungszeit in Minuten (nur wenn angegeben) */
  prepMinutes?: number;
  /** Gesamtzeit in Minuten (nur wenn angegeben) */
  totalMinutes?: number;
  /** Backzeit, wie angegeben („25 Min.“, „30–35 Min.“) */
  bakeTime?: string;
  /** Temperatur, wie angegeben („180 °C, Umluft 160 °C“) */
  temperature?: string;
  /** Hinweise zum Anrichten und Präsentieren */
  presentation?: string;
  /** aus dem Text herausgelöste Zusatzinformationen (Beschreibung, Aufbewahrung, Alternativen, Nährwerte …) */
  info?: TextInfo;
}

export type ScanLevel = 'good' | 'weak' | 'unreadable';

export interface ScanResult {
  /** aufbereiteter Rezepttext (Grundlage des Entwurfs) */
  text: string;
  /** Rohtext aller Bilder */
  raw: string;
  draft: WebDraft;
  extras: ScanExtras;
  level: ScanLevel;
  /** kurzer, gezielter Hinweis bei schlechter Lesbarkeit */
  hint?: string;
  /** Titel enthält unsicher gelesene Wörter */
  titleUnsure?: boolean;
}

export const UNSURE_ISSUE = 'Unsicher gelesen – bitte prüfen';
export const FROM_TEXT_ISSUE = 'Aus dem Fließtext übernommen – bitte prüfen';

/** Texte mehrerer Bilder zu einem Rezepttext zusammenführen (Dubletten weg, Beschreibung + Übersicht abgleichen) */
export function scanText(parts: string[]): string {
  return joinWrapped(structureScreenshotText(mergeShots(parts.filter((p) => p.trim()).map(dropPageNumbers))).text);
}

/** Seitenzahl am Anfang oder Ende eines Bildes (Kochbuch, Zeitschrift) – neben langen Zeilen, nicht unter einer Zutatenkachel */
function dropPageNumbers(part: string): string {
  const lines = part.split('\n');
  const isNo = (l?: string) => !!l && /^\s*\d{1,3}\s*$/.test(l);
  const long = (l?: string) => !!l && (l.trim().length > 25 || /[.!?]$/.test(l.trim()));
  if (isNo(lines[lines.length - 1]) && long(lines[lines.length - 2])) lines.pop();
  if (isNo(lines[0]) && lines.length > 1 && !isNo(lines[1])) lines.shift();
  return lines.join('\n');
}

/**
 * Zeilenumbrüche der Vorlage aufheben: eine klein beginnende Zeile setzt den Satz der vorigen Zeile fort
 * („Gemüse“ / „klein schneiden und mit“ / „der Brühe 30 Min kochen.“). Zutatenzeilen mit Menge bleiben eigene Zeilen.
 */
export function joinWrapped(text: string): string {
  const out: string[] = [];
  for (const line of text.split('\n')) {
    const prev = out[out.length - 1];
    const t = line.trim();
    const prevIsIngredient = !!prev && /^(?:ca\.?\s*)?[\d½¼¾](?![.)]\s)/.test(prev) && prev.split(/\s+/).length <= 5;
    // „… mit der Brühe“ / „30 Min. kochen.“: Zeitangabe mit Verb am Satzende setzt ebenfalls fort
    const cont = /^\p{Ll}/u.test(t) || (/^\d+\s*(?:min|minuten|std|stunden|sek)\b/i.test(t) && prev?.trim().split(/\s+/).length >= 4);
    if (prev && t && cont && !/[.!?:]$/.test(prev.trim()) && !prevIsIngredient && prev.trim().split(/\s+/).length >= 2 && !/^(?:nach gef|nach gesch|nach belieben|etwas\b)/i.test(t)) {
      out[out.length - 1] = `${prev.trimEnd()} ${t}`.replace(/(\p{L})- (\p{Ll})/gu, '$1$2');
    } else out.push(line);
  }
  return out.join('\n');
}

// ───────── Zeiten, Temperatur, Präsentation ─────────

const RANGE = String.raw`\d+(?:[.,]\d+)?(?:\s*(?:[–-]|bis)\s*\d+(?:[.,]\d+)?)?`;
const TIME_UNIT = String.raw`(?:min(?:uten|\.)?|std\.?|stunden?|h)(?![\p{L}])`;
const PREP = 'zubereitungszeit|zubereitung|arbeitszeit|vorbereitungszeit|vorbereitung|aktive zeit|aktiv|zeitaufwand|dauer';
const TOTAL = 'gesamtzeit|gesamt|insgesamt|zeit';
const BAKE = 'backzeit|backen|backdauer|garzeit im ofen|garzeit';
const OTHER = 'ruhezeit|ruhen|kühlzeit|kühlen|wartezeit|gehzeit|koch(?:zeit)?|kochen';
const LABELS = new RegExp(`(${PREP}|${TOTAL}|${BAKE}|${OTHER})\\s*[:.]?\\s*(?:ca\\.?\\s*)?(${RANGE})\\s*(${TIME_UNIT})`, 'giu');
const TEMP = /(\d{2,3})\s*(?:°\s*C?|grad(?:\s*celsius)?)(?![\p{L}])/giu;

const toMin = (range: string, unit: string) => {
  const n = Number(range.split(/[–-]|bis/).pop()!.trim().replace(',', '.'));
  return Number.isFinite(n) ? Math.round(/^(?:std|stunde|h)/i.test(unit) ? n * 60 : n) : undefined;
};
const timeText = (range: string, unit: string) => `${range.replace(/\s*(?:[–-]|bis)\s*/, '–').replace('.', ',')} ${/^(?:std|stunde|h)/i.test(unit) ? 'Std.' : 'Min.'}`;

/** Temperatur aus einem Satz: „180 °C“, „180 Grad Ober-/Unterhitze“, „200 °C (Umluft 180 °C)“ */
function temperatureOf(sentence: string): string | undefined {
  const all = [...sentence.matchAll(TEMP)].map((m) => ({ t: Number(m[1]), at: m.index ?? 0 })).filter((x) => x.t >= 50 && x.t <= 300);
  if (!all.length) return undefined;
  const main = all[0];
  const before = (at: number) => sentence.slice(Math.max(0, at - 24), at);
  const fan = (s: string) => /umluft|heißluft|heissluft/i.test(s);
  const topBottom = /ober-?\s*(?:\/|und)?\s*unterhitze|\bo\/u\b|\bu\/o\b/i.test(sentence);
  const second = all.find((x) => x !== main && x.t !== main.t);
  let out = `${main.t} °C`;
  if (fan(before(main.at)) || (!second && fan(sentence) && !topBottom)) out += ' Umluft';
  else if (topBottom) out += ' Ober-/Unterhitze';
  if (second) out += `, ${fan(before(second.at)) || fan(sentence) ? 'Umluft ' : ''}${second.t} °C`;
  return out;
}

const PRES_HEAD = /^(?:serviervorschlag|servier-?tipp|serviertipp|anrichten|zum anrichten|präsentation|präsentieren|garnitur|garnieren|dekoration|deko|zum servieren)\b\s*[:–-]?\s*(.*)$/i;
const ANY_HEAD = /^(?:zutaten|zubereitung|anleitung|tipps?|hinweis|info|nährwerte?)\b/i;

/**
 * Zeiten, Temperatur und Präsentationshinweise aus dem Text lesen. Reine Zeit-/Temperaturzeilen und
 * Präsentationsabschnitte werden aus dem Text genommen, damit sie weder als Zutat noch als Schritt erscheinen.
 */
export function extractExtras(text: string): { extras: ScanExtras; rest: string } {
  const extras: ScanExtras = {};
  const lines = text.split('\n');
  const keep: string[] = [];
  const pres: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    const ph = line.match(PRES_HEAD);
    // „Serviervorschlag: …“ oder Überschrift „Anrichten“ mit den folgenden Zeilen bis zur nächsten Überschrift (höchstens 4)
    if (ph && !/^\d/.test(line) && (ph[1] || line.split(/\s+/).length <= 3)) {
      if (ph[1]) pres.push(ph[1]);
      let j = i + 1;
      for (let k = 0; j < lines.length && k < 4; j++, k++) {
        const n = lines[j].trim();
        if (!n || ANY_HEAD.test(n) || PRES_HEAD.test(n) || /^\d+[.)]\s/.test(n)) break;
        if (ph[1] && /[.!?]$/.test(pres[pres.length - 1] ?? '') && /^\p{Lu}/u.test(n)) break;
        pres.push(n);
      }
      i = j - 1;
      continue;
    }
    let rest = line;
    let labelled = false;
    for (const m of line.matchAll(LABELS)) {
      const label = m[1].toLowerCase();
      const min = toMin(m[2], m[3]);
      if (new RegExp(`^(?:${BAKE})$`, 'i').test(label)) extras.bakeTime ??= timeText(m[2], m[3]);
      else if (new RegExp(`^(?:${TOTAL})$`, 'i').test(label)) extras.totalMinutes ??= min;
      else if (new RegExp(`^(?:${PREP})$`, 'i').test(label)) extras.prepMinutes ??= min;
      rest = rest.replace(m[0], ' ');
      labelled = true;
    }
    const t = temperatureOf(line);
    // reine Angabezeile („Backzeit: 25 Min. | 180 °C“) – sonst bleibt die Zeile (z. B. ein Schritt) erhalten
    const leftover = rest.replace(TEMP, ' ').replace(/ober-?\s*(?:\/|und)?\s*unterhitze|umluft|heißluft|ca\.?|[|·•,;:()/–-]/gi, ' ').replace(/(?<![\p{L}])\p{L}{1,2}(?![\p{L}])/gu, ' ');
    // reine Angabezeile: Temperatur von hier, sonst aus dem ganzen Satz (Zeilenumbruch mitten in „(Umluft 160 °C)“)
    if ((labelled || (t && /^(?:temperatur|backofen|ofen|backtemperatur|\d{2,3}\s*°)/i.test(line.trim()))) && !/\p{L}{4,}/u.test(leftover.replace(/temperatur|backofen|ofen/gi, ''))) {
      if (t) extras.temperature ??= t;
      continue;
    }
    keep.push(lines[i]);
  }
  if (!extras.temperature)
    for (const sentence of keep.join(' ').split(/(?<=[.!?])\s+/)) {
      const t = temperatureOf(sentence);
      if (t) {
        extras.temperature = t;
        break;
      }
    }
  // Backzeit im Schritt: „… im Ofen ca. 25 Minuten backen“
  // nur mit Ofen im Rezept (Temperatur, Ofen, Blech, Form) – „von jeder Seite 2–3 Minuten backen“ in der Pfanne ist keine Backzeit
  const oven = !!extras.temperature || /\b(?:back)?ofen|\bblech\b|backform|springform|auflaufform/i.test(keep.join(' '));
  if (!extras.bakeTime && oven) {
    for (const s of keep.join(' ').split(/(?<=[.!?])\s+/)) {
      if (!/\b(?:backen|überbacken|ausbacken|backofen|ofen)\b/i.test(s) || !/backen\b|\bgaren\b|\bgratinieren\b/i.test(s)) continue;
      const m = s.match(new RegExp(`(?:ca\\.?\\s*)?(${RANGE})\\s*(${TIME_UNIT})`, 'iu'));
      if (m) {
        extras.bakeTime = timeText(m[1], m[2]);
        break;
      }
    }
  }
  if (pres.length) extras.presentation = pres.join(' ').replace(/\s+/g, ' ').trim();
  return { extras, rest: keep.join('\n') };
}

// ───────── Zutaten im Fließtext ─────────

const UNIT_RE = String.raw`(?:g|kg|ml|l|EL|TL|El|Tl|Essl(?:ö|oe)ffel|Teel(?:ö|oe)ffel|Prisen?|Zehen?|Bund|Dosen?|Becher|Päckchen|Pck\.?|Packungen?|Scheiben?|Stück|Stk\.?|Tassen?|Handvoll|Msp\.?|Messerspitzen?|Schuss)`;
const NUM_RE = String.raw`(?:\d+(?:[.,]\d+)?(?:\s*[–-]\s*\d+(?:[.,]\d+)?)?|[½¼¾]|[Ee]ine[nmr]?|[Ee]in|[Zz]wei|[Dd]rei|[Vv]ier|[Ff]ünf|[Ss]echs)`;
const MENTION = new RegExp(`(?:^|[\\s,(])(${NUM_RE})\\s*(${UNIT_RE}\\.?)?\\s+((?:\\p{Ll}+\\s+){0,2}\\p{Lu}[\\p{L}-]+)`, 'gu');
const NOT_FOOD = /^(?:blech|backblech|pfanne|topf|schüssel|schale|form|auflaufform|backform|springform|teller|glas|gläser|mixer|ofen|backofen|herd|abendessen|mittagessen|frühstück|snack|mahlzeit|gericht|rezept|minute|seite|hitze|stufe|löffel|gabel|messer|brett|sieb|dose)$/i;
const BASICS = /^(?:salz|pfeffer|muskat|muskatnuss|zucker|öl|olivenöl|butter|chili|paprikapulver|zimt)$/i;
const SPICE = /^(?:salz|pfeffer|muskat|muskatnuss|chili|paprikapulver|zimt)$/i;
/** Dativ-Formen im Satz („mit 2 Eiern“, „mit Tomaten“) auf die Grundform zurückführen */
const baseForm = (w: string) => (/ern$/.test(w) && matchFood(w.slice(0, -1)) ? w.slice(0, -1) : matchFood(w) ? w : w.endsWith('n') && matchFood(w.slice(0, -1)) ? w.slice(0, -1) : w);

/**
 * Rezepte ohne Zutatenliste (Mengen im Fließtext): „500 g Kartoffeln schälen … mit 2 Eiern und 3 EL Mehl vermengen.“
 * Genannte Mengen werden übernommen, Grundzutaten ohne Menge („Salz und Pfeffer“) als „nach Gefühl“ bzw. ohne
 * Menge – jeweils zur Prüfung markiert. Die Schritte bleiben unverändert.
 */
export function ingredientsFromSteps(steps: string[]): DraftIngredient[] {
  const out: DraftIngredient[] = [];
  const seen = new Set<string>();
  const add = (ing: DraftIngredient) => {
    const key = ing.foodId && !FOOD_BY_ID[ing.foodId]?.generic ? ing.foodId : ing.name.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ ...ing, issues: [...ing.issues.filter((x) => !/Menge fehlt/.test(x) || !SPICE.test(ing.name)), FROM_TEXT_ISSUE] });
  };
  for (const s of steps) {
    for (const m of s.matchAll(MENTION)) {
      const words = m[3].split(/\s+/);
      const noun = baseForm(words[words.length - 1].replace(/-$/, ''));
      // Zeit- und Temperaturangaben sind keine Zutaten
      if (/^(?:minuten?|min|stunden?|std|sekunden?|grad|portionen?|personen?|stück|teile?|hälften?|scheiben?|würfel|streifen|stufe)$/i.test(noun)) continue;
      // Küchengeräte, Mahlzeiten und Ähnliches sind keine Zutaten („auf einem Blech“, „für ein schnelles Abendessen“)
      if (NOT_FOOD.test(noun) || (!m[2] && /^(?:eine?[nmr]?|ein)$/i.test(m[1]) && !matchFood(noun))) continue;
      // gebeugte Eigenschaftswörter vor der Zutat weglassen („einer gehackten Knoblauchzehe“ → Knoblauchzehe)
      const name = [...words.slice(0, -1).filter((w) => !/^\p{Ll}+(?:en|em|er|es)$/u.test(w)), noun].join(' ');
      add(parseIngredientLine(`${m[1]} ${m[2] ?? ''} ${name}`.replace(/\s+/g, ' ')));
    }
    for (const m of s.matchAll(/(?:^|[\s,(])((?:\p{Ll}+\s+)?)(\p{Lu}\p{Ll}+)(?=[\s,.;)]|$)/gu)) {
      const w = baseForm(m[2]);
      if (!BASICS.test(w)) continue;
      add(parseIngredientLine(SPICE.test(w) ? `${w} nach Gefühl` : w));
    }
  }
  return out;
}

// ───────── Lesbarkeit ─────────

/** Lesbarkeit aller Bilder bewerten – gezielter Hinweis statt unbrauchbarem Text */
export function scanLevel(pages: ScanPage[]): { level: ScanLevel; hint?: string } {
  if (!pages.length) return { level: 'unreadable', hint: NO_TEXT };
  const letters = (p: ScanPage) => p.quality?.letters ?? (p.text.match(/\p{L}/gu) ?? []).length;
  const bad = pages.map((p, i) => ({ i, l: letters(p), q: p.quality })).filter((x) => x.l < 25);
  if (bad.length === pages.length) return { level: 'unreadable', hint: NO_TEXT };
  const weak = pages
    .map((p, i) => ({ i, q: p.quality }))
    .filter(({ q }) => q && (q.conf < 62 || (q.lines >= 6 && q.dropped / q.lines > 0.45)));
  const which = (xs: { i: number }[]) => (pages.length > 1 ? ` (Bild ${xs.map((x) => x.i + 1).join(', ')})` : '');
  if (bad.length) return { level: 'weak', hint: `Auf einem Bild war kein Text lesbar${which(bad)} – bitte prüfen, ob etwas fehlt.` };
  if (weak.length) return { level: 'weak', hint: `Einige Stellen waren schwer lesbar${which(weak)}, z. B. Handschrift oder unscharfe Schrift – markierte Angaben bitte prüfen.` };
  return { level: 'good' };
}
const NO_TEXT = 'Kein Rezepttext erkannt. Tipp: Seite gerade, hell und formatfüllend fotografieren – oder den Text manuell eingeben.';

const normWord = (w: string) => w.toLowerCase().replace(/[^\p{L}\d]/gu, '');

/**
 * Rezepttext → Entwurf (gemeinsam für gelesene Bilder und den im Import geprüften/korrigierten Text):
 * Zeiten, Temperatur und Präsentation herauslösen, gliedern, bei reinem Fließtext Schritte und genannte Zutaten übernehmen.
 */
export function textToDraft(text: string, sourceUrl?: string, photo?: string): { draft: WebDraft; extras: ScanExtras } {
  // Markdown, Tabellen, Chat-Floskeln und Zusatzabschnitte (Aufbewahrung, Alternativen, Nährwerte …) zuerst herauslösen
  const prep = prepareRecipeText(text);
  const { extras, rest } = extractExtras(prep.core);
  const info = prep.info;
  extras.info = info;
  if (info.presentation) extras.presentation = [info.presentation, extras.presentation].filter(Boolean).join(' ');
  const draft = draftFromText(rest, sourceUrl, photo);
  if (info.title && (!draft.title || draft.title !== info.title) && !/^\d/.test(info.title)) draft.title = info.title;
  if (info.servings && !draft.servings) draft.servings = info.servings;
  // Zeiten, Temperaturen und Menge aus der strukturierten Analyse haben Vorrang vor der Zeilensuche
  const t = info.times;
  if (t.prep !== undefined) extras.prepMinutes = t.prep;
  if (t.total !== undefined) extras.totalMinutes = t.total;
  if (t.bake !== undefined) extras.bakeTime = `${t.approx ? 'ca. ' : ''}${t.bake} Min.${t.bakeParts && t.bakeParts.length > 1 ? ` (${t.bakeParts.join(' + ')} Min.)` : ''}`;
  if (info.temps.length) extras.temperature = info.temps.map((x) => `${x.c} °C${x.mode ? ` ${x.mode}` : ''}`).join(', ');
  // Zeitaufwand nur aus ausdrücklichen Angaben (Gesamt- vor Arbeitszeit), sonst aus dem Text
  draft.minutes = extras.totalMinutes ?? extras.prepMinutes ?? draft.minutes;
  // nur Fließtext ohne Überschriften (Kochbuch, Notiz): Sätze mit Handlung sind die Zubereitung
  if (!draft.steps.length && draft.ingredients.length < 2) {
    const sentences = rest
      .split('\n')
      .map((l) => l.trim().replace(/^(?:für|ergibt)\s+\d+\s*(?:personen|portionen|stücke?)\b[:,]?\s*/i, ''))
      .filter((l) => l && l !== draft.title && l.split(/\s+/).length >= 5 && hasActionVerb(l))
      // umbrochene Sätze über Zeilen hinweg zusammenführen, dann Satz für Satz
      .join(' ')
      .split(/(?<=[.!?])\s+(?=[\p{Lu}\d])/u)
      .map((x) => x.trim())
      .filter((x) => x.length > 3);
    if (sentences.length) {
      draft.steps = sentences;
      draft.missing = draft.missing.filter((m) => !/schritte/i.test(m));
    }
  }
  // keine Zutatenliste, aber Mengen in den Sätzen ⇒ Zutaten aus dem Fließtext
  if (draft.ingredients.length < 2 && draft.steps.length) {
    const known = new Set(draft.ingredients.map((i) => i.name.toLowerCase()));
    const found = ingredientsFromSteps(draft.steps).filter((i) => !known.has(i.name.toLowerCase()));
    if (found.length >= 2) {
      draft.ingredients = [...draft.ingredients, ...found];
      draft.missing = draft.missing.filter((m) => m !== 'Zutaten');
    }
  }
  // nummerierte Schritte aus der Vorlage bleiben ganz: lange Schritte nicht in Einzelsätze zerlegen
  const numbered = prep.core.split('\n').map((l) => l.match(/^\d+\.\s+(.*)$/)?.[1]).filter((x): x is string => !!x);
  if (numbered.length >= 2 && draft.steps.length > numbered.length && draft.steps.every((st) => numbered.some((n) => n.includes(st)))) {
    draft.steps = numbered.filter((n) => draft.steps.some((st) => n.includes(st)));
    draft.taken = draft.taken.map((x) => (/ Schritte$/.test(x) ? `${draft.steps.length} Schritte` : x));
  }
  assignGroups(draft.ingredients, info.groups);
  draft.ingredients = dedupeIngredients(draft.ingredients);
  return { draft, extras };
}

const normLine = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
/**
 * Zutatengruppen aus der Analyse den erkannten Zutaten zuordnen: über die Originalzeile, in Textreihenfolge.
 * Zutaten ohne passende Zeile bleiben in der Gruppe davor.
 */
export function assignGroups(ings: DraftIngredient[], groups: TextGroup[]): void {
  if (!groups.length) return;
  const lines = groups.flatMap((g) => g.lines.map((l) => ({ g: g.name, n: normLine(l) })));
  let pos = 0;
  let cur = groups[0].name;
  for (const ing of ings) {
    const n = normLine(ing.raw || ing.name);
    let hit = -1;
    for (let k = pos; k < lines.length && hit < 0; k++) if (n && (lines[k].n === n || lines[k].n.includes(n) || n.includes(lines[k].n))) hit = k;
    if (hit >= 0) {
      cur = lines[hit].g;
      pos = hit + 1;
    }
    if (cur) ing.group = cur;
  }
}

/**
 * Doppelte Zutaten aus wiederholten Textabschnitten entfernen: gleiche Zutat mit gleicher Menge nur einmal;
 * eine Zutat ohne Menge entfällt, wenn dieselbe Zutat schon mit Menge vorkommt (z. B. Einkaufsliste am Ende).
 * Gleiche Zutat mit anderer Menge bleibt erhalten (z. B. Zucker für Teig und Belag).
 */
export function dedupeIngredients(list: DraftIngredient[]): DraftIngredient[] {
  // je Zutatengruppe: „1 Päckchen Vanillinzucker“ im Teig und in der Füllung sind zwei Positionen
  const key = (i: DraftIngredient) => `${i.group ?? ''}|${i.name.toLowerCase().replace(/\s*\(.*?\)\s*/g, ' ').replace(/\s+/g, ' ').trim()}`;
  const withAmount = new Set(list.filter((i) => i.amount !== undefined).map(key));
  const seen = new Set<string>();
  return list.filter((i) => {
    const k = key(i);
    const full = `${k}|${i.amount ?? ''}|${i.rangeMin ?? ''}|${i.unit}`;
    if (seen.has(full)) return false;
    if (i.amount === undefined && withAmount.has(k) && !/nach gef|belieben|geschmack/i.test(i.unit)) return false;
    seen.add(full);
    return true;
  });
}

/**
 * Unsicher gelesene Wörter: betroffene Zutaten im Entwurf zur Prüfung markieren (ändert den Entwurf).
 * Gibt die Prüffunktion zurück (z. B. für den Titel).
 */
export function markUnsure(draft: { ingredients: DraftIngredient[] }, words: string[]): (s: string) => boolean {
  const unsure = new Set(words.flatMap((w) => [w, fixUmlauts(w)]).map(normWord).filter((w) => w.length >= 3));
  const hasUnsure = (s: string) => unsure.size > 0 && s.split(/\s+/).some((w) => unsure.has(normWord(w)));
  draft.ingredients = draft.ingredients.map((i) => (hasUnsure(i.raw || i.name) && !i.issues.includes(UNSURE_ISSUE) ? { ...i, issues: [...i.issues, UNSURE_ISSUE] } : i));
  return hasUnsure;
}

/** Gelesene Bilder → Rezeptentwurf mit Zeiten, Temperatur, Präsentation und Prüfhinweisen */
export function scanToDraft(pages: ScanPage[]): ScanResult {
  const joined = scanText(pages.map((p) => p.text));
  const { draft, extras } = textToDraft(joined);
  const unsure = pages.flatMap((p) => p.unsure ?? []);
  const hasUnsure = markUnsure(draft, unsure);
  const { level, hint } = scanLevel(pages);
  return {
    text: joined,
    raw: pages.map((p) => p.raw).filter(Boolean).join('\n\n— — —\n\n'),
    draft,
    extras,
    level,
    hint,
    titleUnsure: !!draft.title && hasUnsure(draft.title),
  };
}
