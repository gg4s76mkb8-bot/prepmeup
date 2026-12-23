/**
 * Automatische Rezeptgenerierung aus der Lebensmitteltabelle.
 *
 * Erzeugt einfache, nachvollziehbare Rezeptvorschläge aus Bausteinen (Protein, Beilage, Gemüse, Fett,
 * Würze) für Mahlzeiten und Anlässe. Jede Zutat wird gegen die übergebenen Regeln geprüft – es entstehen
 * nur Vorschläge ohne Ausschlussgründe. Vorschläge werden erst nach Bestätigung gespeichert.
 */
import { dietOfTag } from './classify';
import { rng, uid } from './dates';
import { FOOD_BY_ID, Food } from './foods';
import { checkIngredient } from './rules';
import { DietRules, Ingredient, Recipe, Slot, Unit } from './types';

export type Template = 'bowl' | 'pan' | 'soup' | 'salad' | 'breakfast' | 'snackbox' | 'cake' | 'finger';

export const TEMPLATE_LABEL: Record<Template, string> = {
  bowl: 'Bowl',
  pan: 'Pfanne',
  soup: 'Suppe',
  salad: 'Salat',
  breakfast: 'Frühstück',
  snackbox: 'Snackbox',
  cake: 'Kuchen',
  finger: 'Fingerfood',
};

interface Part {
  ids: string[];
  /** g pro Portion (Stück bei pieceG) */
  grams: number;
  optional?: boolean;
}

