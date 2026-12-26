/**
 * Automatische Ernährungskategorien und Rezeptarten.
 *
 * Kategorien werden ausschließlich aus Zutaten, Mengen und berechneten Nährwerten abgeleitet –
 * nie aus Rezeptname oder Beschreibung. Jede Kategorie ist „ja“, „nein“ oder „unklar“
 * (nicht eindeutig überprüfbar), jeweils mit nachvollziehbarer Begründung.
 *
 * Kriterien (angelehnt an die EU-Health-Claims-Verordnung 1924/2006, auf Portion/Gericht übertragen):
 *  - Proteinreich: ≥ 20 % der Energie aus Protein
 *  - Ballaststoffreich: ≥ 3 g Ballaststoffe je 100 kcal
 *  - Zuckerarm: ≤ 5 g Zucker je 100 g Gericht
 *  - Eisenreich: ≥ 30 % des Referenzwerts (NRV 14 mg) je Portion, also ≥ 4,2 mg
 *  - Glutenfrei / Laktosefrei / Vegetarisch / Vegan / Fleischlos: alle Zutaten erkannt und passend
 *  - Histaminarm: nur „potenziell“ – keine Zutat als histaminreich bekannt, keine unklaren Zutaten;
 *    Frische, Lagerung und individuelle Verträglichkeit bleiben entscheidend.
 */
import { FOOD_BY_ID } from './foods';
import { recipeMicros, recipeNutrition } from './nutrition';
import { glutenOf, histamineDefault, ingredientFood } from './rules';
import { Recipe, Slot } from './types';
import { gramsOf } from './units';

export type CatId = 'glutenFree' | 'lactoseFree' | 'histamineLow' | 'highProtein' | 'highFiber' | 'lowSugar' | 'ironRich' | 'vegetarian' | 'vegan' | 'meatless';
export const CAT_IDS: CatId[] = ['highProtein', 'vegetarian', 'vegan', 'meatless', 'glutenFree', 'lactoseFree', 'histamineLow', 'highFiber', 'lowSugar', 'ironRich'];
export const CAT_LABEL: Record<CatId, string> = {
  glutenFree: 'Glutenfrei',
  lactoseFree: 'Laktosefrei',
  histamineLow: 'Histaminarm*',
  highProtein: 'Proteinreich',
  highFiber: 'Ballaststoffreich',
  lowSugar: 'Zuckerarm',
  ironRich: 'Eisenreich',
  vegetarian: 'Vegetarisch',
  vegan: 'Vegan',
  meatless: 'Fleischlos',
};
export const CAT_CRITERIA: Record<CatId, string> = {
  glutenFree: 'Alle Zutaten erkannt und ohne Gluten (Hafer nur mit Kennzeichnung „glutenfrei“).',
  lactoseFree: 'Keine laktosehaltigen Milchprodukte; laktosefreie und pflanzliche Produkte zählen.',
  histamineLow: '*Potenziell histaminverträglich: keine als histaminreich bekannte und keine unklare Zutat. Keine Garantie – Frische, Lagerung und individuelle Verträglichkeit entscheiden.',
  highProtein: 'Mindestens 20 % der Energie stammen aus Protein.',
  highFiber: 'Mindestens 3 g Ballaststoffe je 100 kcal.',
  lowSugar: 'Höchstens 5 g Zucker je 100 g Gericht (natürlicher und zugesetzter Zucker).',
  ironRich: 'Mindestens 4,2 mg Eisen je Portion (30 % des Referenzwerts).',
  vegetarian: 'Kein Fleisch und kein Fisch.',
  vegan: 'Keine tierischen Zutaten (auch kein Ei, Milch, Honig).',
  meatless: 'Kein Fleisch; Fisch ist möglich.',
};

export type CatState = 'yes' | 'no' | 'unclear';
export interface CatResult {
  id: CatId;
  label: string;
  state: CatState;
  /** Begründung in einem Satz */
  why: string;
  /** vom Nutzer korrigiert */
  manual?: boolean;
  /** manuell gekennzeichnet, aber die Zutaten widersprechen (kein Badge, bis geklärt) */
  conflict?: boolean;
}

