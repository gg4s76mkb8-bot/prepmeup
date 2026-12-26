/**
 * Kontextbezogene Zuordnung einer Textzeile (Bring!-Screenshots, kopierter Text, Bildunterschriften):
 * Zutat oder Zubereitungsschritt – nicht nur anhand starrer Schlüsselwörter, sondern aus mehreren Signalen
 * (Satzbau, Tätigkeitswörter, Länge, Satzzeichen, Mengenangabe, bekanntes Lebensmittel, Abschnitt, Nachbarzeilen).
 *
 * Eine Mengenangabe allein macht aus einem Handlungssatz keine Zutat („2 EL Olivenöl in einer Pfanne erhitzen.“),
 * und eine kurze Zutatenbeschreibung („1 Zwiebel, fein gewürfelt“) wird nicht zum Schritt.
 */
import { matchFood } from './foods';

export type LineKind = 'ingredient' | 'step';
export interface LineGuess {
  kind: LineKind;
  /** nicht eindeutig – in der Prüfansicht „Zuordnung prüfen“ */
  unsure: boolean;
  /** Abstand der Bewertung (für Tests und Feinabstimmung) */
  score: number;
}

const NUM_START = /^(?:ca\.?\s*)?(?:\d+(?:[.,/]\d+)?|[½¼¾⅓⅔])\s*(?:-\s*\d+\s*)?/;
const UNIT_START = new RegExp(
  `${NUM_START.source}(?:g|kg|gr|gramm|ml|l|liter|el|tl|essl\\w*|teel\\w*|prise[n]?|pck\\.?|päckchen|packung(?:en)?|dose[n]?|becher|bund|zehe[n]?|stück|stk\\.?|scheibe[n]?|handvoll|tasse[n]?|cups?|msp\\.?|messerspitze|glas|gläser|schuss|tropfen|zweig(?:e)?|blatt|blätter)?\\b`,
  'i',
);

/**
 * Tätigkeitswörter der Zubereitung (Stämme). Erkannt werden Infinitiv („würfeln“), Imperativ („würfle“, „gib“),
 * 2./3. Person („würfelst“, „würfelt“) – nicht aber das Partizip als Zutatenbeschreibung („fein gewürfelt“).
 */
const VERB_STEMS = [
  'schneid', 'würfel', 'würfl', 'hack', 'reib', 'raspel', 'schäl', 'putz', 'wasch', 'halbier', 'viertel', 'zerkleiner', 'zupf', 'press',
  'vermeng', 'vermisch', 'misch', 'verrühr', 'rühr', 'unterheb', 'heb', 'verquirl', 'quirl', 'schlag', 'knet', 'verknet', 'püri', 'mix', 'pürier',
  'brat', 'anbrat', 'brät', 'koch', 'back', 'gar', 'dünst', 'andünst', 'schmor', 'köchel', 'frittier', 'röst', 'anröst', 'grill', 'blanchier',
  'erhitz', 'erwärm', 'aufkoch', 'schmelz', 'karamellisier', 'reduzier', 'einkoch', 'ablösch', 'lösch',
  'form', 'roll', 'ausroll', 'streich', 'bestreich', 'füll', 'befüll', 'leg', 'belag', 'verteil', 'streu', 'bestreu', 'garnier', 'dekorier',
  'geb', 'hinzufüg', 'zugeb', 'dazugeb', 'unterrühr', 'einrühr', 'abschmeck', 'würz',
  'servier', 'anricht', 'abtropf', 'abgieß', 'abseih', 'abkühl', 'kühl', 'ruh', 'zieh', 'quell', 'einweich', 'stell', 'lass', 'vorheiz', 'heiz',
  'wend', 'dreh', 'schwenk', 'brutzel', 'brutzl', 'nehm', 'entfern', 'teil', 'aufteil', 'portionier', 'trockne', 'tupf', 'weich',
];
const PREFIX = '(?:an|ab|auf|aus|ein|unter|zu|dazu|hinzu|vor|nach|mit|durch|um|zer|ver|über|darüber)?';
const VERB_RE = new RegExp(`(?:^|[\\s,(])(?:${PREFIX}(?:${VERB_STEMS.join('|')})(?:e|en|n|st|t|le|el|ln|rn)|gib|nimm|lass|stell|leg|heiz)(?=$|[\\s,.;:!)])`, 'iu');
/** Infinitiv am Satzende – typisch für Rezeptanweisungen („Zwiebel würfeln“, „Backofen vorheizen“) */
const VERB_END_RE = new RegExp(`^${PREFIX}(?:${VERB_STEMS.join('|')})(?:en|n|ln|rn)$|^(?:salzen|pfeffern|würzen|bröseln|darüberbröseln)$`, 'iu');
const DESCRIPTOR_RE = /,\s*(?:(?:sehr\s+)?(?:fein|grob|klein|frisch|gut|in\s+\p{L}+)\s+)?(?:ge\p{L}+t|gewürfelt|gehackt|gerieben|geschält|halbiert|zerkleinert|gepresst|geschnitten|gekocht|abgetropft|zimmerwarm|weich|kalt|optional|nach\s+(?:belieben|geschmack|gefühl))\b/iu;
const STEP_START = /^(?:die|der|das|den|dem|alle|alles|aus|in|im|ins|mit|zum|zur|dann|danach|anschließend|nun|jetzt|zuerst|zunächst|zum\s+schluss|zuletzt|am\s+ende|bei|auf|für\s+\d+\s*min|währenddessen|inzwischen|sobald|wenn|nach|vor|ca\.?\s*\d+\s*min|backofen|ofen|pfanne|topf|schüssel|öl\s+in)\b/iu;
const KITCHEN_RE = /\b(?:pfanne|schüssel|topf|ofen|backofen|blech|backblech|form|auflaufform|mixer|minuten?|min\.|std\.?|stunden?|grad|°c|°|hitze|flamme|seiten|goldbraun|knusprig|bissfest|weich\s+(?:kochen|garen)|masse|teig)\b/iu;
const TO_TASTE_RE = /nach\s+(?:belieben|geschmack|gefühl)|to taste|zum\s+(?:bestreuen|garnieren|anbraten|braten)/i;

