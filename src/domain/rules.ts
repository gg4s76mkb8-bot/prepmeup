/**
 * Ernährungsregeln aus dem Prepmeup-Ernährungsbriefing (Version 1.0):
 * Gluten (verbindlicher Filter), Histamin (individuelle Verträglichkeit), Schwein und
 * individuell gesperrte Zutaten. Regeln werden nie stillschweigend gelockert – alles,
 * was nicht eindeutig freigegeben werden kann, wird sichtbar gemeldet.
 */
import { nameClaims } from './claims';
import { ALLERGEN_LABEL, Allergen, FOOD_BY_ID, Food, foodKeyOf, foodOfIng, normalizeName } from './foods';
import { rulesFromProfile } from './person';
import { DietRules, Ingredient, Profile, Recipe, Tolerance } from './types';

export type GlutenState = 'free' | 'contains' | 'check' | 'unknown';
export type PorkState = 'no' | 'yes' | 'check';

const has = (n: string, words: string[]) => words.some((w) => n.includes(w));

const GLUTEN_WORDS = ['weizen', 'dinkel', 'einkorn', 'emmer', 'roggen', 'gerste', 'grünkern', 'kamut', 'bulgur', 'couscous', 'seitan', 'paniermehl', 'semmelbrösel', 'malz', 'graupen', 'sojasauce', 'sojasoße', 'soy sauce', 'tortilla', 'wrap', 'toast', 'brötchen'];
const GLUTEN_CHECK_WORDS = ['hafer', 'brühe', 'fond', 'gewürzmischung', 'currypulver', 'sauce', 'soße', 'paste', 'protein', 'eiweißpulver', 'backpulver', 'hefeextrakt', 'würze', 'stärke', 'wurst', 'panade', 'fertig', 'mischung', 'tamari', 'miso', 'flocken', 'müsli', 'granola', 'riegel'];
const PORK_WORDS = ['schwein', 'speck', 'schinken', 'bacon', 'pancetta', 'salami', 'chorizo', 'mett', 'leberwurst', 'lyoner', 'kassler', 'prosciutto', 'serrano', 'guanciale', 'schmalz', 'bratwurst', 'wiener'];
const PORK_CHECK_WORDS = ['gelatine', 'wurst', 'hackfleisch gemischt', 'gemischtes hack'];
const HIST_AVOID_WORDS = ['salami', 'schinken', 'gereift', 'parmesan', 'bergkäse', 'gouda', 'emmentaler', 'cheddar', 'camembert', 'brie', 'sauerkraut', 'kimchi', 'miso', 'sojasauce', 'sojasoße', 'tamari', 'fischsauce', 'essig', 'balsamico', 'wein', 'bier', 'alkohol', 'rum', 'likör', 'sekt', 'geräuchert', 'räucher', 'thunfisch', 'sardine', 'sardelle', 'anchovis', 'hefeextrakt', 'kombucha', 'tempeh', 'dry aged'];
const SINGLE_SPICES = ['salz', 'meersalz', 'pfeffer', 'kurkuma', 'zimt', 'kreuzkümmel', 'muskat', 'oregano', 'vanille', 'kardamom', 'ingwer', 'paprikapulver', 'chiliflocken', 'chili', 'thymian', 'rosmarin', 'kala namak', 'salt', 'pepper'];

const lower = (s: string) => s.toLowerCase();

/** Lebensmittel einer Zutat – inklusive Kennzeichnungen im Namen („Feta laktosefrei“, „Glutenfreie Nudeln“, „Veganer Feta“). */
export function ingredientFood(ing: { foodId?: string; name?: string }): Food | undefined {
  return foodOfIng(ing);
}

