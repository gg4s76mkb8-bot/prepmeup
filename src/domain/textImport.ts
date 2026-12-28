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
}

export interface PreparedText {
  /** schlichter Rezepttext für die Zeilenanalyse */
  core: string;
  info: TextInfo;
}

type Section = 'head' | 'ing' | 'steps' | 'nutrition' | 'storage' | 'mealprep' | 'alts' | 'tips' | 'pres' | 'occ' | 'diet' | 'desc' | 'shop' | 'info' | 'drop';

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
];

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
  const num = (s?: string) => (s ? Number(s.replace(',', '.')) : undefined);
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
  const info: TextInfo = { alternatives: [], tips: [], claims: [], occasions: [], kinds: [] };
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
  const bucket: Record<'nutrition' | 'storage' | 'mealprep' | 'alts' | 'tips' | 'pres' | 'occ' | 'diet' | 'desc', string[]> = { nutrition: [], storage: [], mealprep: [], alts: [], tips: [], pres: [], occ: [], diet: [], desc: [] };
  let sec: Section = 'head';
  let nutrPer: TextNutrition['per'] = 'serving';
  let stepNo = 0;
  let seenIng = false;
  let seenSteps = false;
  let titleDone = false;
  const ingSeen = new Set<string>();
  const pushStep = (t: string) => core.push(`${++stepNo}. ${t}`);

  for (const { text: l, md, bullet, num } of lines) {
    if (!l) continue;
    if (CHAT_CLOSER.test(l) || (/\?$/.test(l) && sec !== 'steps' && sec !== 'ing' && l.split(/\s+/).length > 3)) continue;
    if (!titleDone && !md && CHAT_PREFACE.test(l) && (l.split(/\s+/).length >= 5 || /:$/.test(l))) continue;
    if (FREE_LABEL.test(l)) continue;

    const h = headingOf(l, md);
    if (h) {
      sec = h.sec;
      if (sec === 'ing') {
        // zweite Zutatenliste nach der Zubereitung (Wiederholung/Zusammenfassung) nicht doppelt übernehmen
        if (seenIng && seenSteps) sec = 'drop';
        else {
          seenIng = true;
          core.push(`${h.title}:`);
          if (h.rest) core.push(h.rest);
        }
        continue;
      }
      if (sec === 'steps') {
        seenSteps = true;
        if (core[core.length - 1] !== 'Zubereitung:') core.push('Zubereitung:');
        if (h.rest) pushStep(h.rest);
        continue;
      }
      if (sec === 'nutrition') {
        const hd = h.title.toLowerCase();
        nutrPer = /gesamt|ganze[sn]? rezept|insgesamt|pro rezept/.test(hd) ? 'recipe' : /pro stück|je stück/.test(hd) ? 'piece' : 'serving';
        if (h.rest) bucket.nutrition.push(h.rest);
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
      for (const [k, re] of KIND_WORD) if (re.test(kl[1]) && !info.kinds.includes(k)) info.kinds.push(k);
      continue;
    }
    const sl = l.match(SERV_LABEL);
    if (sl && sec !== 'steps') {
      const n = sl[1].match(/(\d+)/);
      if (n && /^\s*\d+\s*(?:portionen?|personen?|stücke?|$)/i.test(sl[1])) {
        info.servings ??= Number(n[1]);
        core.push(`Für ${n[1]} ${/stück/i.test(sl[1]) ? 'Stück' : 'Portionen'}`);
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
      const parts = l.split(/\s+[·|•]\s+/);
      if (parts.length > 1 && parts.every((p) => p.split(/\s+/).length <= 5)) {
        core.push(...parts);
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
      // gleiche Zeile mehrfach (Copy & Paste) nur einmal
      const key = l.toLowerCase().replace(/\s+/g, ' ');
      if (ingSeen.has(key)) continue;
      ingSeen.add(key);
      // Unterüberschrift „Für den Teig:“ bleibt erhalten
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
        bucket[s].push(lab[2]);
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
  const nutr = parseNutritionText(bucket.nutrition.join('\n'));
  if (nutr) info.nutrition = { ...nutr, per: nutrPer };
  // Kennzeichnungen nur aus Titel-Klammer und Kennzeichnungsabschnitt – nicht aus Alternativen („vegane Variante“)
  const dietText = bucket.diet.join(' ');
  for (const [id, re] of DIET_WORD) if (re.test(dietText) && !/\bnicht\b|\bkein/i.test(dietText.match(new RegExp(`[^,;]*${re.source}[^,;]*`, 'i'))?.[0] ?? '')) info.claims.push(id);
  // reiner Fließtext ohne Überschriften: die Sätze sind das Rezept, keine Beschreibung
  if (!seenIng && !seenSteps && bucket.desc.length) {
    core.splice(info.title ? 1 : 0, 0, ...bucket.desc);
    info.description = undefined;
  }
  return { core: core.join('\n'), info };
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
