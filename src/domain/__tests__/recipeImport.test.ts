import { alternativesFor, applyAlternative, profileVerdict, suggestAlternatives } from '../alternatives';
import { cardCategories, classifyRecipe, slotsOfKinds, suggestKinds } from '../classify';
import { recipeMicros } from '../nutrition';
import { defaultRules } from '../rules';
import { Ingredient, Recipe } from '../types';
import { cleanRecipeText, detectSource, draftFromText, extractUrl, importFromUrl, isoMinutes, parseRecipeHtml, pinterestTarget } from '../webImport';

const ing = (id: string, name: string, foodId: string | undefined, amount: number | undefined, unit: Ingredient['unit'] = 'g'): Ingredient => ({ id, name, foodId, amount, unit });
const recipe = (ingredients: Ingredient[], steps: string[] = [], servings = 2, title = 'Test'): Recipe => ({
  id: 'r1',
  title,
  servings,
  ingredients,
  steps,
  category: 'Sonstiges',
  mealTypes: ['lunch'],
  tags: [],
  favorite: false,
  createdAt: 0,
  updatedAt: 0,
});

const JSONLD = `<!doctype html><html><head>
<meta property="og:image" content="https://example.org/og.jpg">
<script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"WebPage","name":"x"},{"@type":"Recipe","name":"Linsen-Bolognese mit Vollkornnudeln","image":["https://example.org/a.jpg","https://example.org/b.jpg"],
"recipeYield":"4 Portionen","totalTime":"PT35M",
"recipeIngredient":["200 g Rote Linsen","400 g Gehackte Tomaten","1 Zwiebel","2 EL Olivenöl","250 g Vollkornnudeln","Salz nach Geschmack"],
"recipeInstructions":[{"@type":"HowToSection","name":"Sauce","itemListElement":[{"@type":"HowToStep","text":"Zwiebel würfeln und in Olivenöl andünsten."},{"@type":"HowToStep","text":"Linsen und Tomaten zugeben, 12 Minuten köcheln."}]},{"@type":"HowToStep","text":"Vollkornnudeln kochen &amp; mit der Sauce mischen."}]}]}</script>
</head><body></body></html>`;