/**
 * Ernährungskennzeichnungen mit Badge. Ob automatisch erkannt oder manuell gewählt –
 * die Darstellung ist dieselbe (Badge-Grafik unter dem Rezeptnamen).
 */
export const DIET_CATS = ['glutenFree', 'lactoseFree', 'vegan'] as const;
export type DietCat = (typeof DIET_CATS)[number];
const DIET_TAG: Record<DietCat, string> = { glutenFree: 'glutenfrei', lactoseFree: 'laktosefrei', vegan: 'vegan' };
/** Freies Merkmal, das eine Ernährungskennzeichnung meint („Glutenfrei“, „vegan“ …) */
export const dietOfTag = (tag: string): DietCat | undefined => DIET_CATS.find((id) => DIET_TAG[id] === tag.trim().toLowerCase());

/**
 * Wirksame Nutzerangaben: gespeicherte Kennzeichnungen haben Vorrang; ältere Rezepte, bei denen
 * „Glutenfrei“, „Laktosefrei“ oder „Vegan“ als freies Merkmal gewählt wurde, gelten als manuell gekennzeichnet.
 */
export function effectiveOverrides(recipe: Pick<Recipe, 'catOverrides' | 'tags'>): Recipe['catOverrides'] {
  const fromTags: Partial<Record<CatId, boolean>> = {};
  for (const t of recipe.tags ?? []) {
    const d = dietOfTag(t);
    if (d) fromTags[d] = true;
  }
  const all = { ...fromTags, ...(recipe.catOverrides ?? {}) };
  return Object.keys(all).length ? all : undefined;
}

const list = (xs: string[]) => [...new Set(xs)].slice(0, 3).join(', ') + (new Set(xs).size > 3 ? ' …' : '');

function byIngredients(recipe: Recipe, bad: (i: Recipe['ingredients'][number]) => boolean, unclear: (i: Recipe['ingredients'][number]) => boolean, okText: string, badText: string, unclearText: string): { state: CatState; why: string } {
  const b = recipe.ingredients.filter(bad).map((i) => i.name);
  if (b.length) return { state: 'no', why: `${badText}: ${list(b)}` };
  const u = recipe.ingredients.filter(unclear).map((i) => i.name);
  if (u.length) return { state: 'unclear', why: `${unclearText}: ${list(u)}` };
  return { state: 'yes', why: okText };
}

const unknownIng = (i: Recipe['ingredients'][number]) => !ingredientFood(i) && i.foodId !== 'wasser' && !!i.name.trim();

