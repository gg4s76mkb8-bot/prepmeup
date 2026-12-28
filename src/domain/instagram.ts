import { matchFood } from './foods';
import { uid } from './dates';
import { Ingredient, Recipe, Slot, UNITS, Unit, UnitSize } from './types';
import { TO_TASTE, amountMissing, fmtAmount, parseAmount, parseRange } from './units';
import { OTHER_AMOUNT_RE } from './recipeText';
import { LineKind, guessLine, lineScore } from './lineKind';

const IG_RE = /https?:\/\/(?:www\.)?(?:instagram\.com|instagr\.am)\/(?:[A-Za-z0-9_.]+\/)?(p|reel|reels|tv)\/([A-Za-z0-9_-]+)[^\s]*/i;

/** Findet einen Instagram-Post- oder Reel-Link in beliebigem Text (z. B. aus dem Teilen-Menü). */
export function extractInstagramUrl(text: string): string | undefined {
  const m = text.match(IG_RE);
  if (!m) return undefined;
  const kind = m[1].toLowerCase() === 'reels' ? 'reel' : m[1].toLowerCase();
  return `https://www.instagram.com/${kind}/${m[2]}/`;
}

export const isInstagramUrl = (s: string) => !!extractInstagramUrl(s);

export interface DraftIngredient extends Ingredient {
  /** Hinweise, die in der Vorschau markiert werden */
  issues: string[];
  raw: string;
}

export interface RecipeDraft {
  title: string;
  titleFromSource: boolean;
  servings?: number;
  minutes?: number;
  ingredients: DraftIngredient[];
  steps: string[];
  sourceUrl?: string;
  /** Was aus der Quelle übernommen werden konnte */
  taken: string[];
  /** Was fehlt oder unklar ist */
  missing: string[];
  mealTypes: Slot[];
  tags: string[];
  /** Screenshot oder Foto aus dem Import (optional) */
  photoUri?: string;
  /** Rezeptarten (vom Import vorgeschlagen bzw. bestätigt) */
  kinds?: import('./classify').RecipeKind[];
  /** Genussmomente (vom Import vorgeschlagen bzw. bestätigt) */
  moments?: import('./moments').Moments;
  /** im Import geprüfte Merkmale */
  catOverrides?: Partial<Record<import('./classify').CatId, boolean>>;
  /** Herkunft für die Importinfo */
  from?: 'instagram' | 'web' | 'pinterest' | 'text';
  site?: string;
  /** nicht eindeutig zuordenbare Zeilen – „Zuordnung prüfen“ (Zutat, Schritt, Information oder entfernen) */
  unclear?: UnclearLine[];
  /** sonstige Rezeptinformationen (Tipps, Hinweise) */
  notes?: string[];
}

export interface UnclearLine {
  id: string;
  /** vollständiger Originaltext */
  text: string;
  /** wahrscheinlichste Zuordnung */
  guess: LineKind;
}

const UNIT_WORDS: [RegExp, Unit][] = [
  [/^(kg|kilo(gramm)?)$/i, 'kg'],
  [/^(g|gr|gramm)$/i, 'g'],
  [/^(ml|milliliter)$/i, 'ml'],
  [/^(l|liter)$/i, 'l'],
  [/^(el|essl(ö|oe)ffel|tbsp|tablespoons?)$/i, 'EL'],
  [/^(tl|teel(ö|oe)ffel|tsp|teaspoons?)$/i, 'TL'],
  [/^(prise|prisen|pinch)$/i, 'Prise'],
  [/^(msp|messerspitzen?)$/i, 'Messerspitze'],
  [/^(tropfen|drops?)$/i, 'Tropfen'],
  [/^(schuss|spritzer|splash)$/i, 'Schuss'],
  [/^(p(ä|ae)ckchen|pck|pk|pkt|tütchen|beutel)$/i, 'Päckchen'],
  [/^(packung|packungen|pack|packs?|pckg|pkg)$/i, 'Packung'],
  [/^(becher)$/i, 'Becher'],
  [/^(dose|dosen|can|cans)$/i, 'Dose'],
  [/^(glas|gl(ä|ae)ser|jars?)$/i, 'Glas'],
  [/^(handvoll|hand|handful)$/i, 'Handvoll'],
  [/^(bund|bunch)$/i, 'Bund'],
  [/^(zweige?|zweiglein|sprigs?)$/i, 'Zweig'],
  [/^(blatt|bl(ä|ae)tter|leaf|leaves)$/i, 'Blatt'],
  [/^(scheiben?|slices?)$/i, 'Scheibe'],
  [/^(zehen?|cloves?)$/i, 'Zehe'],
  [/^(stk\.?|stück|st\.?|pcs)$/i, 'Stück'],
  [/^(cups?|tassen?)$/i, 'ml'],
];
const CUP_ML = 240;

