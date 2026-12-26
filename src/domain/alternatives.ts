/**
 * Intelligente Zutatenalternativen.
 *
 * Erkennt Zutaten, die nicht zum Profil passen (Gluten, Laktose, Allergien, Ernährungsform,
 * Histamin, gesperrte Zutaten …), und schlägt ALLE passenden Alternativen vor – geprüft gegen
 * sämtliche gespeicherten Regeln. Nicht jeder Austausch ist 1:1: Mengen, Einheiten und
 * Zubereitungsschritte werden je nach Funktion der Zutat angepasst.
 */
import { FOOD_BY_ID, Food } from './foods';
import { Issue, IssueClass, checkIngredient, ingredientFood } from './rules';
import { SUBSTITUTES } from './suitability';
import { DietRules, Ingredient, Recipe, Unit } from './types';
import { gramsOf, noFixedAmount } from './units';
import { altSourceKey, ownAlt, ownAltsFor } from './ownAlts';

export interface Conversion {
  /** Faktor auf die Menge (gleiche Einheit) – bei 'perPiece' Gramm je Stück */
  ratio?: number;
  /** Je Stück der Originalzutat diese Menge in g (z. B. 1 Ei → 10 g Leinsamen) */
  perPiece?: number;
  /** Hinweis zur Funktion/Verarbeitung */
  note?: string;
  /** Vorbereitungsschritt, der an den Anfang gestellt wird */
  prep?: string;
  /** Zusätzliche Zutat je Stück der Originalzutat (z. B. Wasser für Lein-Ei) */
  extra?: { foodId: string; perPiece: number; unit: Unit };
}

/** Umrechnungen, wo Funktion und Menge vom 1:1-Tausch abweichen. Schlüssel: „von>zu“. */
export const CONVERSIONS: Record<string, Conversion> = {
  'weizenmehl>mehl_gf': { ratio: 1, note: 'Glutenfreien Teig 10 Minuten quellen lassen; bei Bedarf 1–2 EL mehr Flüssigkeit.' },
  'weizenmehl>reismehl': { ratio: 1, note: 'Reismehl bindet schwächer – ideal für Saucen und Pfannkuchen; in Teigen mit Ei oder einem Bindemittel kombinieren.' },
  'weizenmehl>buchweizenmehl': { ratio: 1, note: 'Buchweizenmehl schmeckt kräftig – in Kuchen höchstens zur Hälfte, sonst mit glutenfreier Mehlmischung mischen.' },
  'dinkelmehl>mehl_gf': { ratio: 1, note: 'Glutenfreien Teig 10 Minuten quellen lassen; bei Bedarf 1–2 EL mehr Flüssigkeit.' },
  'dinkelmehl>reismehl': { ratio: 1, note: 'Reismehl bindet schwächer – in Teigen mit Ei oder einem Bindemittel kombinieren.' },
  'dinkelmehl>buchweizenmehl': { ratio: 1, note: 'Buchweizenmehl schmeckt kräftig – in Kuchen höchstens zur Hälfte verwenden.' },
  'haferflocken>hirseflocken': { ratio: 1, note: 'Hirseflocken werden schneller weich – kürzer quellen lassen.' },
  'butter>rapsoel': { ratio: 0.8, note: 'Öl statt Butter: etwa 80 % der Menge.' },
  'butter>olivenoel': { ratio: 0.8, note: 'Öl statt Butter: etwa 80 % der Menge – eher für herzhafte Gerichte.' },
  'ei>leinsamen': {
    perPiece: 10,
    extra: { foodId: 'wasser', perPiece: 30, unit: 'ml' },
    prep: 'Lein-Ei vorbereiten: je Ei 10 g geschrotete Leinsamen mit 30 ml Wasser verrühren und 10 Minuten quellen lassen.',
    note: 'Lein-Ei bindet, lockert aber nicht – für Pfannkuchen, Muffins und Bratlinge geeignet.',
  },
  'ei>chiasamen': {
    perPiece: 10,
    extra: { foodId: 'wasser', perPiece: 30, unit: 'ml' },
    prep: 'Chia-Ei vorbereiten: je Ei 10 g Chiasamen mit 30 ml Wasser verrühren und 10 Minuten quellen lassen.',
    note: 'Chia-Ei bindet, lockert aber nicht.',
  },
  'ei>tofu': { perPiece: 50, note: 'Tofu passt für Rührei oder Omelett, nicht zum Backen – zerbröseln und kräftig würzen.' },
  'rinderhack>linsen': { ratio: 0.4, note: 'Rote Linsen (trocken) 10–12 Minuten in der Sauce mitgaren; etwas mehr Flüssigkeit zugeben.' },
  'rinderhack>tofu': { ratio: 1, note: 'Tofu zerbröseln und scharf anbraten, bis er Röstaromen hat.' },
  'rind>linsen': { ratio: 0.4, note: 'Rote Linsen (trocken) 10–12 Minuten mitgaren; etwas mehr Flüssigkeit zugeben.' },
  'sahne>kochcreme': { ratio: 1, note: 'Pflanzliche Kochcreme ist nicht aufschlagbar – zum Kochen und Backen geeignet.' },
  'sahne>kokosmilch': { ratio: 1, note: 'Kokosmilch bringt einen leichten Kokosgeschmack mit.' },
  'magerquark>sojajoghurt': { ratio: 1, note: 'Sojajoghurt ist flüssiger und enthält weniger Protein – bei Bedarf im Sieb abtropfen lassen.' },
  'skyr>sojajoghurt': { ratio: 1, note: 'Sojajoghurt ist flüssiger und enthält weniger Protein.' },
  'parmesan>hefeflocken': { ratio: 0.5, note: 'Hefeflocken geben einen würzig-käsigen Geschmack.' },
  'tomatendose>kuerbis': { ratio: 0.8, note: 'Kürbis weich garen und pürieren – ergibt eine milde, tomatenfreie Sauce.' },
};