/** Ernährungskategorien eines Rezepts – Nutzerkorrekturen haben Vorrang. */
export function classifyRecipe(recipe: Recipe): CatResult[] {
  if (!recipe.ingredients.length) return CAT_IDS.map((id) => ({ id, label: CAT_LABEL[id], state: 'unclear', why: 'Noch keine Zutaten – nicht überprüfbar.' }));
  const nut = recipeNutrition({ ...recipe, manualPerServing: recipe.manualPerServing });
  const mic = recipeMicros(recipe);
  const ps = nut.perServing;
  const provisional = nut.provisional;
  const res: Record<CatId, { state: CatState; why: string }> = {} as never;
  const food = (i: Recipe['ingredients'][number]) => ingredientFood(i);

  res.glutenFree = byIngredients(
    recipe,
    (i) => glutenOf(i) === 'contains',
    (i) => glutenOf(i) !== 'free',
    'Alle Zutaten ohne Gluten.',
    'Enthält Gluten',
    'Nicht eindeutig (Kennzeichnung prüfen)',
  );
  res.lactoseFree = byIngredients(
    recipe,
    (i) => food(i)?.lactose === 'high',
    (i) => unknownIng(i) || (!!food(i)?.composite && !food(i)?.claimed?.includes('lactoseFree')) || !!food(i)?.unclear?.includes('lactose') || (food(i)?.dairy === 'animal' && food(i)?.lactose !== 'low' && food(i)?.lactose !== 'high'),
    'Keine laktosehaltigen Zutaten.',
    'Enthält Laktose',
    'Geringe Laktosemengen möglich, Zusammensetzung unbekannt oder Zutat nicht erkannt',
  );
  res.histamineLow = byIngredients(
    recipe,
    (i) => histamineDefault(i) === 'no',
    (i) => histamineDefault(i) === 'unclear',
    'Potenziell verträglich – frisch zubereiten; keine Garantie.',
    'Meist histaminreich',
    'Verträglichkeit unklar',
  );
  const meat = (i: Recipe['ingredients'][number]) => !!food(i)?.meat;
  const fish = (i: Recipe['ingredients'][number]) => !!food(i)?.fish;
  const animal = (i: Recipe['ingredients'][number]) => !!food(i)?.animal;
  res.meatless = byIngredients(recipe, meat, unknownIng, 'Ohne Fleisch.', 'Enthält Fleisch', 'Zutat nicht erkannt');
  res.vegetarian = byIngredients(recipe, (i) => meat(i) || fish(i), unknownIng, 'Ohne Fleisch und Fisch.', 'Enthält Fleisch/Fisch', 'Zutat nicht erkannt');
  res.vegan = byIngredients(
    recipe,
    animal,
    (i) => !food(i)?.claimed?.includes('vegan') && (unknownIng(i) || !!food(i)?.composite || !!food(i)?.unclear?.includes('vegan') || ['proteinpulver', 'gemuesebruehe', 'currypaste'].includes(i.foodId ?? '')),
    'Rein pflanzlich.',
    'Tierische Zutaten',
    'Nicht eindeutig (Zusammensetzung des Produkts prüfen)',
  );

  // Nährwertbasierte Kategorien
  const kcal = ps.kcal;
  const pShare = kcal > 0 ? (ps.protein * 4) / kcal : 0;
  res.highProtein =
    provisional || kcal <= 0
      ? { state: 'unclear', why: 'Nährwerte unvollständig – nicht eindeutig überprüfbar.' }
      : pShare >= 0.2
        ? { state: 'yes', why: `${Math.round(pShare * 100)} % der Energie aus Protein.` }
        : { state: 'no', why: `${Math.round(pShare * 100)} % der Energie aus Protein (ab 20 %).` };
  const fPer100 = kcal > 0 ? (ps.fiber / kcal) * 100 : 0;
  res.highFiber =
    provisional || kcal <= 0 || nut.unknown.includes('fiber')
      ? { state: 'unclear', why: 'Nährwerte unvollständig – nicht eindeutig überprüfbar.' }
      : fPer100 >= 3
        ? { state: 'yes', why: `${fPer100.toFixed(1).replace('.', ',')} g Ballaststoffe je 100 kcal.` }
        : { state: 'no', why: `${fPer100.toFixed(1).replace('.', ',')} g Ballaststoffe je 100 kcal (ab 3 g).` };
  // Zucker je 100 g Gericht
  let grams = 0;
  let gramsKnown = true;
  for (const i of recipe.ingredients) {
    const g = i.amount === undefined ? undefined : gramsOf(i.amount, i.unit, FOOD_BY_ID[i.foodId ?? ''], i.unitSize).grams;
    if (g === undefined) gramsKnown = false;
    else grams += g;
  }
  const sugarTotal = mic.perServing.sugar * Math.max(1, recipe.servings || 1);
  const sugar100 = grams > 0 ? (sugarTotal / grams) * 100 : 0;
  res.lowSugar =
    mic.gaps.length || !gramsKnown || grams <= 0
      ? sugar100 > 5 && grams > 0
        ? { state: 'no', why: `Mindestens ${sugar100.toFixed(1).replace('.', ',')} g Zucker je 100 g.` }
        : { state: 'unclear', why: `Zuckergehalt nicht vollständig berechenbar${mic.gaps.length ? ` (${list(mic.gaps)})` : ''}.` }
      : sugar100 <= 5
        ? { state: 'yes', why: `${sugar100.toFixed(1).replace('.', ',')} g Zucker je 100 g.` }
        : { state: 'no', why: `${sugar100.toFixed(1).replace('.', ',')} g Zucker je 100 g (bis 5 g).` };
  const fe = mic.perServing.iron;
  res.ironRich =
    fe >= 4.2
      ? { state: 'yes', why: `${fe.toFixed(1).replace('.', ',')} mg Eisen je Portion${mic.gaps.length ? ' (mindestens)' : ''}.` }
      : mic.gaps.length
        ? { state: 'unclear', why: `Eisengehalt unvollständig (${list(mic.gaps)}).` }
        : { state: 'no', why: `${fe.toFixed(1).replace('.', ',')} mg Eisen je Portion (ab 4,2 mg).` };

  // Ausdrückliche Kennzeichnung im Zutatennamen (nicht unabhängig zertifiziert) sichtbar begründen
  for (const k of DIET_CATS) {
    const named = recipe.ingredients.filter((i) => food(i)?.claimed?.includes(k)).map((i) => i.name.trim());
    if (named.length && res[k].state === 'yes') res[k] = { ...res[k], why: `${res[k].why} ${list(named)}: laut Kennzeichnung ${DIET_TAG[k]}.` };
  }
  // Logik: vegan ⇒ vegetarisch ⇒ fleischlos
  if (res.vegan.state === 'yes' && res.vegetarian.state !== 'yes') res.vegetarian = { state: 'yes', why: 'Rein pflanzlich.' };
  const overrides = effectiveOverrides(recipe);
  return CAT_IDS.map((id) => {
    // Bestätigen („Ja“) nur bei offenen Merkmalen – eindeutige Einstufungen (z. B. Ei ⇒ nicht vegan) haben Vorrang.
    // Ausschließen („Nein“) ist immer möglich (strenger als automatisch).
    const o = overrides?.[id];
    if (o === false && res[id].state !== 'no') return { id, label: CAT_LABEL[id], state: 'no', why: `Von dir ausgeschlossen. Automatisch: ${res[id].why}`, manual: true };
    if (o === true && res[id].state === 'unclear') return { id, label: CAT_LABEL[id], state: 'yes', why: `Von dir geprüft und bestätigt. Automatisch: ${res[id].why}`, manual: true };
    // Widerspruch: manuell gekennzeichnet, Zutaten sprechen dagegen ⇒ kein Badge, Hinweis beim Bearbeiten
    if (o === true && res[id].state === 'no') return { id, label: CAT_LABEL[id], state: 'no', why: res[id].why, manual: true, conflict: true };
    return { id, label: CAT_LABEL[id], ...res[id] };
  });
}

