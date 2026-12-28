/**
 * Vorverarbeitung für eingefügte Rezepttexte (ChatGPT, Claude, Notizen, Messenger, kopierte Seiten).
 *
 * Teil der gemeinsamen Rezeptanalyse: `textToDraft` ruft sie für jeden Importweg auf (Text, Bring!, Foto,
 * Screenshots). Markdown, Tabellen, Emojis und Chat-Floskeln werden entfernt; Abschnitte wie Aufbewahrung,
 * Meal Prep, Alternativen, Tipps, Anrichten, Nährwerte, Anlässe und Kennzeichnungen werden herausgelöst,
 * damit sie weder als Zutat noch als Zubereitungsschritt erscheinen. Übrig bleibt ein schlichter Rezepttext
 * (Titel, Portionen, Zeiten, Zutaten, Zubereitung) für die bewährte Zeilenanalyse.
 *
 * Es wird nichts erfunden: alles stammt wörtlich aus dem Text. Nährwerte und Kennzeichnungen aus dem Text
 * dienen nur dem Abgleich bzw. als Vorschlag zur Prüfung.
 */
import type { DietCat, RecipeKind } from './classify';

export interface TextNutrition {
  kcal?: number;
  protein?: number;
  carbs?: number;
  fat?: number;
  fiber?: number;
  /** Bezug der Angabe */
  per: 'serving' | 'recipe' | 'piece';
}

export interface TextTimes {
  prep?: number;
  cook?: number;
  bake?: number;
  bakeParts?: number[];
  rest?: number;
  /** Abkühlen: Minuten oder „erforderlich, Dauer nicht angegeben“ */
  cool?: number | true;
  total?: number;
  approx?: boolean;
}

export interface TextTemp {
  c: number;
  mode?: string;
}

export interface TextYield {
  /** Stückzahl („12 Stücke“, „24 Muffins“) */
  pieces?: number;
  /** Portionen/Personen */
  servings?: number;
  /** Backform („Springform“) und Größe („26 cm“) */
  form?: string;
  size?: string;
}

export interface TextGroup {
  /** Gruppenname wie im Text („Für den Knetteig“), leer = ohne Gruppe */
  name: string;
  lines: string[];
}

export interface TextInfo {
  title?: string;
  description?: string;
  servings?: number;
  storage?: string;
  mealPrep?: string;
  alternatives: string[];
  tips: string[];
  presentation?: string;
  nutrition?: TextNutrition;
  /** im Text genannte Kennzeichnungen (glutenfrei, laktosefrei, vegan) – nur Vorschlag, wird gegen die Zutaten geprüft */
  claims: DietCat[];
  /** Text mit Hinweisen auf Anlässe („perfekt zum Brunch“) – für den Vorschlag passender Genussmomente */
  occasions: string[];
  /** ausdrücklich genannte Rezeptkategorien („Kategorie: Frühstück, Snack“) */
  kinds: RecipeKind[];
  /** Zutatengruppen in Textreihenfolge (Zeilen wie im Text) */
  groups: TextGroup[];
  /** Zeiten aus ausdrücklichen Angaben („Backzeit: ca. 60 Minuten plus 10 Minuten …“) */
  times: TextTimes;
  /** Backtemperaturen mit Heizart aus Angaben und Zubereitung */
  temps: TextTemp[];
  /** Menge: Stückzahl, Portionen, Backform */
  yield: TextYield;
  /** alle Nährwertblöcke (z. B. pro ganzer Torte und pro Stück) */
  nutritionSets: TextNutrition[];
}

export interface PreparedText {
  /** schlichter Rezepttext für die Zeilenanalyse */
  core: string;
  info: TextInfo;
}

type Section = 'head' | 'ing' | 'steps' | 'nutrition' | 'storage' | 'mealprep' | 'alts' | 'tips' | 'pres' | 'occ' | 'diet' | 'desc' | 'shop' | 'info' | 'drop' | 'kinds' | 'yield' | 'times';

// ───────── Markdown, Emojis, Tabellen ─────────

const EMOJI = /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}\uFE0F\u200D\u20E3]/gu;

/** Inline-Markdown entfernen (fett, kursiv, Code, Links) – Text bleibt erhalten */
export function stripInline(l: string): string {
  return l
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\((?:https?:)?[^)]*\)/g, '$1')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/\*\*\*(.+?)\*\*\*/g, '$1')
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/__(.+?)__/g, '$1')
    .replace(/(^|[\s(])\*(?!\s)([^*]+?)\*(?=[\s).,:;!?]|$)/g, '$1$2')
    .replace(/(^|[\s(])_(?!\s)([^_]+?)_(?=[\s).,:;!?]|$)/g, '$1$2')
    .replace(/~~(.+?)~~/g, '$1')
    .replace(/\*\*/g, '');
}

const cells = (row: string) =>
  row
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => stripInline(c).replace(EMOJI, '').trim());
const isSep = (row: string) => /^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(row.trim());
const isRow = (l: string) => /^\s*\|.*\|\s*$/.test(l);

/**
 * Markdown-Tabelle → Textzeilen. Zutatentabellen („Menge | Einheit | Zutat | Hinweis“) werden zu
 * „250 g rote Linsen, gewaschen“; Schritttabellen zu nummerierten Schritten; Nährwerttabellen zu „Protein: 21 g“.
 */