/** Ersatzliste je Zutat (zusätzlich zur Basistabelle aus der Familienanpassung). */
const EXTRA: Record<string, string[]> = {
  weizenmehl: ['mehl_gf', 'reismehl', 'buchweizenmehl'],
  dinkelmehl: ['mehl_gf', 'reismehl', 'buchweizenmehl'],
  haferflocken: ['haferflocken_gf', 'hirseflocken'],
  milch: ['milch_lf', 'mandeldrink', 'sojadrink', 'hafermilch'],
  sahne: ['sahne_lf', 'kochcreme', 'kokosmilch'],
  joghurt: ['joghurt_lf', 'sojajoghurt', 'kokosjoghurt', 'mandeljoghurt'],
  magerquark: ['quark_lf', 'sojajoghurt', 'kokosjoghurt'],
  skyr: ['quark_lf', 'sojajoghurt', 'kokosjoghurt'],
  frischkaese: ['quark_lf', 'hummus', 'kokosjoghurt'],
  ei: ['leinsamen', 'chiasamen', 'tofu'],
};

/** Ersatz-Lebensmittel: persönlich hinterlegte Alternativen zuerst, dann die eingebauten */
export const candidatesFor = (foodId: string): string[] => [...new Set([...ownAltsFor(foodId).map((a) => a.foodId), ...(EXTRA[foodId] ?? []), ...(SUBSTITUTES[foodId] ?? []).filter((x) => x !== 'omit')])];

export const shortName = (f: Food) => f.name.replace(/\s*\(.*?\)\s*/g, ' ').replace(/\s+/g, ' ').trim();

/** Konkrete Bezeichnung einer Alternative im Fließtext (z. B. „200 g laktosefreier Joghurt“). */
const ALT_NAME: Record<string, string> = {
  joghurt: 'Naturjoghurt',
  joghurt_lf: 'laktosefreier Joghurt',
  milch_lf: 'laktosefreie Milch',
  sahne_lf: 'laktosefreie Sahne',
  quark_lf: 'laktosefreier Magerquark',
  haferflocken_gf: 'glutenfreie Haferflocken',
  mehl_gf: 'glutenfreie Mehlmischung',
  sojajoghurt: 'Sojajoghurt',
  kokosjoghurt: 'Kokosjoghurt',
  mandeljoghurt: 'Mandeljoghurt',
  mandeldrink: 'Mandeldrink',
};
export const altName = (f: Food) => ALT_NAME[f.id] ?? shortName(f);

export interface AltOption {
  /** undefined = Originalzutat */
  foodId?: string;
  name: string;
  amount?: number;
  unit: Unit;
  note?: string;
  prep?: string;
  extra?: Ingredient;
  original?: boolean;
  /** zutreffende Ernährungseigenschaften, z. B. [„vegan“, „laktosefrei“] */
  props?: string[];
  /** persönlich hinterlegte Alternative */
  own?: boolean;
}

export interface AltSuggestion {
  ingredientId: string;
  from: string;
  /** kurzer Grund, z. B. „glutenhaltig“ */
  reason: string;
  level: 'block' | 'review';
  cls?: IssueClass;
  /** options[0] = Originalzutat, danach Alternativen in Eignungsreihenfolge */
  options: AltOption[];
  /** vorausgewählte Option (passendste Alternative) */
  best: number;
  /**
   * Eigene, dauerhaft gemerkte Alternative, die zum Profil passt (ohne Konflikt) – wird im Rad
   * vorausgewählt, solange für dieses Rezept noch nichts gewählt ist.
   */
  preferred?: number;
}