/** Zahlwörter am Zeilenanfang („eine Prise Salz“, „½ Päckchen“) in Ziffern übersetzen. */
const WORD_START = /^(eine[nmr]?|ein|zwei|drei|vier|fünf|halbe[nr]?|halb)\s+/i;
const WORD_VALUE: Record<string, string> = { ein: '1', eine: '1', einen: '1', einem: '1', einer: '1', zwei: '2', drei: '3', vier: '4', fünf: '5', halb: '½', halbe: '½', halben: '½', halber: '½' };

function parseNumber(s: string): number | undefined {
  return parseAmount(s);
}

const NUM = String.raw`(\d+\s*[½¼¾⅓⅔]|\d+\s+\d+\s*\/\s*\d+|\d+\s*\/\s*\d+|\d+(?:[.,]\d+)?\s*(?:[-–]|bis)\s*\d+(?:[.,]\d+)?|\d+(?:[.,]\d+)?|[½¼¾⅓⅔])`;
const LINE_RE = new RegExp(`^${NUM}\\s*([A-Za-zäöüÄÖÜß.]+)?\\.?\\s+(.+)$`);
const NUM_UNIT_GLUED = new RegExp(`^${NUM}(g|kg|ml|l|el|tl)\\b\\.?\\s*(.+)$`, 'i');

/** „nach Gefühl“, „nach Geschmack“, „nach Belieben“, „to taste“ – bewusst ohne Menge */
const TO_TASTE_WORDS = 'nach gef(?:ü|ue)hl|nach geschmack|nach belieben|to taste';
const TO_TASTE_RE = new RegExp(`(?:^|[\\s,(–—-])(?:${TO_TASTE_WORDS})\\b`, 'i');

const isUnitWord = (w: string) => UNIT_WORDS.some(([re]) => re.test(w.replace(/\.$/, '')));

/**
 * Fehlende Leerzeichen zwischen Menge, Einheit und Zutat ergänzen (häufig nach der Texterkennung):
 * „1Ei“ ⇒ „1 Ei“, „200gFeta“ ⇒ „200 g Feta“, „2EL Olivenöl“ ⇒ „2 EL Olivenöl“, „3ZehenKnoblauch“ ⇒ „3 Zehen Knoblauch“,
 * „Feta200g“ ⇒ „Feta 200g“. Wörter werden nur an einer Einheit getrennt – Zutatennamen bleiben unverändert.
 */
export function unglue(line: string): string {
  let s = line.replace(new RegExp(`^(\\s*[-–•*·]?\\s*)${NUM}(?=[A-Za-zÄÖÜäöüß])`), (_m, pre: string, num: string) => `${pre}${num} `);
  const m = s.match(new RegExp(`^(\\s*[-–•*·]?\\s*${NUM}\\s+)(\\S+)(.*)$`));
  if (m) {
    const [, head, , word, tail] = m;
    // Einheit direkt am Namen: „gFeta“, „ZehenKnoblauch“, „ELOlivenöl“
    for (let i = 1; i < word.length - 1; i++) {
      const a = word.slice(0, i);
      const b = word.slice(i);
      if (/^[A-ZÄÖÜ][a-zäöüß]/.test(b) && isUnitWord(a)) {
        s = `${head}${a} ${b}${tail}`;
        break;
      }
    }
  }
  // Menge am Ende ohne Leerzeichen: „Feta200g“
  s = s.replace(new RegExp(`([a-zäöüß])(${NUM}\\s*(?:g|kg|ml|l|el|tl|stück|stk)?\\.?)$`, 'i'), '$1 $2');
  return s;
}