/** Bestätigte, zutreffende Merkmale (Übersicht und Detailseite) – offene Merkmale erscheinen nur beim Bearbeiten. */
export const confirmedCategories = (cats: CatResult[]): CatResult[] => cardCategories(cats);

/** Badges auf Rezeptkarte und Detailseite: nur bestätigt glutenfrei, vegan, laktosefrei (jeweils einzeln geprüft). */
export const LABEL_CATS: CatId[] = ['glutenFree', 'vegan', 'lactoseFree'];
export const confirmedLabels = (cats: CatResult[]): CatResult[] => LABEL_CATS.map((id) => cats.find((c) => c.id === id)).filter((c): c is CatResult => c?.state === 'yes');

/** Offene Merkmale (nicht eindeutig) – werden beim Bearbeiten geprüft. */
export const openCategories = (cats: CatResult[]): CatResult[] => cats.filter((c) => c.state === 'unclear');

/** Zutaten-Fingerabdruck: ändert er sich, werden bestätigte offene Merkmale neu geprüft. */
export const ingredientsKey = (r: Pick<Recipe, 'ingredients'>): string =>
  r.ingredients.map((i) => [i.name.trim().toLowerCase(), i.foodId ?? '', i.amount ?? '', i.unit, i.glutenFreeConfirmed ? 1 : 0].join('|')).join(';');

/**
 * Nach Änderungen an den Zutaten: Nutzerangaben bleiben erhalten – nie stillschweigend überschreiben.
 * Widerspricht eine neue Zutat einer manuellen Kennzeichnung, wird das als Konflikt angezeigt (ohne Badge),
 * bis die Zutat oder die Kennzeichnung geändert wird.
 */
export function recheckOverrides(_prev: Pick<Recipe, 'ingredients'> | undefined, next: Pick<Recipe, 'ingredients' | 'catOverrides'>): Recipe['catOverrides'] {
  return next.catOverrides;
}

/** Ernährungskennzeichnungen, deren manuelle Auswahl den Zutaten widerspricht */
export const dietConflicts = (cats: CatResult[]): CatResult[] => cats.filter((c) => c.conflict && (DIET_CATS as readonly string[]).includes(c.id));