/** Glutenstatus einer Zutat. Unbekanntes wird nie als glutenfrei eingestuft. */
export function glutenOf(ing: Pick<Ingredient, 'name' | 'foodId' | 'glutenFreeConfirmed'>): GlutenState {
  // „Buchweizen“ ist kein Weizen
  const n = lower(ing.name).replace(/buchweizen/g, 'buckwheat');
  const food = ingredientFood(ing);
  // ausdrückliche Kennzeichnung im Namen – außer eine eigene Zutat ist ausdrücklich als glutenhaltig angegeben
  const labeledFree = (!!nameClaims(ing.name).glutenFree && !(food?.own && food.gluten === 'contains')) || ing.glutenFreeConfirmed === true;
  if (has(n, GLUTEN_WORDS) && !labeledFree) return 'contains';
  if (food?.gluten === 'contains') return labeledFree ? 'free' : 'contains';
  if (labeledFree) return 'free';
  if (food?.id === 'gewuerz' || food?.id === 'petersilie') {
    // Einzelgewürze und frische Kräuter sind von Natur aus glutenfrei, Mischungen nicht sicher.
    return SINGLE_SPICES.some((s) => normalizeName(ing.name) === s || normalizeName(ing.name).startsWith(s + ' ')) || food.id === 'petersilie'
      ? 'free'
      : 'check';
  }
  if (food?.gluten === 'check') return 'check';
  if (has(n, GLUTEN_CHECK_WORDS)) return 'check';
  if (food) return food.gluten;
  return 'unknown';
}

/** pflanzliche Variante eines Fleischprodukts („Schinkenwürfel (veggie)“, „vegane Salami“) */
const PLANT_WORDS = /\b(veggie|vegan\w*|vegetarisch\w*|pflanzlich\w*|fleischfrei\w*|plant[- ]?based)\b/i;
export const plantBased = (ing: Pick<Ingredient, 'name' | 'foodId'>) => PLANT_WORDS.test(ing.name) || ing.foodId === 'veggie_schinken';
/** Fleisch-/Wurstwörter zählen bei pflanzlichen Varianten nicht */
const MEAT_NAME_WORDS = ['schinken', 'speck', 'salami', 'wurst', 'bacon', 'mett', 'chorizo', 'lyoner', 'leberwurst', 'bratwurst', 'wiener', 'hack', 'fleisch'];
const plainName = (ing: Pick<Ingredient, 'name' | 'foodId'>) => {
  const n = lower(ing.name);
  return plantBased(ing) ? MEAT_NAME_WORDS.reduce((x, w) => x.split(w).join(' '), n) : n;
};

export function porkOf(ing: Pick<Ingredient, 'name' | 'foodId'>): PorkState {
  const n = plainName(ing);
  const food = ingredientFood(ing);
  if (food?.pork || has(n, PORK_WORDS)) return 'yes';
  if (has(n, PORK_CHECK_WORDS)) return 'check';
  return 'no';
}

/** Voreinstellung (ohne persönliche Angabe): ok / unclear / no */
export function histamineDefault(ing: Pick<Ingredient, 'name' | 'foodId'>): Tolerance {
  const n = plainName(ing);
  const food = ingredientFood(ing);
  if (has(n, HIST_AVOID_WORDS) || food?.histamine === 'avoid') return 'no';
  if (food) return food.histamine === 'check' ? 'unclear' : 'ok';
  // unbekannte Zutaten gelten als unklar – nie als verträglich
  return 'unclear';
}

export const toleranceKey = (ing: Pick<Ingredient, 'name' | 'foodId'>) => foodKeyOf(ing);

/** Persönliche Verträglichkeit hat Vorrang vor der Voreinstellung. */
export function histamineOf(ing: Pick<Ingredient, 'name' | 'foodId'>, rules: Pick<DietRules, 'tolerances'>): { state: Tolerance; personal: boolean } {
  const key = toleranceKey(ing);
  const personal = rules.tolerances[key] ?? (ing.foodId ? rules.tolerances[ing.foodId] : undefined);
  if (personal) return { state: personal, personal: true };
  return { state: histamineDefault(ing), personal: false };
}

export function isBlocked(ing: Pick<Ingredient, 'name' | 'foodId'>, rules: Pick<DietRules, 'blocked'>): boolean {
  const key = toleranceKey(ing);
  const n = normalizeName(ing.name);
  return rules.blocked.some((b) => b.key === key || (ing.foodId && b.key === ing.foodId) || (b.key.startsWith('name:') && n.includes(b.key.slice(5))));
}