const clean = (s: string) =>
  s
    .replace(/^[\s\-–•*·▪️✔️✅➡️👉🔸🔹⭐️]+/u, '')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '')
    .trim();

const QUAL_WORD = String.raw`(gestrichene[rns]?|gehäufte[rns]?|gestr\.|geh\.|knappe[rns]?|knapp|gute[rns]?|große[rns]?|kleine[rns]?|starke[rns]?|leicht gehäufte[rns]?)`;
const QUAL_RE = new RegExp(`^${NUM}\\s+${QUAL_WORD}\\s+(?=(?:EL|TL|Essl(?:ö|oe)ffel|Teel(?:ö|oe)ffel|Tassen?|Prisen?|Msp\\.?|Messerspitzen?|Handvoll|Becher|Dosen?|Päckchen|Pck\\.?|Gl(?:a|ä)s(?:er)?|Bund|Stück)\\b)`, 'i');
const qualBase = (w: string) => {
  const x = w.toLowerCase().replace(/^gestr\.$/, 'gestrichen').replace(/^geh\.$/, 'gehäuft');
  return x.replace(/(gestrichen|gehäuft|knapp|gut|groß|klein|stark)e[rns]?$/, '$1');
};
/** Klammerzusätze, die zum Namen gehören (bestimmen Lebensmittel bzw. Kennzeichnung) */
const KEEP_IN_NAME = /glutenfrei|laktosefrei|lactosefrei|vegan|vegetarisch|veggie|pflanzlich|gewürz|ohne\s+zucker|zuckerfrei|nach (?:gef(?:ü|ue)hl|geschmack|belieben)/i;
const PACK_UNITS: Unit[] = ['Dose', 'Glas', 'Packung', 'Päckchen', 'Becher'];

