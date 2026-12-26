/**
 * Funktionale Anpassungen: automatische Altersberechnung, Mehrfachauswahl bei Zielen,
 * zusätzliche Maßeinheiten (Nährwerte, Portionen, Import, Einkauf).
 */
import { SEED_RECIPES } from '../__fixtures__/recipes';
import { effectiveGoal, goalConflict, bodyGoalsOf, lifeGoalsOf, needsPrimary, planningWeights, withGoals, goalSummary } from '../goals';
import { parseIngredientLine } from '../instagram';
import { computeNeeds, recommendedSettings } from '../needs';
import { ingredientNutrition, recipeNutrition, scaleIngredients } from '../nutrition';
import { ageFrom, currentAge, withCurrentAge } from '../person';
import { generateWeek } from '../planner';
import { buildShoppingList } from '../shopping';
import { familyOf } from '../../store/family';
import { Ingredient, Profile, Recipe, Unit } from '../types';
import { fmtAmount, fmtFraction, gramsOf, parseAmount, unitLabel } from '../units';
import { FOOD_BY_ID } from '../foods';
import { defaultProfile } from '../../store/store';
import { parseGermanDate } from '../person';

const base: Profile = { ...defaultProfile, name: 'Alex', sex: 'male', age: 34, weightKg: 80, heightCm: 180, activityLevel: 'moderate', onboarded: true };

describe('Automatische Altersberechnung', () => {
  test('Alter aus dem Geburtsdatum – Geburtstag heute, morgen, gestern', () => {
    const today = new Date(2026, 11, 17);
    expect(ageFrom('1990-12-17', 0, today)).toBe(36); // heute Geburtstag
    expect(ageFrom('1990-12-18', 0, today)).toBe(35); // morgen
    expect(ageFrom('1990-12-16', 0, today)).toBe(36); // gestern
    expect(ageFrom('2024-02-29', 0, new Date(2027, 1, 28))).toBe(2); // Schaltjahr: noch nicht 3
    expect(ageFrom('2024-02-29', 0, new Date(2027, 2, 1))).toBe(3);
  });

  test('künftige Geburtstage: das Alter bleibt ohne Eingabe aktuell', () => {
    const p = { age: 35, birthDate: '1990-12-18' };
    expect(currentAge(p, new Date(2026, 11, 17))).toBe(35);
    expect(currentAge(p, new Date(2026, 11, 18))).toBe(36);
    expect(withCurrentAge(p, new Date(2026, 11, 18)).age).toBe(36);
    // ohne Geburtsdatum bleibt das gespeicherte Alter
    expect(currentAge({ age: 41 }, new Date(2026, 11, 18))).toBe(41);
  });

  test('Geburtsdatum wird geprüft: kein 31.02., keine Zukunft', () => {
    const today = new Date(2026, 11, 17);
    expect(parseGermanDate('14.03.1990', today)).toBe('1990-03-14');
    expect(parseGermanDate('1.2.2020', today)).toBe('2020-02-01');
    expect(parseGermanDate('31.02.2000', today)).toBeUndefined();
    expect(parseGermanDate('01.01.2027', today)).toBeUndefined();
  });

  test('Bedarf nutzt das errechnete Alter (Grundumsatz −5 kcal je Lebensjahr)', () => {
    const stale: Profile = { ...base, age: 20, birthDate: '1980-01-01' }; // gespeichertes Alter veraltet
    const fresh: Profile = { ...base, age: currentAge(stale), birthDate: '1980-01-01' };
    expect(computeNeeds(stale).kcalMaintenance).toBe(computeNeeds(fresh).kcalMaintenance);
    expect(computeNeeds(stale).explain.find((e) => e.key === 'kcal')!.calc).toContain(`5 × ${currentAge(stale)}`);
  });

  test('Kinderprofile in der Familie: Alter und Altersgruppe aus dem Geburtsdatum', () => {
    const child: Profile = { ...defaultProfile, name: 'Mia', age: 3, birthDate: '2019-06-01', weightKg: 22, onboarded: true };
    const fam = familyOf({
      meta: { id: 'f', name: 'F', ownerUid: 'u', adminUids: ['u'], memberUids: ['u'], createdAt: 1, updatedAt: 1 },
      members: { mia: { id: 'mia', name: 'Mia', role: 'child', status: 'active', perms: { plan: false, shopping: false, recipes: false } } as never },
      childProfiles: { mia: child },
    })!;
    const mia = fam.members.find((m) => m.id === 'mia')!;
    expect(mia.childProfile!.age).toBe(currentAge(child));
    expect(mia.childProfile!.age).toBeGreaterThanOrEqual(7);
    // Kinder: Bedarf nach Altersgruppe, kein Erwachsenen-Defizit
    expect(computeNeeds(mia.childProfile!).child).toBe(true);
  });
});