describe('Import über Links', () => {
  it('erkennt Quelle und Link in geteiltem Text', () => {
    expect(detectSource('https://www.instagram.com/reel/abc123/')).toBe('instagram');
    expect(detectSource('https://pin.it/xyz')).toBe('pinterest');
    expect(detectSource('https://www.chefkoch.de/rezepte/1')).toBe('web');
    expect(extractUrl('Schau mal: https://example.org/rezept/linsen, lecker!')).toBe('https://example.org/rezept/linsen');
    expect(isoMinutes('PT1H20M')).toBe(80);
  });

  it('liest schema.org/Recipe (JSON-LD) vollständig aus', () => {
    const d = parseRecipeHtml(JSONLD, 'https://example.org/linsen');
    expect(d.title).toBe('Linsen-Bolognese mit Vollkornnudeln');
    expect(d.servings).toBe(4);
    expect(d.minutes).toBe(35);
    expect(d.ingredients).toHaveLength(6);
    expect(d.ingredients[0]).toMatchObject({ amount: 200, unit: 'g', foodId: 'linsen' });
    expect(d.steps).toEqual(['Zwiebel würfeln und in Olivenöl andünsten.', 'Linsen und Tomaten zugeben, 12 Minuten köcheln.', 'Vollkornnudeln kochen & mit der Sauce mischen.']);
    // passendstes Bild zuerst, weitere zur Auswahl
    expect(d.photoCandidates).toEqual(['https://example.org/a.jpg', 'https://example.org/b.jpg', 'https://example.org/og.jpg']);
    expect(d.site).toBe('example.org');
    // keine erfundene Menge für „Salz nach Geschmack“
    expect(d.ingredients[5].amount).toBeUndefined();
  });

  it('bereinigt Social-Media-Texte (Hashtags, Emojis, Aufrufe, Werbung, Einleitung)', () => {
    const raw = `Proteinpancakes 🥞🔥
Ihr habt mich so oft nach meinem Lieblingsfrühstück gefragt, heute zeige ich es euch endlich!
Zutaten:
- 50 g Haferflocken
- 150 g Magerquark 💪
- 1 Ei
Zubereitung:
1. Alles pürieren und 5 Minuten quellen lassen.
2. In einer Pfanne goldbraun ausbacken.
Speichere dir das Rezept! Link in Bio 👉 *Werbung* Rabattcode FIT20
#protein #fitfood @prepqueen`;
    const t = cleanRecipeText(raw);
    expect(t).not.toMatch(/#|@|🥞|Link in Bio|Rabattcode|Ihr habt/);
    const d = draftFromText(raw);
    expect(d.title).toBe('Proteinpancakes');
    expect(d.ingredients.map((i) => i.foodId)).toEqual(['haferflocken', 'magerquark', 'ei']);
    expect(d.steps).toHaveLength(2);
  });

  it('Instagram: Caption aus der Seitenbeschreibung', () => {
    const html = `<meta property="og:image" content="https://cdn.example/ig.jpg"><meta property="og:description" content="1.234 likes - koch on Instagram: &quot;Skyr-Bowl\nZutaten:\n200 g Skyr\n100 g Heidelbeeren\nZubereitung:\n1. Skyr in eine Schale geben und mit Heidelbeeren toppen.\n#bowl&quot;">`;
    const d = parseRecipeHtml(html, 'https://www.instagram.com/p/abc/');
    expect(d.from).toBe('instagram');
    expect(d.title).toBe('Skyr-Bowl');
    expect(d.ingredients.map((i) => i.foodId)).toEqual(['skyr', 'heidelbeeren']);
    expect(d.photoCandidates).toEqual(['https://cdn.example/ig.jpg']);
  });

  it('Pinterest: folgt dem Link zum Originalrezept', async () => {
    const pin = `<meta property="og:title" content="Linsen-Bolognese"><script>{"link":"https:\\/\\/example.org\\/linsen","images":"https://i.pinimg.com/x.jpg"}</script><meta property="og:image" content="https://i.pinimg.com/x.jpg">`;
    expect(pinterestTarget(pin)).toBe('https://example.org/linsen');
    const fakeFetch = (async (u: string) => ({ ok: true, status: 200, text: async () => (u.includes('pinterest') ? pin : JSONLD) })) as unknown as typeof fetch;
    const d = await importFromUrl('https://www.pinterest.de/pin/123/', { fetchImpl: fakeFetch });
    expect(d.from).toBe('pinterest');
    expect(d.ingredients).toHaveLength(6);
    expect(d.photoCandidates).toContain('https://i.pinimg.com/x.jpg');
  });

  it('gesperrter Zugriff → Fehler mit Teilergebnis statt erfundener Daten', async () => {
    const blocked = (async () => {
      throw new TypeError('Failed to fetch');
    }) as unknown as typeof fetch;
    await expect(importFromUrl('https://example.org/x', { fetchImpl: blocked })).rejects.toMatchObject({ reason: 'blocked' });
    const noRecipe = (async () => ({ ok: true, status: 200, text: async () => '<title>Blog</title><meta property="og:image" content="https://e.org/p.jpg">' })) as unknown as typeof fetch;
    await expect(importFromUrl('https://example.org/x', { fetchImpl: noRecipe })).rejects.toMatchObject({ reason: 'no-recipe', partial: { title: 'Blog' } });
  });
});

describe('Ernährungskategorien', () => {
  const bowl = recipe([ing('a', 'Rote Linsen', 'linsen', 120), ing('b', 'Spinat', 'spinat', 200), ing('c', 'Tofu', 'tofu', 200), ing('d', 'Olivenöl', 'olivenoel', 10)]);
  it('leitet Kategorien aus Zutaten und Nährwerten ab – nicht aus dem Titel', () => {
    const cats = Object.fromEntries(classifyRecipe({ ...bowl, title: 'Glutenfreier Schweinebraten' }).map((c) => [c.id, c.state]));
    expect(cats).toMatchObject({ vegan: 'yes', vegetarian: 'yes', meatless: 'yes', glutenFree: 'yes', lactoseFree: 'yes', highProtein: 'yes', ironRich: 'yes', lowSugar: 'yes' });
    expect(cardCategories(classifyRecipe(bowl)).map((c) => c.id)).not.toContain('vegetarian');
  });
  it('kennzeichnet nicht überprüfbare Eigenschaften als unklar', () => {
    const r = recipe([ing('a', 'Haferflocken', 'haferflocken', 80), ing('b', 'Geheimzutat XY', undefined, 20)]);
    const cats = Object.fromEntries(classifyRecipe(r).map((c) => [c.id, c.state]));
    expect(cats.glutenFree).toBe('unclear');
    expect(cats.vegan).toBe('unclear');
    expect(cats.lowSugar).toBe('unclear');
    expect(classifyRecipe(recipe([ing('a', 'Weizenmehl', 'weizenmehl', 200), ing('b', 'Milch', 'milch', 200, 'ml')])).find((c) => c.id === 'glutenFree')?.state).toBe('no');
  });
  it('Histamin nie als garantiert: Kategorie heißt „potenziell“', () => {
    const c = classifyRecipe(recipe([ing('a', 'Zucchini', 'zucchini', 200), ing('b', 'Reis', 'reis', 80)])).find((x) => x.id === 'histamineLow')!;
    expect(c.state).toBe('yes');
    expect(c.why).toMatch(/keine Garantie/);
  });
  it('Nutzerkorrektur hat Vorrang und ist erkennbar', () => {
    const c = classifyRecipe({ ...bowl, catOverrides: { highProtein: false } }).find((x) => x.id === 'highProtein')!;
    expect(c).toMatchObject({ state: 'no', manual: true });
  });
  it('fehlende Mikronährstoffdaten zählen nicht als 0', () => {
    const m = recipeMicros(recipe([ing('a', 'Proteinpulver', 'proteinpulver', 30), ing('b', 'Spinat', 'spinat', 100), ing('c', 'Salz', 'jodsalz', undefined)]));
    expect(m.gaps).toEqual(['Proteinpulver']);
    expect(m.incomplete.length).toBeGreaterThan(0);
    expect(m.perServing.iron).toBeCloseTo(1.35, 1);
  });
});

describe('Rezeptarten', () => {
  it('schlägt passende Arten vor und leitet die Mahlzeiten ab', () => {
    expect(suggestKinds(recipe([ing('a', 'Haferflocken', 'haferflocken', 60), ing('b', 'Banane', 'banane', 1, 'Stück')], [], 1, 'Overnight Oats'))).toContain('breakfast');
    expect(suggestKinds(recipe([ing('a', 'Mehl', 'weizenmehl', 300)], [], 12, 'Schokoladenkuchen'))).toEqual(['cake']);
    expect(suggestKinds(recipe([ing('a', 'Linsen', 'linsen', 200), ing('b', 'Reis', 'reis', 160)], [], 2, 'Dal'))).toEqual(['lunch', 'dinner']);
    expect(suggestKinds(recipe([ing('a', 'Mehl', 'weizenmehl', 200)], [], 4, 'Spinat-Pfannkuchen'))).not.toContain('cake');
    expect(slotsOfKinds(['cake', 'breakfast', 'side'])).toEqual(['breakfast', 'snack']);
  });
});

describe('Zutatenalternativen', () => {
  const gf = { ...defaultRules(), strictGluten: true };
  const pancakes = recipe(
    [ing('m', 'Weizenmehl', 'weizenmehl', 200), ing('k', 'Milch', 'milch', 300, 'ml'), ing('e', 'Eier', 'ei', 2, 'Stück'), ing('s', 'Sahne', 'sahne', 100, 'ml')],
    ['Weizenmehl und Milch verrühren.', 'Eier unterrühren, Sahne zugeben und ausbacken.'],
  );
  it('Weizenmehl → glutenfreie Mischung, Reis- oder Buchweizenmehl', () => {
    const alts = alternativesFor(pancakes.ingredients[0], gf).map((a) => a.foodId);
    expect(alts.slice(0, 3)).toEqual(['mehl_gf', 'reismehl', 'buchweizenmehl']);
  });
  it('Laktose: Milch → laktosefrei/Mandel/Soja; Sahne → laktosefrei/Kochcreme', () => {
    const r = { ...defaultRules(), lactose: true };
    expect(alternativesFor(pancakes.ingredients[1], r).map((a) => a.foodId).slice(0, 3)).toEqual(['milch_lf', 'mandeldrink', 'sojadrink']);
    expect(alternativesFor(pancakes.ingredients[3], r).map((a) => a.foodId).slice(0, 2)).toEqual(['sahne_lf', 'kochcreme']);
  });
  it('berücksichtigt alle Regeln: Sojaallergie + Milchallergie schließen passende Alternativen aus', () => {
    const r = { ...defaultRules(), allergies: ['milk' as const, 'soy' as const] };
    const milk = alternativesFor(pancakes.ingredients[1], r).map((a) => a.foodId);
    expect(milk).not.toContain('milch_lf');
    expect(milk).not.toContain('sojadrink');
    expect(milk).toContain('mandeldrink');
  });
  it('passt Menge, Einheit und Schritte an (1 Ei → 10 g Leinsamen + 30 ml Wasser)', () => {
    const vegan = { ...defaultRules(), diet: 'vegan' as const };
    const s = suggestAlternatives(pancakes, vegan).find((x) => x.ingredientId === 'e')!;
    expect(s.options[0].original).toBe(true);
    const lein = s.options.find((o) => o.foodId === 'leinsamen')!;
    expect(lein).toMatchObject({ amount: 20, unit: 'g' });
    const r2 = applyAlternative(pancakes, 'e', lein);
    expect(r2.ingredients.find((i) => i.foodId === 'leinsamen')?.amount).toBe(20);
    expect(r2.ingredients.find((i) => i.foodId === 'wasser')?.amount).toBe(60);
    expect(r2.steps[0]).toMatch(/Lein-Ei vorbereiten/);
    expect(r2.steps[2]).toMatch(/Leinsamen unterrühren/);
    // Original bleibt unverändert
    expect(pancakes.ingredients).toHaveLength(4);
  });
  it('Butter → Öl mit 80 % der Menge', () => {
    const r = recipe([ing('b', 'Butter', 'butter', 100)], ['Butter schmelzen.']);
    const alt = alternativesFor(r.ingredients[0], { ...defaultRules(), diet: 'vegan' }).find((a) => a.foodId === 'rapsoel')!;
    expect(alt.amount).toBe(80);
    expect(applyAlternative(r, 'b', alt).steps[0]).toMatch(/^Rapsöl schmelzen\. \(Öl statt Butter/);
  });
  it('Profilstatus in vier Stufen', () => {
    expect(profileVerdict(pancakes, defaultRules()).status).toBe('fits');
    expect(profileVerdict(pancakes, gf).status).toBe('adapt');
    expect(profileVerdict(recipe([ing('x', 'Geheimzutat', undefined, 10)]), gf).status).toBe('check');
    const celiac = profileVerdict(pancakes, { ...gf, celiac: true });
    expect(celiac.safety.join(' ')).toMatch(/Zöliakie/);
    const allergy = profileVerdict(recipe([ing('n', 'Erdnüsse', 'erdnuesse', 30)]), { ...defaultRules(), allergies: ['peanuts'] });
    expect(allergy.status).toBe('adapt');
    expect(allergy.safety.join(' ')).toMatch(/Kreuzkontakt/);
  });
});