/** Wandelt eine Zutatenzeile in eine Zutat um – ohne Mengen zu erfinden. */
export function parseIngredientLine(line: string): DraftIngredient {
  const issues: string[] = [];
  // abweichende Menge aus der zweiten Quelle (Bring!-Zutatenübersicht) ⇒ gezielter Prüfhinweis statt Addition
  const other = line.match(OTHER_AMOUNT_RE);
  const raw = unglue(clean(line.replace(OTHER_AMOUNT_RE, ''))).replace(WORD_START, (w, x: string) => `${WORD_VALUE[x.toLowerCase()] ?? x} `);
  // Zusatz zur Einheit („1 gestrichener TL Backpulver“, „2 gehäufte EL Mehl“) – bleibt als Hinweis erhalten
  const notes: string[] = [];
  const qual = raw.match(QUAL_RE);
  const line0 = qual ? raw.replace(QUAL_RE, (_m, n: string) => `${n} `) : raw;
  if (qual) notes.push(qualBase(qual[2]));
  let rangeMin: number | undefined;
  let amount: number | undefined;
  let unit: Unit = 'Stück';
  let name = line0;
  const m = line0.match(NUM_UNIT_GLUED) ?? line0.match(LINE_RE);
  if (m) {
    const range = parseRange(m[1]);
    const n = range ? range.amount : parseNumber(m[1]);
    rangeMin = range?.rangeMin;
    const unitWord = m[2];
    const rest = m[3];
    const mapped = unitWord ? UNIT_WORDS.find(([re]) => re.test(unitWord.replace(/\.$/, ''))) : undefined;
    if (mapped) {
      unit = mapped[1];
      name = rest;
      if (/^(cups?|tassen?)$/i.test(unitWord)) {
        if (n !== undefined) amount = n * CUP_ML;
        issues.push('Tassen in ml umgerechnet – bitte prüfen');
      } else amount = n;
    } else {
      // Zahl ohne Einheit: „2 Eier“
      amount = n;
      unit = 'Stück';
      name = unitWord ? `${unitWord} ${rest}` : rest;
    }
    if (n === undefined) issues.push('Mengenangabe unklar (z. B. Spanne) – bitte ergänzen');
  } else {
    // Zahl am Ende: „Haferflocken 50g“
    const tail = line0.match(new RegExp(`^(.+?)[:\\s]+${NUM}\\s*(g|kg|ml|l|el|tl|stück|stk)?\\.?$`, 'i'));
    if (tail) {
      name = tail[1];
      const range = parseRange(tail[2]);
      amount = range ? range.amount : parseNumber(tail[2]);
      rangeMin = range?.rangeMin;
      const mapped = tail[3] ? UNIT_WORDS.find(([re]) => re.test(tail[3])) : undefined;
      unit = mapped ? mapped[1] : 'Stück';
      if (amount === undefined) issues.push('Mengenangabe unklar – bitte ergänzen');
    } else if (TO_TASTE_RE.test(raw)) {
      // bewusst ohne Menge: „Salz nach Geschmack“, „Olivenöl – nach Gefühl“
      unit = TO_TASTE;
      name = raw.replace(new RegExp(`\\s*[,–—-]?\\s*\\(?(?:${TO_TASTE_WORDS})\\)?.*$`, 'i'), '');
    } else if (/^(?:etwas|ein wenig|ein bisschen|wenig)\s+\p{L}/iu.test(raw)) {
      // „etwas Puderzucker“: bewusst ohne Zahl – wie „nach Gefühl“, die Zutat heißt „Puderzucker“
      unit = TO_TASTE;
      name = raw.replace(/^(?:etwas|ein wenig|ein bisschen|wenig)\s+/i, '');
    } else if (/etwas|optional/i.test(raw)) {
      issues.push('Keine feste Menge („nach Belieben“)');
    } else {
      issues.push('Menge fehlt');
    }
  }
  name = name.replace(/^(von|of)\s+/i, '').replace(/[,;]\s*$/, '').trim();
  // Einheit im zusammengesetzten Wort: „2 Knoblauchzehen“ ⇒ 2 Zehen Knoblauch, „3 Toastscheiben“ ⇒ 3 Scheiben Toast
  const compound = unit === 'Stück' && amount !== undefined ? name.match(/^(\p{Lu}\p{Ll}{2,}?)(zehen?|scheiben?)\b(.*)$/u) : null;
  if (compound) {
    const stem = [compound[1], compound[1].replace(/(?:en|n|s)$/, ''), compound[1].replace(/s$/, '')].find((x) => x.length >= 3 && matchFood(x));
    if (stem) {
      unit = /^zehe/.test(compound[2]) ? 'Zehe' : 'Scheibe';
      name = `${stem}${compound[3]}`;
    }
  }
  // Zusatz in Klammern („Ei (Größe M)“, „Mandarinen (285 g Abtropfgewicht)“) ⇒ Hinweis, nicht Teil des Namens.
  // Kennzeichnungen („Nudeln (glutenfrei)“) und „(Gewürz)“ bleiben im Namen – sie bestimmen Lebensmittel und Merkmale.
  let unitSize: UnitSize | undefined;
  const par = name.match(/^(.*?\S)\s*\(([^()]{1,60})\)\s*(.*)$/);
  if (par && !KEEP_IN_NAME.test(par[2])) {
    name = `${par[1]} ${par[3]}`.trim().replace(/[,;]\s*$/, '');
    notes.push(par[2].trim());
    // Gebindegröße aus dem Hinweis: „1 Dose (285 g Abtropfgewicht)“ ⇒ 1 Dose = 285 g
    const size = par[2].match(/(\d+(?:[.,]\d+)?)\s*(g|ml)\b/i);
    if (size && PACK_UNITS.includes(unit)) unitSize = { amount: Number(size[1].replace(',', '.')), unit: size[2].toLowerCase() as 'g' | 'ml' };
  }
  // „1 Dose Mandarinen“: Konserve statt frischer Früchte, wenn es sie in der Tabelle gibt
  const canned = unit === 'Dose' ? matchFood(`${name} Dose`) : undefined;
  const food = canned && /dose/i.test(`${canned.id} ${canned.name}`) ? canned : matchFood(name);
  if (!food) issues.push('Keine Nährwerte gefunden – bitte zuordnen oder korrigieren');
  if (other) issues.push(`Unterschiedliche Mengen erkannt: ${fmtAmount(amount, unit, rangeMin)} oder ${other[1].trim()} – bitte prüfen`);
  const note = notes.join(', ') || undefined;
  return { id: uid('i'), name: name.charAt(0).toUpperCase() + name.slice(1), amount, unit, ...(rangeMin ? { rangeMin } : {}), ...(note ? { note } : {}), ...(unitSize ? { unitSize } : {}), foodId: food?.id, issues, raw };
}