export function allergensOf(ing: Pick<Ingredient, 'name' | 'foodId' | 'glutenFreeConfirmed'>): Allergen[] {
  const food = ingredientFood(ing);
  const out = new Set<Allergen>(food?.allergens ?? []);
  if (glutenOf(ing) === 'contains') out.add('gluten');
  if (glutenOf(ing) === 'free') out.delete('gluten');
  return [...out];
}

// ---------- Prüfung von Zutaten und Rezepten ----------

export type IssueLevel = 'block' | 'review' | 'info';
export type IssueRule = 'gluten' | 'histamine' | 'pork' | 'blocked' | 'unknown' | 'nutrition' | 'tag' | 'allergy' | 'lactose' | 'fructose' | 'diet';
/** allergy = Allergie · medical = medizinisch notwendig · intolerance = Unverträglichkeit · preference = Präferenz */
export type IssueClass = 'allergy' | 'medical' | 'intolerance' | 'preference';

export interface Issue {
  level: IssueLevel;
  rule: IssueRule;
  ingredient?: string;
  /** foodId oder Namensschlüssel – zum direkten Festlegen der Verträglichkeit */
  key?: string;
  text: string;
  /** Art der Einschränkung */
  cls?: IssueClass;
  /** id der betroffenen Zutat im Rezept */
  ingredientId?: string;
}