export function tableToLines(rows: string[]): string[] {
  const body = rows.filter((r) => !isSep(r)).map(cells).filter((r) => r.some(Boolean));
  if (!body.length) return [];
  const hasHead = rows.length > 1 && isSep(rows[1]);
  const head = hasHead ? body[0].map((h) => h.toLowerCase()) : [];
  const data = hasHead ? body.slice(1) : body;
  const col = (re: RegExp) => head.findIndex((h) => re.test(h));
  const amount = col(/^(menge|anzahl|amount|qty|quantity|gramm)/);
  const unit = col(/^(einheit|unit)/);
  const name = col(/^(zutat|zutaten|ingredient|lebensmittel|produkt|was)/);
  const note = col(/^(hinweis|notiz|bemerkung|anmerkung|info|note|zubereitung|vorbereitung)/);
  const step = col(/^(schritt|nr\.?|#|step)$/);
  const desc = col(/^(beschreibung|anleitung|zubereitung|was tun|aktion|description|instruction)/);
  const nutr = head.some((h) => /nährwert|kalorien|kcal|pro portion|makro|nutrient/.test(h)) || data.every((r) => /^(kalorien|energie|kcal|protein|eiweiß|kohlenhydrate|kh|fett|ballaststoffe|zucker|salz|davon)/i.test(r[0] ?? ''));
  const out: string[] = [];
  if (nutr) {
    const hd = head.join(' ');
    if (hd) out.push(`Nährwerte ${/gesamt|rezept|insgesamt/.test(hd) ? 'gesamt' : /stück/.test(hd) ? 'pro Stück' : 'pro Portion'}:`);
    for (const r of data) out.push(`${r[0]}: ${r.slice(1).filter(Boolean).join(' ')}`);
    return out;
  }
  if (step >= 0 || desc >= 0) {
    out.push('Zubereitung:');
    data.forEach((r, i) => {
      const t = desc >= 0 ? r[desc] : r.filter((_, j) => j !== step).join(' ');
      if (t) out.push(`${i + 1}. ${t}`);
    });
    return out;
  }
  if (name >= 0) {
    out.push('Zutaten:');
    for (const r of data) {
      const a = amount >= 0 ? r[amount] : '';
      const u = unit >= 0 ? r[unit] : '';
      const n = r[name];
      const x = note >= 0 ? r[note] : '';
      if (!n) continue;
      // „nach Geschmack“ als Hinweis ohne Menge
      const free = /^(nach (geschmack|gefühl|belieben)|etwas|n\.?\s?b\.?)$/i.test(x);
      out.push(`${[a, u, n].filter(Boolean).join(' ')}${free ? ` ${x}` : x ? ` (${x})` : ''}`.trim());
    }
    return out;
  }
  // ohne erkennbare Kopfzeile: Zellen der Reihe nach (z. B. „150 g | Haferflocken“)
  for (const r of hasHead ? body : data) out.push(r.filter(Boolean).join(' '));
  return out;
}

// ───────── Abschnitte ─────────

const HEADS: [Section, RegExp][] = [
  ['ing', /^(?:die\s+)?(?:zutaten(?:liste)?|ingredients|du brauchst|ihr braucht|das brauchst du|was du brauchst)\b/i],
  ['steps', /^(?:zubereitung(?:sschritte)?|anleitung|so geht'?s|so wird'?s gemacht|schritt für schritt|schritte|instructions|method|directions)\b/i],
  ['nutrition', /^(?:nährwerte?|nährwertangaben|makros|makronährstoffe|nutrition(?:al)?(?: facts)?)\b/i],
  ['mealprep', /^(?:meal[\s-]?prep)\b/i],
  ['storage', /^(?:aufbewahrung|lagerung|haltbarkeit|aufbewahren)\b/i],
  ['alts', /^(?:alternativen?|varianten?|variationen?|austauschmöglichkeiten|austausch|ersatz|abwandlungen?|substitutionen?|zutaten tauschen)\b/i],
  ['pres', /^(?:anrichten|servieren|serviervorschlag|servier-?tipps?|präsentation|präsentieren|garnitur|garnieren|deko(?:ration)?|zum servieren)\b/i],
  ['tips', /^(?:tipps?|profi-?tipps?|hinweise?|notizen?|anmerkungen?|gut zu wissen|extra-?tipps?|tip)\b/i],
  ['occ', /^(?:passt (?:gut |perfekt )?(?:zu|für)|anl(?:ä|a)ss(?:e)?|perfekt für|ideal für|genussmoment(?:e)?|occasion)\b/i],
  ['diet', /^(?:ernährung(?:sform)?|ernährungs(?:hinweise|kennzeichnung)|eigenschaften|labels?|diät|geeignet für|allergene)\b/i],
  ['desc', /^(?:beschreibung|über das rezept|kurzbeschreibung|intro)\b/i],
  ['shop', /^(?:einkaufsliste|einkaufszettel|shopping list)\b/i],
  ['info', /^(?:rezept-?infos?|eckdaten|überblick|auf einen blick|details|infos?)\b/i],
  ['kinds', /^(?:kategorien?|rezeptkategorien?|rezeptarten?|gerichtsart|gang|course|categories)\b/i],
  ['yield', /^(?:menge|mengenangaben?|ergibt|ausbeute|portionen|portionsgröße|backform|form(?:größe)?|größe|yield)\b/i],
  ['times', /^(?:zeiten|zeitaufwand|zeitangaben|zeitplan|dauer|zeit|times?)\b/i],
];

// ───────── Zeiten, Temperaturen, Menge ─────────

const TIME_KEYS: [keyof Omit<TextTimes, 'bakeParts' | 'approx'>, RegExp][] = [
  ['bake', /^(?:back(?:zeit|dauer|en)|ofenzeit|im ofen|garzeit im ofen)/i],
  ['cool', /^(?:abkühl(?:zeit|en)?|auskühl(?:zeit|en)?|kühlzeit zum abkühlen)/i],
  ['rest', /^(?:ruhe(?:zeit)?|ruhen|geh(?:zeit)?|wartezeit|kühl(?:zeit|en)|kühlschrank|marinier(?:zeit|en)|zieh(?:zeit)?|einweich(?:zeit|en)|quellzeit|gefrier(?:zeit|en))/i],
  ['cook', /^(?:koch(?:zeit|en)?|gar(?:zeit|en)?|brat(?:zeit|en)?|cook(?:ing)?(?: time)?)/i],
  ['prep', /^(?:zubereitung(?:szeit)?|vorbereitung(?:szeit)?|arbeitszeit|aktive zeit|aktiv|prep(?: time)?)/i],
  ['total', /^(?:gesamt(?:zeit|dauer)?|insgesamt|zeitaufwand|dauer|zeit|total(?: time)?)/i],
];
const DUR_RE = /(\d+(?:[.,]\d+)?)(?:\s*(?:[-–]|bis)\s*(\d+(?:[.,]\d+)?))?\s*(min(?:uten|\.)?|std\.?|stunden?|h)(?![\p{L}])/giu;
/** Dauer in Minuten (Spannen: obere Grenze), mehrere Angaben mit „plus“/„+“ addiert */
export function durationsOf(text: string): number[] {
  const out: number[] = [];
  for (const m of text.matchAll(DUR_RE)) {
    const v = Number((m[2] ?? m[1]).replace(',', '.'));
    out.push(Math.round(/^(?:std|stunde|h)/i.test(m[3]) ? v * 60 : v));
  }
  return out;
}
/** „Backzeit: ca. 60 Minuten plus 10 Minuten für das Baiser“ – Zeitangabe, keine Überschrift */
const TIME_FACT = /^((?:ca\.?\s*)?[\p{L} ./-]{2,30}?)\s*[:–=-]\s*(.*\d.*)$/u;
function timeFact(line: string, loose = false): { key: keyof Omit<TextTimes, 'bakeParts' | 'approx'>; mins: number[]; approx: boolean }[] {
  const out: { key: keyof Omit<TextTimes, 'bakeParts' | 'approx'>; mins: number[]; approx: boolean }[] = [];
  // mehrere Angaben in einer Zeile: „Zubereitung: 20 Min. · Backzeit: 30 Min.“
  for (const part of line.split(/\s*(?:[|·•;]|,\s*(?=[\p{L} ]{3,25}:))\s*/u)) {
    // „Zubereitungszeit 35 Minuten“ (ohne Doppelpunkt) nur außerhalb der Zubereitung
    const m = part.match(TIME_FACT) ?? (loose ? part.match(/^((?:ca\.?\s*)?[\p{L} ./-]{3,30}?)\s+((?:ca\.?|etwa|circa|rund)?\s*\d.*)$/u) : null);
    if (!m) {
      // Fortsetzung ohne Bezeichnung („plus 10 Minuten“) gehört zur vorigen Angabe
      if (out.length && /^(?:plus|\+|und|zzgl\.?|zuzüglich)/i.test(part)) out[out.length - 1].mins.push(...durationsOf(part));
      continue;
    }
    const key = TIME_KEYS.find(([, re]) => re.test(m[1].trim()))?.[0];
    const mins = durationsOf(m[2]);
    if (!key || !mins.length) continue;
    // „60 Minuten plus 10 Minuten“ ⇒ Summe; „25–30 Minuten“ ⇒ eine Spanne
    out.push({ key, mins, approx: /\b(?:ca|etwa|circa|rund|ungefähr)\b|~/i.test(m[2]) });
  }
  return out;
}

const MODE_RE = String.raw`(ober-?\s*(?:\/|und|&)\s*unterhitze|o\s*\/\s*u|umluft|heißluft|heissluft|gas(?:stufe)?\s*\d+|grill(?:funktion)?)`;
const TEMP_A = new RegExp(`(\\d{2,3})\\s*(?:°\\s*C|°|grad(?:\\s*celsius)?)(?![\\p{L}])\\s*(?:\\(?\\s*${MODE_RE}(?!\\s*(?:bei\\s*)?\\d{2,3}\\s*(?:°|grad))\\s*\\)?)?`, 'giu');
const TEMP_B = new RegExp(`${MODE_RE}\\s*(?:bei\\s*)?(?:ca\\.?\\s*|etwa\\s*)?(\\d{2,3})\\s*(?:°\\s*C|°|grad)`, 'giu');
const modeName = (m?: string) => {
  if (!m) return undefined;
  const x = m.toLowerCase();
  if (/ober|o\s*\/\s*u/.test(x)) return 'Ober-/Unterhitze';
  if (/umluft/.test(x)) return 'Umluft';
  if (/hei(ß|ss)luft/.test(x)) return 'Heißluft';
  if (/gas/.test(x)) return `Gas Stufe ${x.match(/\d+/)?.[0] ?? ''}`.trim();
  if (/grill/.test(x)) return 'Grill';
  return undefined;
};
/** Backtemperaturen mit Heizart („180 °C Ober-/Unterhitze“, „Umluft 160 °C“) */
export function tempsOf(text: string): TextTemp[] {
  const found: (TextTemp & { at: number })[] = [];
  const add = (at: number, c: number, mode?: string) => {
    if (c < 50 || c > 300) return;
    const same = found.find((t) => t.c === c);
    if (same) {
      same.mode ??= mode;
      same.at = Math.min(same.at, at);
    } else found.push(mode ? { c, mode, at } : { c, at });
  };
  for (const m of text.matchAll(TEMP_B)) add(m.index! + m[0].length, Number(m[2]), modeName(m[1]));
  for (const m of text.matchAll(TEMP_A)) add(m.index!, Number(m[1]), modeName(m[2]));
  return found.sort((a, b) => a.at - b.at).map(({ at: _a, ...t }) => t);
}

const FORM_RE = /\b((?:runde?\s+)?(?:spring|back|kasten|gugelhupf|napfkuchen|tarte|quiche|obstboden|auflauf|muffin|brownie|savarin|herz|kranz|tortenboden|silikon)form|tortenring|backrahmen|(?:back)?blech|muffinblech|kastenform)\b/i;
const SIZE_RE = /(?:Ø\s*)?(\d+(?:[.,]\d+)?)(?:\s*[x×]\s*(\d+(?:[.,]\d+)?))?\s*cm\b|(\d{2})er\b/i;
const PIECES_RE = /(\d+)\s*(stücke?|stk\.?|tortenstücke|kuchenstücke|scheiben|muffins?|riegel|cookies|kekse|plätzchen|kugeln|brownies|schnitten|teilchen|stück)\b/i;
const SERV_RE = /(\d+)\s*(portionen|portion|personen|person|servings)\b/i;
/** „1 Springform (26 cm), 12 Stücke“, „Ergibt 24 Muffins“, „Für 4 Personen“ */
export function yieldOf(line: string): TextYield | undefined {
  const y: TextYield = {};
  const f = line.match(FORM_RE);
  if (f) {
    y.form = f[1].replace(/^runde?\s+/i, '').replace(/^\p{L}/u, (c) => c.toUpperCase());
    const sz = line.slice(f.index! + f[0].length).match(SIZE_RE) ?? line.match(SIZE_RE);
    if (sz) y.size = sz[3] ? `${sz[3]} cm` : sz[2] ? `${sz[1]} × ${sz[2]} cm` : `${sz[1]} cm`;
  }
  const p = line.match(PIECES_RE);
  if (p) y.pieces = Number(p[1]);
  const sv = line.match(SERV_RE);
  if (sv) y.servings = Number(sv[1]);
  return y.form || y.pieces || y.servings ? y : undefined;
}

/** Gruppenüberschrift einer Zutatenliste („Für den Knetteig“, „Füllung:“, „Zutaten für die Sauce“) */
const GROUP_WORD = /^(?:teig|boden|mürbeteig|knetteig|rührteig|hefeteig|biskuit(?:teig)?|füllung|creme|cremefüllung|belag|topping|streusel|guss|glasur|frosting|baiser|sauce|soße|dressing|marinade|dip|deko(?:ration)?|garnitur|außerdem|zum (?:bestreuen|garnieren|servieren|anbraten|braten|verzieren))\b/i;
export function groupHeading(line: string): string | undefined {
  const t = line.trim().replace(/\s*:$/, '');
  if (/\d/.test(t) || t.split(/\s+/).length > 6 || /[.!?]$/.test(t)) return undefined;
  const f = t.match(/^(?:(?:die\s+)?zutaten\s+)?(für\s+(?:den|die|das|einen|eine|ein)?\s*[\p{L}-]+(?:\s+[\p{L}-]+){0,3})$/iu);
  if (f) return f[1].replace(/^für/i, 'Für');
  if (GROUP_WORD.test(t) && (/:$/.test(line.trim()) || t.split(/\s+/).length <= 3)) return t.replace(/^\p{L}/u, (c) => c.toUpperCase());
  return undefined;
}

const CHAT_PREFACE = /^(?:hier (?:ist|kommt|sind)|gerne|klar|natürlich|super|okay|ok|alles klar|sehr gern|sure|here(?:'s| is)|absolut|perfekt)\b.*(?:[:!]|rezept)/i;
const CHAT_CLOSER = /^(?:guten appetit|viel spaß|lass es dir|lasst es euch|enjoy|bon app[eé]tit|möchtest du|willst du|soll ich|sag (?:mir )?bescheid|wenn du (?:magst|möchtest|willst)|ich kann (?:dir|auch|gern)|falls du|brauchst du)/i;
const FREE_LABEL = /^(?:schwierigkeit(?:sgrad)?|level|aufwand|kosten|preis|küche|herkunft|quelle|autor(?:in)?)\s*:/i;
const KIND_LABEL_RE = /^(?:kategorie(?:n)?|rezeptkategorie|rezeptart|mahlzeit|gericht(?:sart)?|gang|typ|course)\s*:\s*(.+)$/i;
const SERV_LABEL = /^(?:portionen|portion|personen|für|servings|serves|menge|ergibt|ausbeute)\s*:\s*(.+)$/i;
const DIET_WORD: [DietCat, RegExp][] = [
  ['glutenFree', /\bglutenfrei\b|\bgluten-?free\b|\bohne gluten\b/i],
  ['lactoseFree', /\blaktosefrei\b|\blactose-?free\b|\bohne laktose\b/i],
  ['vegan', /\bvegan(?:e|er|es)?\b/i],
];
const KIND_WORD: [RecipeKind, RegExp][] = [
  ['breakfast', /frühstück|breakfast/i],
  ['lunch', /mittag|lunch/i],
  ['dinner', /abendessen|abendbrot|dinner/i],
  ['snack', /snack|zwischenmahlzeit/i],
  ['cake', /kuchen|torte/i],
  ['salad', /salat/i],
  ['dip', /\bdips?\b|aufstrich/i],
  ['dessert', /dessert|nachtisch|nachspeise/i],
  ['drink', /getränk|drink|smoothie/i],
  ['pastry', /gebäck|backwaren/i],
  ['side', /beilage/i],
  ['platter', /buffet|platte/i],
  ['finger', /fingerfood/i],
];
const OCC_LINE = /\b(?:passt|perfekt|ideal|toll|super|wunderbar|geeignet|eignet sich|klassiker|lieblings\p{L}*)\b.*\b(?:für|zu|zum|zur|bei|beim)\b/iu;

/**
 * Überschrift erkennen: Markdown-Kopf bzw. ganz fett, „Stichwort:“ (optional mit Inhalt) oder das Stichwort allein
 * („Aufbewahrung & Meal Prep“). Sätze wie „Servieren mit Beeren.“ sind keine Überschrift.
 */
function headingOf(line: string, mdHead: boolean): { sec: Section; title: string; rest: string } | undefined {
  const t = line.trim();
  for (const [sec, re] of HEADS) {
    const m = t.match(re);
    if (!m) continue;
    const after = t.slice(m[0].length);
    // „Nährwerte laut Vorlage, pro ganzer Torte“: Bezug ohne Doppelpunkt, noch ohne Werte
    if (sec === 'nutrition' && !/:/.test(after) && !/\d+\s*(?:kcal|kj|g)\b/i.test(after) && t.split(/\s+/).length <= 12) return { sec, title: t, rest: '' };
    const colon = after.match(/^([^:.!?]{0,40}):\s*(.*)$/);
    if (colon) return { sec, title: t.slice(0, m[0].length + colon[1].length).trim(), rest: colon[2].trim() };
    if (mdHead || !after.trim() || /^\s*(?:\(.{0,40}\)|(?:&|und|\/|,)\s*[\p{L} -]{1,30}|(?:für|für den|für die|für das)\s+[\p{L}\d -]{1,30})\s*$/u.test(after)) return { sec, title: t, rest: '' };
  }
  return undefined;
}

const NUM = String.raw`(\d+(?:[.,]\d+)?)`;
/** Nährwertangaben aus Text lesen („430 kcal“, „Protein: 21 g“, „21 g Eiweiß“) */
export function parseNutritionText(text: string): Omit<TextNutrition, 'per'> | undefined {
  const t = text.replace(/\s+/g, ' ');
  // „4.530 kcal“: Tausenderpunkt; „9,8 g“: Dezimalkomma
  const num = (s?: string) => (s ? Number(/^\d{1,3}(?:\.\d{3})+(?:,\d+)?$/.test(s) ? s.replace(/\./g, '').replace(',', '.') : s.replace(',', '.')) : undefined);
  const grab = (word: string) => {
    const a = t.match(new RegExp(`(?:${word})\\s*(?:[:=]|ca\\.?|etwa|~)?\\s*(?:ca\\.?\\s*|~\\s*)?${NUM}\\s*g\\b`, 'i'));
    const b = t.match(new RegExp(`${NUM}\\s*g\\s*(?:${word})`, 'i'));
    return num(a?.[1] ?? b?.[1]);
  };
  const kcal = num(t.match(new RegExp(`${NUM}\\s*kcal`, 'i'))?.[1] ?? t.match(new RegExp(`(?:kalorien|energie|brennwert)\\s*[:=]?\\s*(?:ca\\.?\\s*|~\\s*)?${NUM}(?!\\s*(?:g|kj))`, 'i'))?.[1]);
  const out = { kcal, protein: grab('protein|eiweiß|eiweiss'), carbs: grab('kohlenhydrate|kohlenhydrat|kh|carbs'), fat: grab('fett|fat'), fiber: grab('ballaststoffe|fiber|fibre') };
  return Object.values(out).some((v) => v !== undefined) ? out : undefined;
}

/**
 * Eingefügten Text aufbereiten: Kern für die Zeilenanalyse und herausgelöste Zusatzinformationen.
 */
export function prepareRecipeText(input: string): PreparedText {
  const info: TextInfo = { alternatives: [], tips: [], claims: [], occasions: [], kinds: [], groups: [], times: {}, temps: [], yield: {}, nutritionSets: [] };
  // 1. Zeilen vereinheitlichen, Tabellen umwandeln
  const raw = input.replace(/\r/g, '').replace(/\u00a0/g, ' ').replace(/\\n/g, '\n').split('\n');
  const lines: { text: string; md: boolean; bullet: boolean; num?: number }[] = [];
  for (let i = 0; i < raw.length; i++) {
    if (isRow(raw[i]) && /^\s*\|/.test(raw[i])) {
      const block: string[] = [];
      while (i < raw.length && /^\s*\|/.test(raw[i])) block.push(raw[i++]);
      i--;
      for (const t of tableToLines(block)) {
        const n = t.match(/^(\d+)\.\s+(.*)$/);
        lines.push({ text: n ? n[2] : t, md: /^Nährwerte .*:$/.test(t), bullet: false, num: n ? Number(n[1]) : undefined });
      }
      continue;
    }
    let l = raw[i];
    if (/^\s*(?:-{3,}|\*{3,}|_{3,}|={3,})\s*$/.test(l)) {
      lines.push({ text: '', md: false, bullet: false });
      continue;
    }
    l = l.replace(/^\s*>\s?/, '');
    const md = /^\s*#{1,6}\s+/.test(l);
    l = l.replace(/^\s*#{1,6}\s+/, '').replace(/\s+#+\s*$/, '');
    const wholeBold = /^\s*(?:\*\*|__)[^*_]+(?:\*\*|__)\s*:?\s*$/.test(l);
    const bullet = /^\s*(?:[-*+•·▪◦‣–]|\[[ xX]\])\s+/.test(l) || /^\s*[-*+]\s*\[[ xX]\]\s+/.test(l);
    l = l.replace(/^\s*[-*+]\s*\[[ xX]\]\s+/, '').replace(/^\s*(?:[-*+•·▪◦‣–])\s+/, '');
    const nm = l.match(/^\s*(\d{1,2})[.)]\s+(.*)$/) ?? l.match(/^\s*(?:schritt|step)\s*(\d{1,2})\s*[:.)-]\s*(.*)$/i);
    l = stripInline(nm ? nm[2] : l).replace(EMOJI, '').replace(/\s{2,}/g, ' ').trim();
    lines.push({ text: l, md: md || wholeBold, bullet, num: nm ? Number(nm[1]) : undefined });
  }

  // 2. Abschnitte zuordnen
  const core: string[] = [];
  const bucket: Record<'storage' | 'mealprep' | 'alts' | 'tips' | 'pres' | 'occ' | 'diet' | 'desc', string[]> = { storage: [], mealprep: [], alts: [], tips: [], pres: [], occ: [], diet: [], desc: [] };
  const nutrSets: { per: TextNutrition['per']; lines: string[] }[] = [];
  const perOf = (title: string): TextNutrition['per'] => {
    const hd = title.toLowerCase();
    if (/gesamt|insgesamt|ganze[nrs]?\b|pro rezept|für das (?:ganze )?rezept|pro (?:torte|kuchen|form|backform|springform|blech|laib|brot)\b|komplett/.test(hd)) return 'recipe';
    if (/(?:pro|je|per) (?:stück|scheibe|riegel|muffin|keks|cookie|kugel|tortenstück|kuchenstück|teilchen|brownie)/.test(hd)) return 'piece';
    return 'serving';
  };
  let sec: Section = 'head';
  let stepNo = 0;
  let seenIng = false;
  let seenSteps = false;
  let titleDone = false;
  let group = '';
  const groupLines = new Map<string, Set<string>>();
  const allIng = new Set<string>();
  const pushStep = (t: string) => core.push(`${++stepNo}. ${t}`);
  const timeText: string[] = [];
  const setGroup = (name: string) => {
    group = name;
    if (!info.groups.some((g) => g.name === name)) info.groups.push({ name, lines: [] });
  };
  const startIng = () => {
    if (!seenIng) core.push('Zutaten:');
    seenIng = true;
    sec = 'ing';
  };
  const addTimes = (facts: ReturnType<typeof timeFact>) => {
    for (const f of facts) {
      const sum = f.mins.reduce((a, b) => a + b, 0);
      if (f.key === 'bake' && f.mins.length > 1) info.times.bakeParts = f.mins;
      if (f.key === 'cool') info.times.cool = sum;
      else info.times[f.key] = sum;
      if (f.approx) info.times.approx = true;
    }
  };
  const addYield = (y: TextYield) => {
    info.yield.form ??= y.form;
    info.yield.size ??= y.size;
    info.yield.pieces ??= y.pieces;
    info.yield.servings ??= y.servings;
  };
  // Hinweise ohne Dauer in den Zeitangaben: „Anschließend vollständig auskühlen lassen“, „über Nacht kühlen“
  const timeNote = (l: string) => {
    timeText.push(l);
    const d = durationsOf(l);
    const sum = d.length ? d.reduce((a, b) => a + b, 0) : undefined;
    if (/ausk(?:ü|ue)hl|abk(?:ü|ue)hl|erkalten/i.test(l)) info.times.cool = sum ?? info.times.cool ?? true;
    else if (/ruhen|kalt stellen|kühl stellen|durchziehen|über nacht|gehen lassen/i.test(l) && sum) info.times.rest = sum;
    else if (/über nacht/i.test(l)) bucket.tips.push(l);
  };

  for (let li = 0; li < lines.length; li++) {
    const { text: l, md, bullet, num } = lines[li];
    if (!l) continue;
    if (CHAT_CLOSER.test(l) || (/\?$/.test(l) && sec !== 'steps' && sec !== 'ing' && l.split(/\s+/).length > 3)) continue;
    if (!titleDone && !md && CHAT_PREFACE.test(l) && (l.split(/\s+/).length >= 5 || /:$/.test(l))) continue;
    if (FREE_LABEL.test(l)) continue;

    // Zeitangabe mit Bezeichnung („Zubereitung: ca. 50 Minuten“) – auch wenn das Stichwort wie eine Überschrift aussieht.
    // Mehrere Angaben je Zeile („Ergibt 4 Portionen · Zubereitungszeit 35 Minuten“) einzeln auswerten.
    if ((sec !== 'steps' || num === undefined) && sec !== 'ing' && sec !== 'nutrition') {
      const loose = sec !== 'steps';
      const parts = l.split(/\s+[|·•]\s+|\s*;\s*/);
      const facts = parts.map((p) => timeFact(p, loose));
      if (facts.some((f) => f.length) && !(sec === 'steps' && l.split(/\s+/).length > 12)) {
        facts.forEach((f) => addTimes(f));
        timeText.push(l);
        const rest = parts.filter((_, k) => !facts[k].length);
        if (!rest.length) continue;
        for (const p of rest) {
          const y = yieldOf(p);
          const k = p.match(KIND_LABEL_RE);
          if (k) kindsOf(k[1]);
          else if (y) addYield(y);
          else if (sec === 'head' && titleDone) core.push(p);
        }
        continue;
      }
    }

    // Gruppenüberschrift („Für den Knetteig“, „Zutaten für die Quarkfüllung“, „Füllung:“) – außerhalb der Zubereitung
    const next = lines.slice(li + 1).find((x) => x.text)?.text ?? '';
    // „Bowl:“ vor einer Mengenzeile: beliebiger kurzer Gruppenname
    const free = sec !== 'steps' && /^[\p{L}][\p{L} &/-]{1,30}:$/u.test(l) && l.split(/\s+/).length <= 4 && /^\s*[\d½¼¾]/.test(next) && !headingOf(l, md) && !FREE_LABEL.test(l);
    const gh = sec !== 'steps' || !num ? (groupHeading(l) ?? (free ? l.replace(/:$/, '').trim() : undefined)) : undefined;
    if (gh && sec !== 'steps' && (/^(?:(?:die\s+)?zutaten\s+)?für\s/i.test(l) || /:$/.test(l) || /^\s*[\d½¼¾]/.test(next))) {
      if (seenSteps && seenIng && sec !== 'ing') sec = 'ing';
      startIng();
      setGroup(gh);
      continue;
    }
    if (gh && sec === 'steps' && !num && /:$/.test(l)) continue; // Zwischenüberschrift in der Zubereitung („Teig:“)

    const h = headingOf(l, md);
    if (h) {
      // „Portionen: 2“, „Kategorie: Frühstück“: einzelne Angabe – der Abschnitt bleibt
      if ((h.sec === 'kinds' || h.sec === 'yield' || h.sec === 'times') && h.rest) {
        if (h.sec === 'kinds') kindsOf(h.rest);
        else if (h.sec === 'yield') addYield(yieldOf(/^\s*\d+\s*$/.test(h.rest) ? `${h.rest} ${/stück/i.test(h.title) ? 'Stück' : 'Portionen'}` : h.rest) ?? {});
        else timeNote(h.rest);
        continue;
      }
      sec = h.sec;
      if (sec === 'ing') {
        startIng();
        // „Zutaten (für 4 Personen)“ – Mengenangabe, keine Gruppe
        const rest = h.title.replace(/^(?:die\s+)?(?:zutaten(?:liste)?|ingredients|du brauchst|ihr braucht|das brauchst du|was du brauchst)\s*/i, '').replace(/^\(|\)$/g, '').trim();
        const y = yieldOf(rest);
        if (y) addYield(y);
        else if (/^für\s/i.test(rest)) setGroup(rest.replace(/^für/i, 'Für'));
        else setGroup('');
        if (h.rest) for (const x of h.rest.split(/\s*[,;]\s*(?=\d)/)) core.push(x);
        continue;
      }
      if (sec === 'steps') {
        seenSteps = true;
        if (core[core.length - 1] !== 'Zubereitung:') core.push('Zubereitung:');
        if (h.rest) pushStep(h.rest);
        continue;
      }
      if (sec === 'nutrition') {
        nutrSets.push({ per: perOf(h.title), lines: h.rest ? [h.rest] : [] });
        continue;
      }
      if (sec === 'kinds' || sec === 'yield' || sec === 'times') {
        if (h.rest) {
          if (sec === 'kinds') kindsOf(h.rest);
          else if (sec === 'yield') addYield(yieldOf(h.rest) ?? {});
          else timeNote(h.rest);
        }
        continue;
      }
      if (sec === 'shop' || sec === 'info') continue;
      if (h.rest) {
        if (sec === 'occ') info.occasions.push(h.rest);
        bucket[sec as keyof typeof bucket].push(h.rest);
      }
      continue;
    }

    // Beschriftete Angaben in beliebigen Abschnitten
    const kl = l.match(KIND_LABEL_RE);
    if (kl) {
      kindsOf(kl[1]);
      continue;
    }
    if (sec === 'kinds') {
      kindsOf(l);
      continue;
    }
    if (sec === 'yield') {
      const y = yieldOf(l);
      if (y) addYield(y);
      else bucket.tips.push(l);
      continue;
    }
    if (sec === 'times') {
      timeNote(l);
      continue;
    }
    const sl = l.match(SERV_LABEL);
    if (sl && sec !== 'steps') {
      const y = yieldOf(/^\s*\d+\s*$/.test(sl[1]) ? `${sl[1]} ${/stück/i.test(sl[0]) ? 'Stück' : 'Portionen'}` : sl[1]);
      if (y) {
        addYield(y);
        continue;
      }
    }

    if (sec === 'head' || sec === 'desc' || sec === 'info') {
      // Kopfbereich: Titel, Beschreibung, Eckdaten (Zeit, Portionen) – mehrere Angaben je Zeile trennen
      if (!titleDone) {
        let t = l.replace(/^(?:rezept|recipe)\s*:\s*/i, '');
        const claims = t.match(/\(([^)]*(?:glutenfrei|laktosefrei|vegan)[^)]*)\)/i);
        if (claims) {
          bucket.diet.push(claims[1]);
          t = t.replace(claims[0], '').trim();
        }
        info.title = t.replace(/[!.:]+$/, '').trim();
        core.push(info.title);
        titleDone = true;
        continue;
      }
      // Menge/Backform im Kopf: „1 Springform (26 cm), 12 Stücke“, „Ergibt 24 Muffins“
      const y = yieldOf(l);
      // „1 Stück“ allein unter einem Zutatennamen (Bring!-Kachel „Zucchini / 1 Stück“) ist eine Menge, keine Ausbeute
      const tileAmount = /^\d+(?:[.,]\d+)?\s*(?:stück|stk\.?)$/i.test(l) && core.length > 1;
      if (y && !tileAmount && (y.form || /^(?:ergibt|für|ca\.?\s*)?\s*\d+\s*(?:\p{L}+\s*)?(?:stücke?|stk|portionen|personen|muffins?|riegel|scheiben)\b/iu.test(l)) && l.split(/\s+/).length <= 10) {
        addYield(y);
        continue;
      }
      const parts = l.split(/\s+[·|•]\s+/);
      if (parts.length > 1 && parts.every((p) => p.split(/\s+/).length <= 5)) {
        for (const p of parts) {
          const py = yieldOf(p);
          if (py) addYield(py);
          else core.push(p);
        }
        continue;
      }
      const words = l.split(/\s+/).length;
      if (sec !== 'info' && words >= 6 && !/^\d/.test(l) && !/^(?:für|ergibt)\s+\d/i.test(l) && !/\d+\s*(?:min|minuten|std|stunden)\b/i.test(l)) {
        if (OCC_LINE.test(l)) info.occasions.push(l);
        bucket.desc.push(l);
        continue;
      }
      core.push(l);
      continue;
    }

    if (sec === 'ing') {
      // gleiche Zeile mehrfach in derselben Gruppe (Copy & Paste) nur einmal; nach der Zubereitung wiederholte Listen gar nicht
      const key = l.toLowerCase().replace(/\s+/g, ' ');
      const seen = groupLines.get(group) ?? new Set<string>();
      groupLines.set(group, seen);
      if (seen.has(key) || (seenSteps && allIng.has(key))) continue;
      seen.add(key);
      allIng.add(key);
      if (!info.groups.some((g) => g.name === group)) info.groups.push({ name: group, lines: [] });
      info.groups.find((g) => g.name === group)!.lines.push(l);
      core.push(l);
      continue;
    }
    if (sec === 'steps') {
      // nach der Zubereitung: „Tipp: …“, „Passt zu …“ – sonstige Information, kein Schritt
      if (/^(?:tipp|tip|hinweis|info|notiz|anmerkung)\s*[:!-]/i.test(l)) {
        bucket.tips.push(l.replace(/^(?:tipp|tip|hinweis|info|notiz|anmerkung)\s*[:!-]\s*/i, ''));
        continue;
      }
      const lab = l.match(/^(alternative[n]?|variante[n]?|aufbewahrung|haltbarkeit|lagerung|meal[\s-]?prep|serviervorschlag|anrichten|nährwerte?[^:]*)\s*:\s*(.*)$/i);
      if (lab) {
        const s = /^altern|^varian/i.test(lab[1]) ? 'alts' : /^meal/i.test(lab[1]) ? 'mealprep' : /^servier|^anricht/i.test(lab[1]) ? 'pres' : /^nährw/i.test(lab[1]) ? 'nutrition' : 'storage';
        if (s === 'nutrition') nutrSets.push({ per: perOf(lab[1]), lines: [lab[2]] });
        else bucket[s].push(lab[2]);
        continue;
      }
      if (OCC_LINE.test(l) && !num && l.split(/\s+/).length <= 14 && !/\d+\s*(?:g|ml|el|tl|min)/i.test(l)) {
        info.occasions.push(l);
        bucket.tips.push(l);
        continue;
      }
      if (num !== undefined || bullet) pushStep(l);
      else core.push(l);
      continue;
    }
    if (sec === 'nutrition') {
      // „Nährwerte pro Stück: …“ im Block selbst
      const inl = l.match(/^((?:pro|je|per|gesamt|insgesamt)\b[^:]{0,30}):\s*(.*)$/i);
      if (inl) nutrSets.push({ per: perOf(inl[1]), lines: [inl[2]] });
      else (nutrSets[nutrSets.length - 1] ?? (nutrSets[nutrSets.length] = { per: 'serving', lines: [] })).lines.push(l);
      continue;
    }
    if (sec === 'drop') continue;
    // „Perfekt für Geburtstage …“ nach Aufbewahrung o. Ä. gehört nicht zur Aufbewahrung, sondern ist ein Hinweis
    if (OCC_LINE.test(l) && sec !== 'occ' && sec !== 'alts' && l.split(/\s+/).length <= 14) {
      info.occasions.push(l);
      if (sec !== 'tips') {
        bucket.tips.push(l);
        continue;
      }
    } else if (OCC_LINE.test(l)) info.occasions.push(l);
    bucket[sec as keyof typeof bucket]?.push(l);
  }

  // 3. Zusatzinformationen auswerten
  const join = (xs: string[]) => xs.map((x) => x.trim()).filter(Boolean).join(' ').replace(/\s+/g, ' ').trim() || undefined;
  info.description = join(bucket.desc);
  info.storage = join(bucket.storage);
  info.mealPrep = join(bucket.mealprep);
  info.presentation = join(bucket.pres);
  info.alternatives = bucket.alts.map((x) => x.trim()).filter(Boolean);
  info.tips = bucket.tips.map((x) => x.trim()).filter(Boolean);
  info.occasions.push(...bucket.occ);
  for (const set of nutrSets) {
    const n = parseNutritionText(set.lines.join('\n'));
    if (n) info.nutritionSets.push({ ...n, per: set.per });
  }
  // für den Abgleich: Angabe pro Portion/Stück bevorzugt, sonst gesamt
  info.nutrition = info.nutritionSets.find((n) => n.per !== 'recipe') ?? info.nutritionSets[0];
  info.servings = info.yield.servings ?? info.yield.pieces;
  // Temperaturen aus Angaben und Zubereitung, Abkühlen auch aus den Schritten („vollständig auskühlen lassen“)
  const stepText = core.filter((x) => /^\d+\.\s/.test(x)).join('\n');
  // über Zeilenumbrüche hinweg („180 °C (Umluft“ / „160 °C)“)
  info.temps = tempsOf([...timeText, ...core].join(' '));
  if (info.times.cool === undefined && /(?:vollständig|komplett|ganz)\s+(?:\p{L}+\s+)?ausk(?:ü|ue)hlen|ausk(?:ü|ue)hlen lassen/iu.test(stepText)) info.times.cool = true;
  // Kennzeichnungen nur aus Titel-Klammer und Kennzeichnungsabschnitt – nicht aus Alternativen („vegane Variante“)
  const dietText = bucket.diet.join(' ');
  for (const [id, re] of DIET_WORD) if (re.test(dietText) && !/\bnicht\b|\bkein/i.test(dietText.match(new RegExp(`[^,;]*${re.source}[^,;]*`, 'i'))?.[0] ?? '')) info.claims.push(id);
  // reiner Fließtext ohne Überschriften: die Sätze sind das Rezept, keine Beschreibung
  if (!seenIng && !seenSteps && bucket.desc.length) {
    core.splice(info.title ? 1 : 0, 0, ...bucket.desc);
    info.description = undefined;
  }
  // nur eine Gruppe ohne Namen ⇒ keine Gruppen
  info.groups = info.groups.filter((g) => g.lines.length);
  if (info.groups.length === 1 && !info.groups[0].name) info.groups = [];
  return { core: core.join('\n'), info };

  function kindsOf(text: string) {
    for (const part of text.split(/\s*[,;/·|]\s*|\s+und\s+/)) {
      const k = KIND_WORD.find(([, re]) => re.test(part))?.[0];
      if (k && !info.kinds.includes(k)) info.kinds.push(k);
      else if (!k && part.trim()) info.occasions.push(part.trim());
    }
  }
}

export interface NutritionCheck {
  key: 'kcal' | 'protein' | 'carbs' | 'fat' | 'fiber';
  label: string;
  text: number;
  calc?: number;
  /** berechneter Wert ist nur ein Mindestwert (eine Zutat liefert diesen Wert nicht) */
  min?: boolean;
  /** eindeutige Abweichung über 20 % (bzw. 5 g / 50 kcal); bei Mindestwerten nur, wenn schon die Berechnung darüber liegt */
  off: boolean;
}

const N_LABEL: Record<NutritionCheck['key'], string> = { kcal: 'Energie', protein: 'Protein', carbs: 'Kohlenhydrate', fat: 'Fett', fiber: 'Ballaststoffe' };

/**
 * Nährwerte aus dem Text mit der Berechnung aus den Zutaten abgleichen (beide pro Portion).
 * Textwerte werden nie ungeprüft übernommen – nur angezeigt; fehlende Berechnung bleibt „unbekannt“.
 */
export function checkTextNutrition(n: TextNutrition, calcPerServing: Partial<Record<NutritionCheck['key'], number | undefined>>, servings: number, minKeys: string[] = []): NutritionCheck[] {
  const div = n.per === 'recipe' ? Math.max(1, servings) : 1;
  return (Object.keys(N_LABEL) as NutritionCheck['key'][])
    .filter((k) => n[k] !== undefined)
    .map((k) => {
      const text = Math.round((n[k]! / div) * 10) / 10;
      const calc = calcPerServing[k];
      const tol = Math.max(k === 'kcal' ? 50 : 5, text * 0.2);
      const min = minKeys.includes(k);
      const off = calc !== undefined && (min ? calc - text > tol : Math.abs(calc - text) > tol);
      return min ? { key: k, label: N_LABEL[k], text, calc, min, off } : { key: k, label: N_LABEL[k], text, calc, off };
    });
}