const round = (v: number, unit: Unit) => (unit === 'g' || unit === 'ml' ? (v >= 50 ? Math.round(v / 5) * 5 : Math.round(v)) : Math.round(v * 4) / 4);

/** Menge/Einheit/Hinweise beim Tausch von ing → Lebensmittel `toId`. */
export function convertTo(ing: Ingredient, toId: string): AltOption {
  const from = ingredientFood(ing);
  const to = FOOD_BY_ID[toId];
  const mine = ownAlt(altSourceKey(ing), toId);
  const conv: Conversion = mine ? { ratio: mine.ratio ?? 1, note: mine.note } : (CONVERSIONS[`${from?.id}>${toId}`] ?? {});
  const name = to ? (to.own ? to.name : altName(to)) : toId;
  let amount = ing.amount;
  let unit: Unit = ing.unit;
  let extra: Ingredient | undefined;
  if (conv.perPiece && ing.amount !== undefined) {
    // Stückzahl der Originalzutat bestimmen (z. B. Eier); bei Grammangabe über Stückgewicht
    const pieces = ing.unit === 'Stück' ? ing.amount : (gramsOf(ing.amount, ing.unit, from, ing.unitSize).grams ?? 0) / (from?.pieceG ?? 55);
    amount = round(pieces * conv.perPiece, 'g');
    unit = 'g';
    if (conv.extra) {
      const xf = FOOD_BY_ID[conv.extra.foodId];
      extra = { id: `${ing.id}_x`, name: xf ? shortName(xf) : conv.extra.foodId, foodId: conv.extra.foodId, amount: round(pieces * conv.extra.perPiece, conv.extra.unit), unit: conv.extra.unit };
    }
  } else if (amount !== undefined && conv.ratio !== undefined) {
    amount = round(amount * conv.ratio, unit);
  }
  if (mine?.unit) unit = mine.unit;
  // „nach Gefühl“ bleibt ohne Zahl (auch beim Austausch)
  if (noFixedAmount(unit)) amount = undefined;
  return { foodId: toId, name, amount, unit, note: conv.note, prep: conv.prep, extra, own: mine ? true : undefined };
}

const blocking = (issues: Issue[]) => issues.filter((x) => x.level !== 'info');

/** Alle Alternativen für eine Zutat, die sämtliche Regeln (Allergien, Unverträglichkeiten, Präferenzen) erfüllen. */
export function alternativesFor(ing: Ingredient, rules: DietRules): AltOption[] {
  const food = ingredientFood(ing);
  if (!food) return [];
  return candidatesFor(food.id)
    .filter((id) => FOOD_BY_ID[id])
    .filter((id) => blocking(checkIngredient({ ...ing, name: FOOD_BY_ID[id].name, foodId: id, glutenFreeConfirmed: false }, rules)).length === 0)
    .map((id) => convertTo(ing, id));
}

const REASON_SHORT: Partial<Record<Issue['rule'], string>> = {
  gluten: 'Gluten',
  lactose: 'Laktose',
  allergy: 'Allergie',
  histamine: 'Histamin',
  fructose: 'Fruktose',
  diet: 'Ernährungsform',
  pork: 'Schwein',
  blocked: 'gesperrt',
  unknown: 'nicht eindeutig',
};