describe('Mehrfachauswahl bei Zielen', () => {
  test('mehrere Ziele gleichzeitig: Muskelaufbau + Gewicht halten + gesund + Familie', () => {
    const g = withGoals(['muscle', 'maintain', 'healthy'], ['family']);
    expect(needsPrimary(g.bodyGoals!, g.primaryGoal)).toBe(false); // kein Widerspruch
    expect(g.goal).toBe('recomp'); // Muskelaufbau bei Gewichtserhalt
    const p = { ...base, ...g };
    const n = computeNeeds({ ...p, ...recommendedSettings(p) });
    expect(n.proteinFactor).toBeGreaterThanOrEqual(1.8);
    expect(n.proteinFactor).toBeLessThanOrEqual(2.2);
    expect(n.kcalAdjust).toBe(0); // kein Überschuss bei Gewichtserhalt
    expect(goalSummary(p)).toContain('Familienorganisation');
  });

  test('Familienorganisation widerspricht keinem Körperziel und ändert den Bedarf nicht', () => {
    const a = { ...base, ...withGoals(['lose'], []) };
    const b = { ...base, ...withGoals(['lose'], ['family', 'mealprep', 'saveTime', 'lessWaste', 'shopping', 'schoolFood', 'sportNutrition']) };
    expect(goalConflict(b.bodyGoals!)).toEqual([]);
    expect(computeNeeds({ ...b, ...recommendedSettings(b) }).protein).toBe(computeNeeds({ ...a, ...recommendedSettings(a) }).protein);
  });

  test('widersprüchliche Körperziele verlangen ein Hauptziel', () => {
    expect(goalConflict(['lose', 'gain'])).toEqual(['lose', 'gain']);
    expect(goalConflict(['muscle', 'lose']).sort()).toEqual(['lose', 'muscle']);
    expect(needsPrimary(['lose', 'gain'])).toBe(true);
    expect(needsPrimary(['lose', 'gain'], 'gain')).toBe(false);
    expect(effectiveGoal(['lose', 'gain'], 'gain')).toBe('gain');
    expect(effectiveGoal(['lose', 'muscle'], 'muscle')).toBe('recomp');
    // Hauptziel Reduktion mit Muskelaufbau: Protein im oberen Bereich
    const p = { ...base, activityLevel: 'light' as const, ...withGoals(['lose', 'muscle'], [], 'lose') };
    expect(p.goal).toBe('lose');
    expect(recommendedSettings(p).proteinFactor).toBe(1.6);
    // Hauptziel fällt weg, wenn der Widerspruch aufgelöst ist
    expect(withGoals(['gain'], [], 'lose').primaryGoal).toBeUndefined();
  });

  test('Sportliche Leistung: mehr Kohlenhydrate (Fett 25 %)', () => {
    const p = { ...base, ...withGoals(['performance'], ['sportNutrition']) };
    const n = computeNeeds({ ...p, ...recommendedSettings(p) });
    expect(n.explain.find((e) => e.key === 'fat')!.calc).toContain('25 %');
    const m = { ...base, ...withGoals(['maintain'], []) };
    expect(n.carbs).toBeGreaterThan(computeNeeds({ ...m, ...recommendedSettings(m) }).carbs - 1);
  });

  test('ältere Profile mit Einzelziel werden übernommen', () => {
    expect(bodyGoalsOf({ goal: 'recomp' })).toEqual(['muscle', 'maintain']);
    expect(bodyGoalsOf({ goal: 'family' })).toEqual(['healthy']);
    expect(lifeGoalsOf({ goal: 'family' })).toEqual(['family']);
    expect(bodyGoalsOf({ goal: 'lose' })).toEqual(['lose']);
  });

  test('Ziele wirken auf die automatische Wochenplanung (Zeit sparen → schnellere Rezepte)', () => {
    const recipes: Recipe[] = SEED_RECIPES.map((r, i) => ({ ...r, minutes: i % 2 ? 15 : 60 }));
    const avg = (p: Profile) => {
      let sum = 0;
      let n = 0;
      for (let seed = 0; seed < 6; seed++) {
        const plan = generateWeek({ recipes, profile: p, pantry: [], packs: {}, weekStart: '2026-12-14', seed: String(seed) });
        for (const e of plan.entries) {
          sum += recipes.find((r) => r.id === e.recipeId)!.minutes!;
          n++;
        }
      }
      return sum / n;
    };
    const plain = { ...base, ...withGoals(['maintain'], []) };
    const quick = { ...base, ...withGoals(['maintain'], ['saveTime']) };
    expect(planningWeights(quick).quick).toBe(1);
    expect(avg(quick)).toBeLessThan(avg(plain));
  });
});