export function checkIngredient(ing: Ingredient, rules: DietRules): Issue[] {
  const out: Issue[] = [];
  const name = ing.name.trim() || 'Zutat';
  const key = toleranceKey(ing);
  if (ing.foodId === 'wasser') return out;
  if (isBlocked(ing, rules)) out.push({ level: 'block', rule: 'blocked', ingredient: name, key, text: `${name}: von dir gesperrte Zutat`, cls: 'preference' });
  const pork = porkOf(ing);
  if (rules.noPork && pork === 'yes') out.push({ level: 'block', rule: 'pork', ingredient: name, key, text: `${name}: enthält Schwein`, cls: 'preference' });
  if (rules.noPork && pork === 'check') out.push({ level: 'review', rule: 'pork', ingredient: name, key, text: `${name}: kann Schwein enthalten – Herkunft prüfen` });
  if (rules.strictGluten) {
    const g = glutenOf(ing);
    if (g === 'contains') out.push({ level: 'block', rule: 'gluten', ingredient: name, key, text: `${name}: glutenhaltig`, cls: rules.celiac ? 'medical' : 'intolerance' });
    else if (g === 'check')
      out.push({ level: 'review', rule: 'gluten', ingredient: name, key, text: `${name}: nur mit Kennzeichnung „glutenfrei“ – bitte prüfen und bestätigen`, cls: rules.celiac ? 'medical' : 'intolerance' });
    else if (g === 'unknown') out.push({ level: 'review', rule: 'unknown', ingredient: name, key, text: `${name}: unbekannte Zutat – Glutenfreiheit nicht belegt` });
  }
  const food = ingredientFood(ing);
  const n = lower(ing.name);
  // Allergien: strikter Ausschluss (Kreuzkontakt beachten)
  for (const a of rules.allergies ?? []) {
    if (allergensOf(ing).includes(a) || (!food && a === 'nuts' && has(n, ['nuss', 'nüsse', 'mandel', 'cashew', 'pistazie'])) || (!food && a === 'peanuts' && n.includes('erdnuss')) || (!food && a === 'eggs' && /(^| )ei(er)?( |$)/.test(n)))
      out.push({ level: 'block', rule: 'allergy', cls: 'allergy', ingredient: name, key, text: `${name}: enthält ${ALLERGEN_LABEL[a]} (Allergie) – strikt meiden, Kreuzkontakt vermeiden` });
  }
  if (rules.allergies?.length && !food && !ing.foodId && ing.name.trim())
    out.push({ level: 'review', rule: 'unknown', cls: 'allergy', ingredient: name, key, text: `${name}: unbekannte Zutat – Allergene nicht belegt, Zutatenliste prüfen` });
  if (rules.allergies?.length && food?.unclear?.includes('allergens'))
    out.push({ level: 'review', rule: 'unknown', cls: 'allergy', ingredient: name, key, text: `${name}: eigene Zutat – Allergene nicht belegt, Zutatenliste prüfen` });
  if (rules.lactose && food?.unclear?.includes('lactose'))
    out.push({ level: 'review', rule: 'unknown', cls: 'intolerance', ingredient: name, key, text: `${name}: Laktosegehalt nicht belegt – Kennzeichnung prüfen` });
  if (rules.lactose && food?.lactose === 'high')
    out.push({ level: 'block', rule: 'lactose', cls: 'intolerance', ingredient: name, key, text: `${name}: laktosereich – laktosefreie oder pflanzliche Alternative verwenden` });
  if (rules.fructose && food?.fructose === 'high')
    out.push({ level: 'block', rule: 'fructose', cls: 'intolerance', ingredient: name, key, text: `${name}: fruktosereich – bei Fruktosemalabsorption meist ungünstig` });
  const diet = rules.diet ?? 'omni';
  if (diet !== 'omni') {
    const meat = food?.meat || porkOf(ing) === 'yes' || (!plantBased(ing) && has(n, ['fleisch', 'hähnchen', 'huhn', 'rind', 'pute', 'wurst', 'schinken', 'speck']));
    const fish = food?.fish || has(n, ['fisch', 'lachs', 'thunfisch', 'garnele', 'shrimp']);
    const animal = food?.animal || meat || fish || has(n, ['butter', 'käse', 'milch', 'sahne', 'quark', 'joghurt', 'honig']) && !food?.dairy;
    const label = diet === 'vegan' ? 'vegan' : diet === 'vegetarian' ? 'vegetarisch' : 'pescetarisch';
    const breaks = diet === 'pescetarian' ? meat : diet === 'vegetarian' ? meat || fish : animal || (food?.id === 'ei' && !food.claimed?.includes('vegan'));
    if (breaks) out.push({ level: 'block', rule: 'diet', cls: 'preference', ingredient: name, key, text: `${name}: nicht ${label}` });
    else if (diet === 'vegan' && food?.unclear?.includes('vegan')) out.push({ level: 'review', rule: 'unknown', cls: 'preference', ingredient: name, key, text: `${name}: nicht belegt, ob vegan` });
  }
  if (rules.histamine !== 'off') {
    const h = histamineOf(ing, rules);
    const why = !h.personal && food?.histamineNote ? ` (${food.histamineNote})` : '';
    if (h.state === 'no') out.push({ level: 'block', rule: 'histamine', cls: 'intolerance', ingredient: name, key, text: `${name}: ${h.personal ? 'für dich unverträglich' : 'meist histaminreich'}${why}` });
    else if (h.state === 'unclear')
      out.push({
        level: rules.histamine === 'strict' ? 'review' : 'info',
        rule: 'histamine',
        cls: 'intolerance',
        ingredient: name,
        key,
        text: `${name}: Verträglichkeit unklar${why}`,
      });
  } else {
    // Auch ohne Histaminmodus: persönlich als unverträglich markierte Zutaten werden ausgeschlossen.
    const personal = rules.tolerances[key];
    if (personal === 'no') out.push({ level: 'block', rule: 'histamine', cls: 'intolerance', ingredient: name, key, text: `${name}: für dich unverträglich` });
  }
  return out;
}

export interface RecipeCheck {
  /** ok = freigegeben · review = nicht automatisch einplanbar, prüfen · blocked = ausgeschlossen */
  status: 'ok' | 'review' | 'blocked';
  issues: Issue[];
  allergens: Allergen[];
  /** Hinweise zu Histamin, Lagerung, Fisch – unabhängig von der Freigabe */
  notes: string[];
}