const words = (s: string) => s.split(/\s+/).filter(Boolean);

/** Bewertet eine einzelne Zeile ohne Kontext: > 0 eher Schritt, < 0 eher Zutat. */
export function lineScore(line: string): number {
  const l = line.trim();
  if (!l) return 0;
  const w = words(l);
  let step = 0;
  let ing = 0;
  const body = l.replace(/^\d+[.)]\s+/, '');
  const head = body.split(',')[0];
  const sentenceEnd = /[.!]$/.test(body);
  // Satzbau
  if (/^\d+[.)]\s+/.test(l) && body.length > 15) step += 2;
  if (sentenceEnd && w.length >= 4) step += 2;
  else if (sentenceEnd) step += 1;
  if (STEP_START.test(body)) step += 2;
  // Tätigkeitswort als Handlung (nicht als Partizip-Beschreibung nach einem Komma)
  const descriptor = DESCRIPTOR_RE.test(body);
  if (VERB_RE.test(descriptor ? body.replace(DESCRIPTOR_RE, '') : body)) step += 2;
  const last = (w[w.length - 1] ?? '').replace(/[.!,;:)]+$/, '');
  const verbEnd = w.length >= 2 && VERB_END_RE.test(last) && !/^(?:zum|zur|fürs|für)$/i.test(w[w.length - 2]);
  if (verbEnd) step += 3;
  if (KITCHEN_RE.test(body)) step += 1;
  if (w.length > 9) step += 2;
  else if (w.length > 6) step += 1;
  if ((body.match(/[,;]/g) ?? []).length >= 2 && w.length > 6) step += 1;
  if (/\b(?:und|dann|bis|sodass|damit|darin|darauf|dazu)\b/i.test(body) && w.length > 5) step += 1;
  // Zutat
  if (UNIT_START.test(body)) ing += 2;
  if (matchFood(head.replace(UNIT_START, '').replace(/\(.*?\)/g, '').trim())) ing += 1;
  if (w.length <= 5) ing += 2;
  else if (w.length <= 7) ing += 1;
  if (descriptor) ing += 2;
  if (TO_TASTE_RE.test(body) && w.length <= 7) ing += 2;
  if (!sentenceEnd && !/[.!?]/.test(body) && !verbEnd) ing += 1;
  return step - ing;
}

/**
 * Zeile im Zusammenhang: Abschnitt („Zutaten“/„Zubereitung“) und vorige Zuordnung verschieben die Grenze.
 * Ist der Abstand klein, gilt die Zeile als unsicher („Zuordnung prüfen“).
 */
export function guessLine(line: string, ctx: { section?: 'ing' | 'steps' | 'intro'; prev?: LineKind } = {}): LineGuess {
  let s = lineScore(line);
  if (ctx.section === 'ing') s -= 2;
  if (ctx.section === 'steps') s += 3;
  if (ctx.prev === 'step') s += 1;
  if (ctx.prev === 'ingredient') s -= 1;
  const kind: LineKind = s > 0 ? 'step' : 'ingredient';
  return { kind, unsure: Math.abs(s) <= 1, score: s };
}

/** Enthält der Text eine Handlung (Kochverb, auch ohne Satzzeichen)? „Alles vermengen und Frikadellen formen“ */
export function hasActionVerb(text: string): boolean {
  const t = text.replace(/\([^)]*\)/g, ' ').trim();
  if (VERB_RE.test(t)) return true;
  return words(t).some((w) => VERB_END_RE.test(w.replace(/[.,;:!]+$/, '')));
}