const T: Record<Template, { parts: Part[]; category: string; slots: Slot[]; minutes: number; tags: string[] }> = {
  bowl: {
    parts: [
      { ids: ['haehnchen', 'pute', 'tofu', 'kichererbsen', 'lachs', 'rind', 'linsen', 'ei'], grams: 150 },
      { ids: ['reis', 'quinoa', 'hirse', 'suesskartoffel', 'kartoffel', 'nudeln_gf'], grams: 70 },
      { ids: ['brokkoli', 'zucchini', 'paprika', 'karotte', 'gruenebohnen', 'spinat', 'blumenkohl', 'gurke'], grams: 150 },
      { ids: ['brokkoli', 'zucchini', 'paprika', 'karotte', 'gurke', 'kohlrabi', 'fenchel'], grams: 100 },
      { ids: ['olivenoel', 'rapsoel'], grams: 10 },
      { ids: ['kuerbiskerne', 'sonnenblumenkerne', 'sesam'], grams: 10, optional: true },
    ],
    category: 'Bowl',
    slots: ['lunch', 'dinner'],
    minutes: 30,
    tags: ['Meal Prep'],
  },
  pan: {
    parts: [
      { ids: ['pute', 'haehnchen', 'rinderhack', 'tofu', 'kichererbsen', 'linsen'], grams: 150 },
      { ids: ['reis', 'kartoffel', 'nudeln_gf', 'quinoa', 'hirse'], grams: 70 },
      { ids: ['zucchini', 'paprika', 'brokkoli', 'karotte', 'gruenebohnen', 'erbsen', 'blumenkohl'], grams: 200 },
      { ids: ['rapsoel', 'olivenoel'], grams: 10 },
    ],
    category: 'Hauptgericht',
    slots: ['lunch', 'dinner'],
    minutes: 25,
    tags: ['Schnell'],
  },
  soup: {
    parts: [
      { ids: ['kuerbis', 'karotte', 'pastinake', 'blumenkohl', 'brokkoli', 'zucchini'], grams: 250 },
      { ids: ['linsen', 'kichererbsen', 'haehnchen', 'pute', 'tofu'], grams: 100 },
      { ids: ['kartoffel', 'hirse', 'reis'], grams: 50 },
      { ids: ['kokosmilch', 'olivenoel', 'rapsoel'], grams: 15 },
    ],
    category: 'Suppe & Curry',
    slots: ['lunch', 'dinner'],
    minutes: 35,
    tags: ['Meal Prep'],
  },
  salad: {
    parts: [
      { ids: ['salat', 'gurke', 'spinat', 'kohlrabi'], grams: 100 },
      { ids: ['paprika', 'karotte', 'radieschen', 'fenchel', 'gurke'], grams: 100 },
      { ids: ['quinoa', 'hirse', 'reis', 'kartoffel'], grams: 50 },
      { ids: ['haehnchen', 'pute', 'kichererbsen', 'ei', 'tofu', 'huettenkaese'], grams: 120 },
      { ids: ['olivenoel', 'rapsoel'], grams: 10 },
      { ids: ['kuerbiskerne', 'sonnenblumenkerne'], grams: 10, optional: true },
    ],
    category: 'Salat',
    slots: ['lunch', 'dinner'],
    minutes: 20,
    tags: ['Transportfähig'],
  },
  breakfast: {
    parts: [
      { ids: ['haferflocken_gf', 'hirse', 'amaranth', 'quinoa'], grams: 50 },
      { ids: ['skyr', 'magerquark', 'sojajoghurt', 'kokosjoghurt', 'huettenkaese'], grams: 200 },
      { ids: ['heidelbeeren', 'erdbeeren', 'banane', 'apfel', 'birne', 'aprikose'], grams: 120 },
      { ids: ['chiasamen', 'leinsamen', 'kuerbiskerne', 'mandeln'], grams: 15 },
      { ids: ['mandeldrink', 'hafermilch', 'sojadrink', 'milch_lf'], grams: 100, optional: true },
    ],
    category: 'Frühstück',
    slots: ['breakfast'],
    minutes: 10,
    tags: ['Schnell'],
  },
  snackbox: {
    parts: [
      { ids: ['karotte', 'gurke', 'paprika', 'kohlrabi', 'radieschen'], grams: 120 },
      { ids: ['hummus', 'huettenkaese', 'skyr', 'sojajoghurt', 'ei', 'edamame'], grams: 100 },
      { ids: ['apfel', 'heidelbeeren', 'banane', 'erdbeeren', 'mandarine'], grams: 100 },
      { ids: ['kuerbiskerne', 'mandeln', 'sonnenblumenkerne'], grams: 15, optional: true },
    ],
    category: 'Snack',
    slots: ['snack'],
    minutes: 10,
    tags: ['Transportfähig', 'Schnell'],
  },
  cake: {
    parts: [
      { ids: ['reismehl', 'buchweizenmehl', 'haferflocken_gf', 'dinkelmehl', 'weizenmehl'], grams: 35 },
      { ids: ['mandeln', 'kuerbiskerne', 'sonnenblumenkerne'], grams: 12, optional: true },
      { ids: ['ei', 'chiasamen', 'leinsamen'], grams: 25 },
      { ids: ['apfel', 'banane', 'heidelbeeren', 'karotte', 'aprikose', 'birne'], grams: 50 },
      { ids: ['rapsoel', 'butter'], grams: 8 },
      { ids: ['zucker', 'ahornsirup'], grams: 8, optional: true },
      { ids: ['backpulver'], grams: 1.5 },
    ],
    category: 'Kuchen & Gebäck',
    slots: ['snack'],
    minutes: 60,
    tags: ['Transportfähig'],
  },
  finger: {
    parts: [
      { ids: ['gurke', 'paprika', 'karotte', 'kohlrabi', 'kirschtomate', 'radieschen'], grams: 100 },
      { ids: ['hummus', 'frischkaese', 'skyr', 'sojajoghurt'], grams: 50 },
      { ids: ['haehnchen', 'pute', 'ei', 'mozzarella', 'tofu', 'kichererbsen'], grams: 60 },
      { ids: ['brot_gf', 'reiswaffeln', 'brot', 'kartoffel'], grams: 40 },
      { ids: ['weintrauben', 'melone', 'erdbeeren', 'heidelbeeren', 'apfel'], grams: 60, optional: true },
    ],
    category: 'Fingerfood',
    slots: ['snack', 'dinner'],
    minutes: 30,
    tags: ['Transportfähig'],
  },
};