export function checkRecipe(recipe: Recipe, rules: DietRules): RecipeCheck {
  const issues: Issue[] = [];
  const allergens = new Set<Allergen>();
  const notes = new Set<string>();
  for (const ing of recipe.ingredients) {
    issues.push(...checkIngredient(ing, rules).map((x) => ({ ...x, ingredientId: ing.id })));
    for (const a of allergensOf(ing)) allergens.add(a);
    const food = ingredientFood(ing);
    if (food?.fish) notes.add('Fisch nur bei bekannter Verträglichkeit und gesicherter Kühlkette – möglichst sehr frisch oder direkt tiefgekühlt.');
    if (food && ['haehnchen', 'pute', 'rind', 'rinderhack'].includes(food.id) && rules.histamine !== 'off')
      notes.add('Fleisch frisch kaufen und zügig verarbeiten; Reste schnell kühlen.');
  }
  if ((recipe.tags.includes('Glutenfrei') || recipe.catOverrides?.glutenFree === true) && recipe.ingredients.some((i) => glutenOf(i) === 'contains'))
    issues.push({ level: 'block', rule: 'tag', text: 'Als „Glutenfrei“ markiert, enthält aber glutenhaltige Zutaten' });
  const status: RecipeCheck['status'] = issues.some((i) => i.level === 'block')
    ? 'blocked'
    : issues.some((i) => i.level === 'review')
      ? 'review'
      : 'ok';
  if (rules.histamine !== 'off') notes.add(HISTAMINE_STORAGE_NOTE);
  return { status, issues: dedupe(issues), allergens: [...allergens], notes: [...notes] };
}

const dedupe = (issues: Issue[]) => {
  const seen = new Set<string>();
  return issues.filter((i) => (seen.has(i.text) ? false : (seen.add(i.text), true)));
};

/** Darf der automatische Planer dieses Rezept vorschlagen? */
export const autoPlannable = (recipe: Recipe, rules: DietRules) => checkRecipe(recipe, rules).status === 'ok';

export const allergenText = (a: Allergen[]) => (a.length ? a.map((x) => ALLERGEN_LABEL[x]).join(', ') : 'keine der Hauptallergene erkannt');

export const STATUS_LABEL: Record<RecipeCheck['status'], string> = {
  ok: 'Passt zu deinem Profil',
  review: 'Bitte prüfen – wird nicht automatisch eingeplant',
  blocked: 'Ausgeschlossen für dein Profil',
};

// ---------- feste Hinweistexte ----------

export const GLUTEN_NOTE =
  'Glutenfrei: Weizen (auch Dinkel, Einkorn, Emmer), Roggen, Gerste und daraus hergestellte Produkte sind ausgeschlossen. Hafer nur, wenn ausdrücklich als glutenfrei gekennzeichnet. Bei Brühen, Gewürzmischungen, Saucen, Proteinpulvern und verarbeiteten Produkten Zutatenliste und Kennzeichnung prüfen. In der EU dürfen als „glutenfrei“ gekennzeichnete Lebensmittel höchstens 20 mg Gluten/kg enthalten (Durchführungsverordnung (EU) Nr. 828/2014).';
export const CELIAC_NOTE =
  'Bei Zöliakie zusätzlich Kreuzkontamination vermeiden: getrennte bzw. gründlich gereinigte Geräte, Arbeitsflächen, Toaster, Siebe und Utensilien verwenden.';
export const HISTAMINE_DISCLAIMER =
  'Prepmeup unterstützt die Ernährungsplanung, diagnostiziert aber keine Histaminintoleranz. Verträglichkeit hängt von Person, Menge, Verarbeitung, Reife, Lagerung und Frische ab – es gibt keine universelle Sicherheitsliste. Bei anhaltenden Beschwerden oder stark eingeschränkter Ernährung bitte fachliche Beratung (Ärztin/Arzt, Ernährungsfachkraft) einholen.';
export const HISTAMINE_STORAGE_NOTE =
  'Histaminarm: möglichst frisch zubereiten. Bereits gebildetes Histamin wird durch Einfrieren oder Erhitzen nicht entfernt – Reste rasch kühlen und nicht tagelang lagern.';

export const defaultRules = (): DietRules => ({
  strictGluten: false,
  celiac: false,
  histamine: 'off',
  noPork: false,
  preferPlantDairy: false,
  lowSugar: true,
  tolerances: {},
  blocked: [],
});

/** Alle Lebensmittel der Tabelle, deren Histamin-Voreinstellung nicht „ok“ ist – für die Verträglichkeitsliste. */
export const HISTAMINE_CANDIDATES = () =>
  Object.values(FOOD_BY_ID).filter((f) => f.histamine !== 'ok' || f.fish);

/** Profil-Helfer */
export const rulesOf = (p: Pick<Profile, 'rules'> & Partial<Pick<Profile, 'prefs' | 'intolerances'>>): DietRules => rulesFromProfile(p);