const ING_HEAD = /^(zutaten|zutate\w*|ingredients|du brauchst|ihr braucht|für den teig|für das topping|für die sauce|einkaufsliste|das hast du (?:vermutlich|wahrscheinlich|\p{L}{5,12})(?: schon)?(?: zu ?hause)?)\b/iu;
const STEP_HEAD = /^(zubereitung|anleitung|so geht'?s|so gehts|instructions|method|directions|schritte|steps|und so geht'?s)\b/i;

const looksLikeIngredient = (l: string) =>
  new RegExp(`^${NUM}\\s*(g|kg|ml|l|el|tl|stk|stück|prise|bund|zehen?|dosen?|cups?|tassen?)?\\b`, 'i').test(l) && l.length < 90;

/** Überführt eine Caption oder ein Transkript in einen Rezeptentwurf. */
export function parseCaption(text: string, sourceUrl?: string): RecipeDraft {
  const lines = text
    .replace(/\r/g, '')
    // „Rezept für 4 Taschen —— Zubereitung: Den …“: Überschrift mitten in der Zeile → neue Zeile
    .replace(/\s*(?:[—–-]{1,3}\s*)?\b(Zubereitung|Anleitung|Zutaten)\s*:\s*/gi, (m, h: string, off: number, all: string) => (off === 0 || all[off - 1] === '\n' ? m : `\n${h}:\n`))
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const ingredients: DraftIngredient[] = [];
  const steps: string[] = [];
  const unclear: UnclearLine[] = [];
  const notes: string[] = [];
  let prev: LineKind | undefined;
  let title = '';
  let mode: 'intro' | 'ing' | 'steps' | 'skip' = 'intro';
  let servings: number | undefined;
  let minutes: number | undefined;
  // umbrochener Fließtext (Screenshot, kopierte Beschreibung): Zeile setzt den vorigen Satz fort
  const addStep = (l: string) => {
    const prev = steps[steps.length - 1];
    if (prev && !/[.!?:)]$/.test(prev) && !/^[-•*–]/.test(l)) steps[steps.length - 1] = `${prev} ${l}`.replace(/(\p{L})- (\p{Ll})/gu, '$1$2');
    else steps.push(l.replace(/^[-•*–]\s*/, ''));
  };

  for (const rawLine of lines) {
    const line = unglue(clean(rawLine));
    if (!line) continue;
    if (/^#/.test(line) || /^(#\w+\s*)+$/.test(line)) continue; // Hashtag-Zeilen
    const sv =
      line.match(/(?:für|for|ergibt|makes|serves)\s+(\d+)\s*(portionen|personen|servings|portions|stück)/i) ??
      line.match(/(\d+)\s*(portionen|servings)/i) ??
      line.match(/^rezept (?:für|ergibt)\s+(\d+)\s+\p{L}+/iu);
    if (sv && servings === undefined) servings = Number(sv[1]);
    // reine Portionszeile („4 Portionen“, „Zutaten für 4 Personen“) ist keine Zutat
    if (sv && (/^[-−–]?\s*(?:zutaten\s+)?(?:für\s+)?\d+\s*(portionen|portion|personen|person|servings)\s*[+:]?$/i.test(line) || /^(?:zutaten\s+)?(?:für|ergibt)\s+\d+\s*stücke?\s*:?$/i.test(line))) {
      if (/^zutaten/i.test(line)) mode = 'ing';
      continue;
    }
    const tm = line.match(/(\d+)\s*(min|minuten|minutes)\b/i);
    if (tm && minutes === undefined && mode !== 'steps') minutes = Number(tm[1]);
    // reine Zeitangabe („30 Min.“, „Zubereitungszeit: 45 Minuten“) ist weder Zutat noch Schritt
    if (/^(?:(?:zubereitungs|arbeits|gesamt|koch|back)?zeit\s*:?\s*)?(?:ca\.?\s*)?\d+\s*(?:min|minuten|minutes|std|stunden?|h)\.?$/i.test(line)) continue;
    if (ING_HEAD.test(line)) {
      mode = 'ing';
      const after = line.replace(ING_HEAD, '').replace(/^[^A-Za-z0-9äöüÄÖÜ½¼¾]*(\(.*?\))?[:\s]*/, '').trim();
      if (after && looksLikeIngredient(after)) ingredients.push(parseIngredientLine(after));
      continue;
    }
    // Nährwertangaben am Ende einer Beschreibung sind weder Schritt noch Zutat
    const nw = line.search(/\bnährwerte?\b|\bnährwertangaben\b|\bnutrition\b/i);
    if (nw >= 0 && mode !== 'ing') {
      const before = line.slice(0, nw).trim();
      if (mode === 'steps' && before.length > 3) addStep(before);
      mode = 'skip';
      continue;
    }
    if (mode === 'skip' && !ING_HEAD.test(line) && !STEP_HEAD.test(line)) continue;
    if (STEP_HEAD.test(line)) {
      mode = 'steps';
      const after = line.replace(STEP_HEAD, '').replace(/^[:\s]+/, '').trim();
      if (after.length > 3) steps.push(after);
      continue;
    }
    // sonstige Rezeptinformation („Tipp: …“) – weder Zutat noch Schritt
    if (/^(tipp|tip|hinweis|info|notiz|anmerkung)\b\s*[:!-]/i.test(line)) {
      notes.push(line);
      continue;
    }
    const numbered = line.match(/^(\d+)[.)]\s+(.+)$/);
    const ingLike = looksLikeIngredient(line);
    // kontextbezogene Einschätzung: Satzbau, Tätigkeitswörter, Länge, Menge, Lebensmittel, Abschnitt, vorige Zeile
    const g = guessLine(line, { section: mode === 'ing' ? 'ing' : mode === 'steps' ? 'steps' : 'intro', prev });
    const lastStep = steps[steps.length - 1];
    if (mode === 'steps') {
      // umbrochener Satz geht immer weiter; eindeutige Zutatenzeile (mit Menge) bleibt Zutat
      if (lastStep && !/[.!?:)]$/.test(lastStep) && !numbered && !/^[-•*–]/.test(rawLine.trim()) && /^\p{Ll}/u.test(line)) addStep(line);
      else if (!numbered && ingLike && g.kind === 'ingredient' && !g.unsure) {
        ingredients.push(parseIngredientLine(line));
        prev = 'ingredient';
      } else {
        if (numbered) steps.push(numbered[2]);
        else addStep(line);
        prev = 'step';
      }
      continue;
    }
    if (numbered && !looksLikeIngredient(numbered[2]) && (numbered[2].length > 25 || lineScore(numbered[2]) > 1)) {
      mode = 'steps';
      steps.push(numbered[2]);
      prev = 'step';
      continue;
    }
    if (mode === 'ing' || ingLike) {
      if (mode !== 'ing' && g.kind === 'step' && !g.unsure && lineScore(line) >= 4) {
        mode = 'steps';
        steps.push(line);
        prev = 'step';
        continue;
      }
      if (mode !== 'ing' && !ingLike) continue;
      if (g.kind === 'step' && !g.unsure) {
        // Handlungssatz im Zutatenbereich (OCR ohne Überschrift „Zubereitung“): ab hier Zubereitung
        if (lineScore(line) >= 4) mode = 'steps';
        steps.push(line);
        prev = 'step';
        continue;
      }
      if (g.unsure) {
        unclear.push({ id: uid('u'), text: line, guess: g.kind });
        continue;
      }
      mode = 'ing';
      ingredients.push(parseIngredientLine(line));
      prev = 'ingredient';
      continue;
    }
    if (!title && line.length <= 80 && !/^https?:/.test(line)) title = line.replace(/[!.:]+$/, '');
  }

  // langer Absatz → einzelne Schritte (Satz für Satz)
  const split = steps.flatMap((st) => (st.length > 220 ? st.split(/(?<=[.!?])\s+(?=[A-ZÄÖÜ])/).map((x) => x.trim()).filter((x) => x.length > 2) : [st]));
  steps.splice(0, steps.length, ...split.filter((x) => !(/^fertig\b/i.test(x) && x.length < 16)));

  const taken: string[] = [];
  const missing: string[] = [];
  if (title) taken.push('Titel');
  else missing.push('Titel');
  if (ingredients.length) taken.push(`${ingredients.length} Zutaten`);
  else missing.push('Zutaten');
  const noAmount = ingredients.filter(amountMissing).length;
  if (noAmount) missing.push(`Mengen bei ${noAmount} Zutat${noAmount > 1 ? 'en' : ''}`);
  if (steps.length) taken.push(`${steps.length} Zubereitungsschritte`);
  else missing.push('Zubereitungsschritte');
  if (servings) taken.push('Portionen');
  else missing.push('Portionszahl');
  if (minutes) taken.push('Zeitaufwand');
  if (sourceUrl) taken.push('Quellenlink');

  return {
    title,
    titleFromSource: !!title,
    servings,
    minutes,
    ingredients,
    steps,
    sourceUrl,
    taken,
    missing,
    mealTypes: [],
    tags: [],
    unclear: unclear.length ? unclear : undefined,
    notes: notes.length ? notes : undefined,
  };
}