const STEPS: Record<Template, (n: Record<string, string>) => string[]> = {
  bowl: (n) => [
    `${n.p1} würzen und in etwas Öl garen bzw. zubereiten.`,
    `${n.p2} nach Packungsangabe garen.`,
    `${n.p3} und ${n.p4} putzen, klein schneiden und kurz dünsten oder roh dazugeben.`,
    'Alles in Schalen anrichten und mit den Toppings bestreuen.',
  ],
  pan: (n) => [`${n.p2} nach Packungsangabe garen.`, `${n.p1} in Öl anbraten.`, `${n.p3} dazugeben und 8–10 Minuten mitgaren.`, `Mit ${n.p2} servieren und abschmecken.`],
  soup: (n) => [`${n.p1} und ${n.p3} schälen, würfeln und in Wasser oder Brühe 20 Minuten köcheln.`, `${n.p2} separat garen bzw. abspülen.`, 'Suppe pürieren, verfeinern und abschmecken.', `${n.p2} als Einlage hinzufügen.`],
  salad: (n) => [`${n.p3} garen und abkühlen lassen.`, `${n.p1} und ${n.p2} waschen und schneiden.`, `${n.p4} zubereiten bzw. in Stücke schneiden.`, 'Alles mit Öl, Gewürzen und etwas Wasser marinieren.'],
  breakfast: (n) => [`${n.p1} mit Flüssigkeit kurz aufkochen oder über Nacht einweichen.`, `${n.p2} unterrühren.`, `Mit ${n.p3} und ${n.p4} toppen.`],
  snackbox: (n) => [`${n.p1} in Sticks schneiden.`, `${n.p2} in ein kleines Gefäß füllen.`, `${n.p3} mundgerecht vorbereiten und alles in die Box packen.`],
  cake: (n) => [
    'Backofen auf 180 °C (Ober-/Unterhitze) vorheizen.',
    `${n.p1}${n.p2 ? `, ${n.p2}` : ''} und Backpulver mischen.`,
    `${n.p3}, Öl/Fett${n.p6 ? ` und ${n.p6}` : ''} verrühren, mit den trockenen Zutaten verbinden.`,
    `${n.p4} klein schneiden oder raspeln und unterheben.`,
    'In eine Form füllen und ca. 35–40 Minuten backen (Stäbchenprobe).',
  ],
  finger: (n) => [`${n.p1} in Sticks schneiden.`, `${n.p3} in mundgerechte Stücke schneiden.`, `${n.p4} in Häppchen teilen und mit ${n.p2} als Dip anrichten.`],
};

export interface GenerateRecipeInput {
  template: Template;
  rules: DietRules;
  servings?: number;
  seed?: string;
  /** bevorzugte Lebensmittel (z. B. Vorrat, Vorlieben) */
  prefer?: string[];
  /** auszulassende Lebensmittel (z. B. bereits oft eingeplant) */
  avoid?: string[];
  /** Anlass erfordert Transport ohne Kühlung */
  noCooling?: boolean;
}

/** zulässig ohne Einschränkung → 'ok'; nur mit Kennzeichnung „glutenfrei“ → 'gf'; sonst false */
const allowedAs = (f: Food, rules: DietRules, noCooling?: boolean): 'ok' | 'gf' | false => {
  if (noCooling && f.perishable) return false;
  const issues = checkIngredient({ id: 'x', name: f.name, foodId: f.id, unit: 'g', amount: 100 }, rules).filter((x) => x.level !== 'info');
  if (!issues.length) return 'ok';
  // Produkte, die es glutenfrei gekennzeichnet gibt (z. B. Backpulver): als solche einkaufen
  if (issues.every((x) => x.rule === 'gluten' && x.level === 'review')) {
    const confirmed = checkIngredient({ id: 'x', name: f.name, foodId: f.id, unit: 'g', amount: 100, glutenFreeConfirmed: true }, rules).filter((x) => x.level !== 'info');
    return confirmed.length ? false : 'gf';
  }
  return false;
};
const allowed = (f: Food, rules: DietRules, noCooling?: boolean) => allowedAs(f, rules, noCooling) !== false;