describe('Zusätzliche Maßeinheiten', () => {
  const ing = (name: string, amount: number, unit: Unit, foodId?: string, extra: Partial<Ingredient> = {}): Ingredient => ({ id: name + unit, name, amount, unit, foodId, ...extra });

  test('Mengen: ganze Zahlen, Dezimalzahlen und Brüche', () => {
    expect(parseAmount('2')).toBe(2);
    expect(parseAmount('0,5')).toBe(0.5);
    expect(parseAmount('1.25')).toBe(1.25);
    expect(parseAmount('½')).toBe(0.5);
    expect(parseAmount('1/2')).toBe(0.5);
    expect(parseAmount('1 1/2')).toBe(1.5);
    expect(parseAmount('1½')).toBe(1.5);
    expect(parseAmount('eine')).toBe(1);
    expect(parseAmount('2-3')).toBeUndefined();
    expect(parseAmount('abc')).toBeUndefined();
  });

  test('Anzeige mit Brüchen und Mehrzahl', () => {
    expect(fmtFraction(0.5)).toBe('½');
    expect(fmtFraction(1.5)).toBe('1½');
    expect(fmtAmount(0.5, 'Päckchen')).toBe('½ Päckchen');
    expect(fmtAmount(2, 'Dose')).toBe('2 Dosen');
    expect(fmtAmount(1, 'Prise')).toBe('1 Prise');
    expect(fmtAmount(2, 'Tropfen')).toBe('2 Tropfen');
    expect(unitLabel('Glas', 3)).toBe('Gläser');
    expect(fmtAmount(250, 'g')).toBe('250 g');
  });

  test('Rezeptbeispiele werden erkannt (auch beim Import)', () => {
    const cases: [string, number, Unit, string][] = [
      ['1 Päckchen Backpulver', 1, 'Päckchen', 'backpulver'],
      ['1 Schuss Vanilleextrakt', 1, 'Schuss', 'vanilleextrakt'],
      ['1 Prise Salz', 1, 'Prise', 'gewuerz'],
      ['½ Päckchen Vanillezucker', 0.5, 'Päckchen', 'vanillezucker'],
      ['1 Handvoll Heidelbeeren', 1, 'Handvoll', 'heidelbeeren'],
      ['2 Tropfen Aroma', 2, 'Tropfen', 'backaroma'],
      ['eine Messerspitze Muskat', 1, 'Messerspitze', 'gewuerz'],
      ['1 1/2 Dosen Kichererbsen', 1.5, 'Dose', 'kichererbsen'],
      ['2 Scheiben Vollkornbrot', 2, 'Scheibe', 'vollkornbrot'],
      ['1 Becher Sahne', 1, 'Becher', 'sahne'],
      ['1 Glas Kichererbsen', 1, 'Glas', 'kichererbsen'],
      ['1 Bund Petersilie', 1, 'Bund', 'petersilie'],
      ['2 Zweige Rosmarin', 2, 'Zweig', 'petersilie'],
      ['3 Blätter Basilikum', 3, 'Blatt', 'petersilie'],
      ['2 Zehen Knoblauch', 2, 'Zehe', 'knoblauch'],
      ['1 Packung Tofu', 1, 'Packung', 'tofu'],
    ];
    for (const [line, amount, unit, foodId] of cases) {
      const d = parseIngredientLine(line);
      expect([line, d.amount, d.unit, d.foodId]).toEqual([line, amount, unit, foodId]);
    }
  });

  test('Nährwerte: bekannte Größen genau, Küchenmaße geschätzt, keine Pauschale für Päckchen', () => {
    expect(gramsOf(1, 'Päckchen', FOOD_BY_ID.backpulver)).toEqual({ grams: 15, estimated: false });
    expect(gramsOf(0.5, 'Päckchen', FOOD_BY_ID.vanillezucker)).toEqual({ grams: 4, estimated: false });
    expect(gramsOf(1, 'Handvoll', FOOD_BY_ID.heidelbeeren)).toEqual({ grams: 40, estimated: true });
    expect(gramsOf(1, 'Schuss', FOOD_BY_ID.vanilleextrakt).estimated).toBe(true);
    // Päckchen ohne bekannte Größe: keine pauschale Grammangabe
    const tofuPack = ingredientNutrition(ing('Tofu', 1, 'Packung', 'tofu'));
    expect(tofuPack.grams).toBeUndefined();
    expect(tofuPack.missing).toBe('Gewicht je Einheit fehlt');
    // eigene Angabe „1 Packung = 200 g“ macht die Berechnung genau
    const own = ingredientNutrition(ing('Tofu', 1, 'Packung', 'tofu', { unitSize: { amount: 200, unit: 'g' } }));
    expect(own.grams).toBe(200);
    expect(own.estimated).toBe(false);
    expect(own.nutr.protein).toBeCloseTo(FOOD_BY_ID.tofu.protein * 2, 5);
    // Rezept mit geschätzter Einheit wird als geschätzt gekennzeichnet
    const r: Recipe = { ...SEED_RECIPES[0], id: 'muffin', servings: 1, ingredients: [ing('Heidelbeeren', 1, 'Handvoll', 'heidelbeeren')] };
    expect(recipeNutrition(r).estimated).toBe(true);
  });

  test('Portionsanpassung skaliert auch Päckchen, Prisen und Handvoll', () => {
    const r: Recipe = { ...SEED_RECIPES[0], servings: 2, ingredients: [ing('Backpulver', 1, 'Päckchen', 'backpulver'), ing('Salz', 1, 'Prise', 'gewuerz')] };
    const s = scaleIngredients(r, 3);
    expect(fmtAmount(s[0].amount, s[0].unit)).toBe('1½ Päckchen');
    expect(fmtAmount(s[1].amount, s[1].unit)).toBe('1½ Prisen');
  });

  test('Einkaufsliste: Päckchen und Gramm werden zusammengeführt, Dosen mit Vorrat verrechnet', () => {
    const r1: Recipe = { ...SEED_RECIPES[0], id: 'a', servings: 1, ingredients: [ing('Backpulver', 1, 'Päckchen', 'backpulver'), ing('Kichererbsen', 2, 'Dose', 'kichererbsen')] };
    const r2: Recipe = { ...SEED_RECIPES[0], id: 'b', servings: 1, ingredients: [ing('Backpulver', 5, 'g', 'backpulver'), ing('Hefe', 1, 'Päckchen')] };
    const plan = { weekStart: '2026-12-14', entries: [{ id: 'e1', day: 0, slot: 'lunch' as const, recipeId: 'a', servings: 1, pinned: false }, { id: 'e2', day: 1, slot: 'lunch' as const, recipeId: 'b', servings: 1, pinned: false }], batches: [], createdAt: 1, auto: true };
    // Backpulver ist standardmäßig ein Küchenbasic – hier abgewählt, damit es eingekauft wird
    const items = buildShoppingList(plan, { a: r1, b: r2 }, [{ foodKey: 'kichererbsen', name: 'Kichererbsen', amount: 1, unit: 'Dose', opened: false }], {}, 1, undefined, { basics: { backpulver: false } });
    const bp = items.find((i) => i.key === 'backpulver')!;
    expect(bp.lines).toHaveLength(1);
    expect(bp.lines[0]).toMatchObject({ unit: 'g', need: 20 });
    const ke = items.find((i) => i.key === 'kichererbsen')!;
    expect(ke.lines[0]).toMatchObject({ unit: 'Dose', need: 2, have: 1, toBuy: 1 });
    // unbekannte Packungsgröße bleibt als Päckchen auf der Liste – keine erfundene Grammangabe
    const hefe = items.find((i) => i.name === 'Hefe')!;
    expect(hefe.lines[0]).toMatchObject({ unit: 'Päckchen', need: 1 });
  });
});