/** Entwurf → Rezept. Fehlende Portionen werden bewusst nicht geraten, sondern müssen bestätigt werden. */
export function draftToRecipe(d: RecipeDraft, servings: number, now = Date.now()): Recipe {
  return {
    id: uid('r'),
    title: d.title.trim() || 'Rezept aus Instagram',
    servings,
    ingredients: d.ingredients.map(({ issues: _i, raw: _r, ...rest }) => rest),
    steps: d.steps,
    minutes: d.minutes,
    category: 'Sonstiges',
    mealTypes: d.mealTypes,
    tags: d.tags,
    favorite: false,
    sourceUrl: d.sourceUrl,
    isIdea: d.ingredients.length === 0 && d.steps.length === 0,
    importInfo: { from: 'instagram', taken: d.taken, missing: d.missing },
    createdAt: now,
    updatedAt: now,
  };
}

export function ideaFromLink(url: string, title?: string, now = Date.now()): Recipe {
  return {
    id: uid('r'),
    title: title?.trim() || 'Rezeptidee aus Instagram',
    servings: 1,
    ingredients: [],
    steps: [],
    category: 'Sonstiges',
    mealTypes: [],
    tags: [],
    favorite: false,
    sourceUrl: url,
    isIdea: true,
    importInfo: { from: 'instagram', taken: ['Quellenlink'], missing: ['Titel', 'Zutaten', 'Mengen', 'Zubereitungsschritte', 'Portionszahl'] },
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * Optionaler, zulässiger Plattformzugriff über die Meta-oEmbed-API.
 * Funktioniert nur mit einem eigenen, von Meta freigegebenen App-Token
 * (EXPO_PUBLIC_IG_OEMBED_TOKEN). Ohne Token wird nichts abgerufen.
 */
export async function fetchInstagramOEmbed(url: string, token?: string): Promise<{ title?: string; author?: string } | undefined> {
  if (!token) return undefined;
  try {
    const res = await fetch(
      `https://graph.facebook.com/v21.0/instagram_oembed?url=${encodeURIComponent(url)}&access_token=${encodeURIComponent(token)}&omitscript=true`,
    );
    if (!res.ok) return undefined;
    const j = await res.json();
    return { title: typeof j.title === 'string' ? j.title : undefined, author: typeof j.author_name === 'string' ? j.author_name : undefined };
  } catch {
    return undefined;
  }
}

export const unitOptions = UNITS;