/** Erzeugt einen Rezeptvorschlag oder undefined, wenn ein Pflichtbaustein nicht erfüllbar ist. */
export function generateRecipe(input: GenerateRecipeInput): Recipe | undefined {
  const t = T[input.template];
  const rand = rng(`gen|${input.template}|${input.seed ?? ''}`);
  const servings = input.servings ?? (input.template === 'cake' ? 12 : 2);
  const chosen: Food[] = [];
  const ingredients: Ingredient[] = [];
  const names: Record<string, string> = {};
  t.parts.forEach((part, idx) => {
    const opts = part.ids
      .map((id) => FOOD_BY_ID[id])
      .filter((f): f is Food => !!f && !chosen.some((c) => c.id === f.id) && !input.avoid?.includes(f.id) && allowed(f, input.rules, input.noCooling));
    if (!opts.length) {
      if (!part.optional) names.__fail = '1';
      return;
    }
    const scored = opts.map((f) => ({ f, s: rand() + (input.prefer?.includes(f.id) ? 1.5 : 0) }));
    scored.sort((a, b) => b.s - a.s);
    const f = scored[0].f;
    chosen.push(f);
    let amount = part.grams * servings;
    let unit: Unit = 'g';
    if (f.pieceG && (f.id === 'ei' || f.id === 'banane' || f.id === 'apfel')) {
      amount = Math.max(1, Math.round(amount / f.pieceG));
      unit = 'Stück';
    } else if (f.density && f.kind !== 'fat' && f.kind !== 'dairy') {
      unit = 'g';
    } else if (f.kind === 'fat' && f.density) {
      amount = Math.max(1, Math.round(amount / 10));
      unit = 'EL';
    }
    if (unit === 'g') amount = amount >= 100 ? Math.round(amount / 10) * 10 : Math.round(amount);
    const gf = allowedAs(f, input.rules, input.noCooling) === 'gf';
    ingredients.push({ id: uid('i'), name: gf ? `${f.name} (glutenfrei gekennzeichnet)` : f.name, amount, unit, foodId: f.id, glutenFreeConfirmed: gf || undefined });
    names[`p${idx + 1}`] = f.name;
  });
  if (names.__fail) return undefined;
  const salt = FOOD_BY_ID.jodsalz;
  if (salt && allowed(salt, input.rules) && input.template !== 'cake') ingredients.push({ id: uid('i'), name: 'Jodsalz', amount: 1, unit: 'Prise', foodId: 'jodsalz' });
  const main = chosen[0]?.name ?? '';
  const second = chosen[input.template === 'soup' ? 1 : 2]?.name ?? '';
  const title =
    input.template === 'cake'
      ? `${chosen.find((c) => c.kind === 'fruit' || c.kind === 'veg')?.name ?? 'Rühr'}-Kuchen`
      : `${TEMPLATE_LABEL[input.template]}: ${main}${second ? ` mit ${second}` : ''}`;
  const now = Date.now();
  return {
    id: uid('r'),
    title,
    servings,
    ingredients,
    steps: STEPS[input.template](names),
    minutes: t.minutes,
    category: t.category,
    mealTypes: t.slots,
    ...(input.template === 'cake' ? { kinds: ['cake' as const] } : {}),
    // Glutenfrei/Vegan/Laktosefrei nicht als Merkmal setzen: diese Badges kommen aus der Zutatenprüfung (keine Scheinkennzeichnung)
    tags: [...t.tags.filter((x) => !dietOfTag(x)), ...(input.rules.diet === 'vegetarian' ? ['Vegetarisch'] : [])],
    favorite: false,
    storage: input.rules.histamine !== 'off' ? 'Frisch zubereiten; Reste sofort kühlen und am nächsten Tag verbrauchen oder einfrieren.' : 'Im Kühlschrank 1–2 Tage; zum Mitnehmen gut gekühlt transportieren.',
    importInfo: { from: 'generator', taken: ['automatisch erzeugt'], missing: [] },
    occasion: {
      transport: ['salad', 'snackbox', 'cake', 'finger'].includes(input.template),
      noCooling: !chosen.some((c) => c.perishable),
      finger: input.template === 'finger' || input.template === 'snackbox',
      freezable: input.template === 'soup' || input.template === 'cake',
    },
    createdAt: now,
    updatedAt: now,
  };
}

/** Mehrere unterschiedliche Vorschläge (z. B. wenn die Sammlung nicht ausreicht). */
export function generateSuggestions(templates: Template[], rules: DietRules, n = 3, opts: Omit<GenerateRecipeInput, 'template' | 'rules'> = {}): Recipe[] {
  const out: Recipe[] = [];
  const seen = new Set<string>();
  for (let i = 0; out.length < n && i < n * 6; i++) {
    const t = templates[i % templates.length];
    const r = generateRecipe({ ...opts, template: t, rules, seed: `${opts.seed ?? ''}|${i}` });
    if (r && !seen.has(r.title)) {
      seen.add(r.title);
      out.push(r);
    }
  }
  return out;
}

/** Passende Vorlagen je Mahlzeit bzw. Anlasskategorie. */
export const TEMPLATES_FOR: Record<string, Template[]> = {
  breakfast: ['breakfast'],
  lunch: ['bowl', 'salad', 'pan', 'soup'],
  dinner: ['pan', 'bowl', 'soup', 'salad'],
  snack: ['snackbox'],
  'Kuchen & Gebäck': ['cake'],
  Fingerfood: ['finger', 'snackbox'],
  Salat: ['salad'],
  Snack: ['snackbox', 'finger'],
  Brotdose: ['snackbox'],
  Frühstück: ['breakfast'],
  Hauptgericht: ['pan', 'bowl'],
  Dessert: ['breakfast'],
};