/** Für die Karte: nur zutreffende Kategorien, redundante weglassen (vegan ⇒ vegetarisch ⇒ fleischlos). */
export function cardCategories(cats: CatResult[]): CatResult[] {
  const yes = new Set(cats.filter((c) => c.state === 'yes').map((c) => c.id));
  return cats.filter((c) => c.state === 'yes' && !(c.id === 'vegetarian' && yes.has('vegan')) && !(c.id === 'meatless' && (yes.has('vegetarian') || yes.has('vegan'))));
}

// ---------- Rezeptarten ----------

export type RecipeKind = 'breakfast' | 'lunch' | 'dinner' | 'snack' | 'salad' | 'dip' | 'platter' | 'cake' | 'dessert' | 'pastry' | 'drink' | 'side' | 'finger' | 'lunchbox';
export const KINDS: RecipeKind[] = ['breakfast', 'lunch', 'dinner', 'snack', 'salad', 'dip', 'platter', 'cake', 'dessert', 'pastry', 'drink', 'side', 'finger', 'lunchbox'];
export const KIND_LABEL: Record<RecipeKind, string> = {
  breakfast: 'Frühstück',
  lunch: 'Mittagessen',
  dinner: 'Abendessen',
  snack: 'Snack',
  salad: 'Salat',
  dip: 'Dips & Aufstriche',
  platter: 'Snackplatte & Buffet',
  cake: 'Kuchen',
  dessert: 'Dessert',
  pastry: 'Gebäck',
  drink: 'Getränke',
  side: 'Beilagen',
  finger: 'Fingerfood',
  lunchbox: 'Brotdose / Lunchbox',
};
export const KIND_ICON: Record<RecipeKind, string> = {
  breakfast: 'sunny-outline',
  lunch: 'restaurant-outline',
  dinner: 'moon-outline',
  snack: 'nutrition-outline',
  salad: 'leaf-outline',
  dip: 'color-fill-outline',
  platter: 'grid-outline',
  cake: 'pie-chart-outline',
  dessert: 'ice-cream-outline',
  pastry: 'cafe-outline',
  drink: 'wine-outline',
  side: 'leaf-outline',
  finger: 'hand-left-outline',
  lunchbox: 'briefcase-outline',
};

/** Welche Mahlzeiten im Wochenplan eine Rezeptart abdeckt. Beilagen werden nicht allein eingeplant. */
export const KIND_SLOTS: Record<RecipeKind, Slot[]> = {
  breakfast: ['breakfast'],
  lunch: ['lunch'],
  dinner: ['dinner'],
  snack: ['snack'],
  salad: ['lunch', 'dinner'],
  dip: ['snack'],
  platter: ['snack'],
  cake: ['snack'],
  dessert: ['snack'],
  pastry: ['snack'],
  drink: ['snack'],
  side: [],
  finger: ['snack'],
  lunchbox: ['lunch'],
};
export const slotsOfKinds = (kinds: RecipeKind[]): Slot[] => {
  const out = new Set<Slot>();
  for (const k of kinds) KIND_SLOTS[k].forEach((s) => out.add(s));
  return (['breakfast', 'lunch', 'dinner', 'snack'] as Slot[]).filter((s) => out.has(s));
};
/** Bestehende Rezepte ohne Rezeptart: aus den Mahlzeiten ableiten */
export const kindsFromSlots = (slots: Slot[]): RecipeKind[] => slots.map((s) => s as RecipeKind);
export const kindsOf = (r: Pick<Recipe, 'kinds' | 'mealTypes'>): RecipeKind[] => (r.kinds?.length ? r.kinds : kindsFromSlots(r.mealTypes));

const T = (title: string, re: RegExp) => re.test(title.toLowerCase());