/** Vorschläge für alle Zutaten, die nicht zum Profil passen. */
export function suggestAlternatives(recipe: Recipe, rules: DietRules): AltSuggestion[] {
  const out: AltSuggestion[] = [];
  for (const ing of recipe.ingredients) {
    const issues = blocking(checkIngredient(ing, rules));
    if (!issues.length) continue;
    const alts = alternativesFor(ing, rules);
    if (!alts.length) continue;
    const main = issues.find((x) => x.level === 'block') ?? issues[0];
    out.push({
      ingredientId: ing.id,
      from: ing.name,
      reason: REASON_SHORT[main.rule] ?? 'passt nicht',
      level: main.level === 'block' ? 'block' : 'review',
      cls: main.cls,
      options: [{ name: ing.name, amount: ing.amount, unit: ing.unit, original: true }, ...alts],
      best: 1,
    });
  }
  return out;
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Rezept mit getauschter Zutat: Zutatenliste, Mengen, Schritte (Name + Hinweise) werden angepasst. */
export function applyAlternative(recipe: Recipe, ingredientId: string, opt: AltOption): Recipe {
  const ing = recipe.ingredients.find((i) => i.id === ingredientId);
  if (!ing || opt.original || !opt.foodId) return recipe;
  const from = ingredientFood(ing);
  const ingredients = recipe.ingredients.flatMap((i) =>
    i.id !== ingredientId
      ? [i]
      : [
          { ...i, name: opt.name, foodId: opt.foodId, amount: opt.amount, unit: opt.unit, glutenFreeConfirmed: false, proteinPer100: undefined, kcalPer100: undefined, note: undefined },
          ...(opt.extra ? [opt.extra] : []),
        ],
  );
  // Namen in den Schritten ersetzen (Originalname, Lebensmittelname, Aliasse)
  const names = [...new Set([ing.name, from ? shortName(from) : '', ...(from?.aliases ?? [])].filter((n) => n && n.length > 2))].sort((a, b) => b.length - a.length);
  let mentioned = -1;
  // ein Durchgang mit allen Namen (längste zuerst) – bereits ersetzter Text wird nicht erneut ersetzt
  const re = names.length ? new RegExp(`(^|[^\\p{L}])(${names.map(esc).join('|')})(?=$|[^\\p{L}])`, 'giu') : undefined;
  let steps = recipe.steps.map((s, idx) => {
    if (!re) return s;
    let hit = false;
    const t = s.replace(re, (_m, pre: string, _n: string, offset: number, all: string) => {
      hit = true;
      // Satzanfang: groß („Laktosefreier Joghurt …“), sonst wie benannt
      const before = all.slice(0, offset + pre.length).trim();
      const name = !before || /[.!?:]$/.test(before) ? opt.name.charAt(0).toUpperCase() + opt.name.slice(1) : opt.name;
      return `${pre}${name}`;
    });
    if (hit && mentioned < 0) mentioned = idx;
    return t;
  });
  if (opt.note) {
    if (mentioned >= 0) steps[mentioned] = `${steps[mentioned]} (${opt.note})`;
    else steps = [...steps, `Hinweis zum Austausch: ${opt.note}`];
  }
  if (opt.prep) steps = [opt.prep, ...steps];
  return { ...recipe, ingredients, steps };
}

/** Mehrere Tausche nacheinander anwenden. */
export function applyAlternatives(recipe: Recipe, picks: { ingredientId: string; opt: AltOption }[]): Recipe {
  return picks.reduce((r, p) => applyAlternative(r, p.ingredientId, p.opt), recipe);
}

// ---------- Kurzer Profilstatus ----------

export type ProfileStatus = 'fits' | 'adapt' | 'check' | 'unsuitable';
export const PROFILE_STATUS_LABEL: Record<ProfileStatus, string> = {
  fits: 'Passt zu deinem Profil',
  adapt: 'Anpassung verfügbar',
  check: 'Noch nicht bestätigt',
  unsuitable: 'Nicht geeignet',
};
export const PROFILE_STATUS_ICON: Record<ProfileStatus, string> = {
  fits: 'checkmark-circle',
  adapt: 'swap-horizontal',
  check: 'help-circle',
  unsuitable: 'close-circle',
};

export interface ProfileVerdict {
  status: ProfileStatus;
  suggestions: AltSuggestion[];
  /** Probleme ohne passende Alternative */
  open: Issue[];
  /** Sicherheitsrelevante Hinweise, die immer sichtbar bleiben (Allergie, Zöliakie, Histamin, unklare Zutaten) */
  safety: string[];
}

/**
 * Status in vier kurzen Stufen. Allergien und Zöliakie bleiben sichtbar, auch wenn ein Austausch möglich ist;
 * bei Histamin wird nie eine garantierte Verträglichkeit behauptet.
 */
export function profileVerdict(recipe: Recipe, rules: DietRules): ProfileVerdict {
  const suggestions = suggestAlternatives(recipe, rules);
  const covered = new Set(suggestions.map((s) => s.ingredientId));
  const open: Issue[] = [];
  const safety = new Set<string>();
  for (const ing of recipe.ingredients) {
    const issues = blocking(checkIngredient(ing, rules));
    if (!issues.length) continue;
    if (issues.some((x) => x.cls === 'allergy')) safety.add('Allergie: getrennt zubereiten, Kreuzkontakt vermeiden, Zutatenlisten prüfen.');
    if (!covered.has(ing.id)) open.push(...issues);
  }
  if (rules.celiac) safety.add('Zöliakie: getrennte bzw. gründlich gereinigte Geräte und Flächen verwenden; Kennzeichnung „glutenfrei“ prüfen.');
  if (rules.histamine !== 'off') safety.add('Histamin: keine garantierte Verträglichkeit – frisch zubereiten, Reste rasch kühlen; individuelle Verträglichkeit entscheidet.');
  const unclear = open.filter((x) => x.rule === 'unknown');
  if (unclear.length) safety.add(`Nicht eindeutig überprüfbar: ${[...new Set(unclear.map((x) => x.ingredient))].join(', ')}`);
  const status: ProfileStatus = open.some((x) => x.level === 'block') ? 'unsuitable' : open.length ? 'check' : suggestions.length ? 'adapt' : 'fits';
  return { status, suggestions, open, safety: [...safety] };
}