/** Kein Kuchen, obwohl „kuchen“, „torte“ oder „cake“ im Namen steckt (Pfannengerichte, Herzhaftes, Einzelportionen). */
const NOT_CAKE = /pfannkuchen|eierkuchen|reibekuchen|kartoffelkuchen|flammkuchen|tarte flamb[ée]e|fischkuchen|tortellini|tortelloni|pancakes?|cupcakes?|mug ?cakes?|tassenkuchen|fishcakes?|crab ?cakes?|rice ?cakes?|cake ?pops?|reiswaffel/g;
const CAKE_WORDS = /kuchen|torte|cake|brownie|blondie|bananenbrot|banana ?bread|gugelhupf|guglhupf|kugelhopf|napfkuchen|tarte\b|biskuit(rolle|boden|roulade|kuchen)|bienenstich|donauwelle|frankfurter kranz|eierschecke|baumkuchen|savarin|bundt/;

/** Rezeptname deutet auf einen ganzen Kuchen hin (Grundlage für „1 Kuchen = 12 Stücke“). */
export const isCakeTitle = (title: string): boolean => CAKE_WORDS.test(title.toLowerCase().replace(NOT_CAKE, ''));

/**
 * Vorschlag für Rezeptarten (der Nutzer bestätigt oder ändert). Rezeptarten dürfen sich am Titel
 * orientieren – sie sind keine Ernährungseigenschaft.
 */
export function suggestKinds(recipe: Pick<Recipe, 'title' | 'ingredients' | 'servings' | 'steps'>): RecipeKind[] {
  const t = recipe.title;
  const ids = new Set(recipe.ingredients.map((i) => i.foodId ?? ''));
  const out = new Set<RecipeKind>();
  if (T(t, /smoothie|shake|latte|drink|limo|saft|tee\b|eistee|kakao(getränk)?\b|golden milk|lassi/)) out.add('drink');
  if (isCakeTitle(t)) out.add('cake');
  if (T(t, /muffin|keks|cookie|plätzchen|brötchen|croissant|scone|zimtschnecke|waffel|brot\b|bagel|hefezopf|gebäck/)) out.add('pastry');
  if (T(t, /dessert|pudding|mousse|tiramisu|panna cotta|crumble|nicecream|(?<![rpw])eis\b|creme\b|parfait|kompott/)) out.add('dessert');
  if (T(t, /porridge|oats|overnight|granola|müsli|muesli|pancake|pfannkuchen|omelett|rührei|frühstück|breakfast|french toast|chia ?pudding|bowl mit (skyr|quark|joghurt)/)) out.add('breakfast');
  if (T(t, /energy ?balls?|riegel|bites|kugeln|snack|cracker|chips/)) out.add('snack');
  if (T(t, /dips?\b|hummus|aufstrich|guacamole|tzatziki|baba ?ganoush|muhammara|aioli/)) out.add('dip');
  if (T(t, /salat(?!e?dressing)/) && !T(t, /salatdressing|dressing/)) out.add('salad');
  if (T(t, /platte|board\b|charcuterie|grazing|snackbrett|käsebrett|buffet|antipasti/)) out.add('platter');
  if (T(t, /beilage|püree|ofengemüse|kartoffelsalat|krautsalat|gurkensalat|reis\b|rotkohl|side/)) out.add('side');
  if (T(t, /fingerfood|spieß|spiess|häppchen|mini[- ]|röllchen|wraps? ?bites|muffins? herzhaft|pizzaschnecken|frikadelle|bällchen/)) out.add('finger');
  if (T(t, /lunchbox|brotdose|meal ?prep|wrap|salat to go|pastasalat|nudelsalat|bowl/)) out.add('lunchbox');
  if (out.size === 0 || [...out].every((k) => k === 'lunchbox' || k === 'side' || k === 'salad')) {
    const n = recipeNutrition({ ...(recipe as Recipe), manualPerServing: undefined }).perServing;
    const sweet = [...ids].some((id) => FOOD_BY_ID[id]?.addedSugar || ['banane', 'beeren', 'heidelbeeren', 'datteln'].includes(id));
    const breakfasty = ['haferflocken', 'haferflocken_gf', 'skyr', 'magerquark', 'joghurt', 'hirseflocken', 'chiasamen'].some((id) => ids.has(id));
    if (breakfasty && sweet) out.add('breakfast');
    else if (n.kcal > 0 && n.kcal < 250 && sweet) out.add('snack');
    else if (n.kcal >= 300 || n.protein >= 15) {
      out.add('lunch');
      out.add('dinner');
    } else if (out.size === 0) out.add('snack');
  }
  return KINDS.filter((k) => out.has(k));
}
