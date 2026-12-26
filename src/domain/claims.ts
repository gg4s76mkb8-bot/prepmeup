/**
 * Kennzeichnungen im Zutatennamen („Feta laktosefrei“, „Laktosefreier Feta“, „Feta (laktosefrei)“,
 * „Glutenfreie Nudeln“, „Veganer Feta“ …).
 *
 * Eine ausdrücklich genannte Kennzeichnung hat Vorrang vor der allgemeinen Einstufung der
 * Grundzutat – jede Eigenschaft wird einzeln bewertet: laktosefreier Feta bleibt Käse aus Milch
 * (Milcheiweiß, Histamin wie Feta) und wird weder vegan noch histaminarm. Konkrete gegenteilige
 * Angaben (eigene Zutat mit „Nein“) haben Vorrang vor dem Namen. Es handelt sich um eine
 * Kennzeichnung laut Zutat bzw. Nutzer, nicht um eine unabhängige Zertifizierung.
 */
import type { Food } from './foods';

export interface NameClaims {
  lactoseFree?: true;
  glutenFree?: true;
  vegan?: true;
}
export type ClaimKey = keyof NameClaims;

const WORD: Record<ClaimKey, string> = {
  lactoseFree: '(?:laktose|lactose)-?frei(?:e|er|es|en|em)?|(?:lactose|laktose)[- ]?free|ohne laktose|0 ?% laktose',
  glutenFree: 'gluten-?frei(?:e|er|es|en|em)?|gluten[- ]?free|ohne gluten',
  vegan: 'vegan(?:e|er|es|en|em)?',
};
/** „nicht als glutenfrei gekennzeichnet“, „kein veganer …“, „nicht laktosefrei“ */
const NEG = '(?:nicht|kein|keine|keiner|keinen|nie)\\s+(?:\\S+\\s+){0,2}?';
const RX = Object.fromEntries(
  (Object.keys(WORD) as ClaimKey[]).map((k) => [k, { yes: new RegExp(`(^|[^a-zäöüß])(${WORD[k]})(?![a-zäöüß])`, 'i'), no: new RegExp(`${NEG}(${WORD[k]})(?![a-zäöüß])`, 'i') }]),
) as Record<ClaimKey, { yes: RegExp; no: RegExp }>;

/** Name ohne Kennzeichnungswörter („laktosefreier feta“ ⇒ „feta“) */
export const stripClaims = (s: string) =>
  (Object.keys(WORD) as ClaimKey[])
    .reduce((x, k) => x.replace(new RegExp(`(^|[^a-zäöüß])(${WORD[k]})(?![a-zäöüß])`, 'gi'), ' '), s.toLowerCase())
    .replace(/\s+/g, ' ')
    .trim();

const cache = new Map<string, NameClaims>();
export function nameClaims(name: string | undefined): NameClaims {
  if (!name) return {};
  const hit = cache.get(name);
  if (hit) return hit;
  const s = name.toLowerCase();
  const out: NameClaims = {};
  for (const k of Object.keys(RX) as ClaimKey[]) if (RX[k].yes.test(s) && !RX[k].no.test(s)) out[k] = true;
  if (cache.size > 2000) cache.clear();
  cache.set(name, out);
  return out;
}

/** Erfüllt das Lebensmittel die Eigenschaft bereits laut Datenbank? */
export function foodHas(f: Food, k: ClaimKey): boolean | undefined {
  if (k === 'lactoseFree') return f.unclear?.includes('lactose') || f.composite ? undefined : f.lactose === 'high' ? false : f.dairy === 'animal' ? f.lactose === 'low' : true;
  if (k === 'glutenFree') return f.gluten === 'free' ? true : f.gluten === 'contains' ? false : undefined;
  return f.unclear?.includes('vegan') || f.composite ? undefined : !f.animal;
}

/** eigene Zutat mit ausdrücklicher Angabe „Nein“ – konkrete Produktangabe, die dem Namen widerspricht */
const explicitNo = (f: Food, k: ClaimKey) => !!f.own && foodHas(f, k) === false && !(k === 'lactoseFree' && f.unclear?.includes('lactose'));

/** Kennzeichnungen, die über die Datenbank-Einstufung hinausgehen (und ihr nicht ausdrücklich widersprechen). */
export function extraClaims(f: Food | undefined, name: string | undefined): ClaimKey[] {
  if (!f) return [];
  const c = nameClaims(name);
  return (Object.keys(c) as ClaimKey[]).filter((k) => foodHas(f, k) !== true && !explicitNo(f, k));
}

const variants = new WeakMap<Food, Map<string, Food>>();
const ALL_MACROS: NonNullable<Food['unknownMacros']> = ['protein', 'kcal', 'fat', 'carbs', 'fiber'];

/**
 * Wirksames Lebensmittel einer Zutat: Grundzutat + Kennzeichnungen aus dem Namen.
 * Ohne zusätzliche Kennzeichnung ist es das Datenbank-Lebensmittel selbst.
 */
export function claimedVariant(f: Food | undefined, name: string | undefined): Food | undefined {
  const ks = extraClaims(f, name);
  if (!f || !ks.length) return f;
  const key = ks.join('|');
  let m = variants.get(f);
  if (!m) variants.set(f, (m = new Map()));
  const hit = m.get(key);
  if (hit) return hit;
  const v: Food = { ...f, claimed: ks, unclear: f.unclear?.filter((u) => !(u === 'lactose' && ks.includes('lactoseFree')) && !(u === 'vegan' && ks.includes('vegan'))) };
  if (ks.includes('glutenFree')) {
    v.gluten = 'free';
    v.allergens = v.allergens?.filter((a) => a !== 'gluten');
  }
  if (ks.includes('lactoseFree') || ks.includes('vegan')) v.lactose = 'low';
  if (ks.includes('vegan')) {
    // vegane Variante eines tierischen Produkts: andere Rezeptur – Nährwerte und Allergene nicht übertragbar
    const wasAnimal = !!f.animal;
    v.animal = false;
    v.meat = false;
    v.fish = false;
    v.pork = false;
    if (v.dairy === 'animal') v.dairy = 'plant';
    if (wasAnimal) {
      v.allergens = v.allergens?.filter((a) => a !== 'milk' && a !== 'eggs' && a !== 'fish' && a !== 'crustaceans');
      v.unclear = [...new Set([...(v.unclear ?? []), 'allergens' as const])];
      v.unknownMacros = ALL_MACROS;
      if (f.histamine === 'avoid') {
        v.histamine = 'check';
        v.histamineNote = 'vegane Variante – Verträglichkeit individuell prüfen';
      }
    }
  }
  if (v.unclear && !v.unclear.length) delete v.unclear;
  m.set(key, v);
  return v;
}

/** Anzeigename im Einkauf: „Feta laktosefrei“ statt „Feta“, wenn die Kennzeichnung über die Grundzutat hinausgeht */
export const CLAIM_WORD: Record<ClaimKey, string> = { lactoseFree: 'laktosefrei', glutenFree: 'glutenfrei', vegan: 'vegan' };
export const claimSuffix = (ks: ClaimKey[]) => ks.map((k) => CLAIM_WORD[k]).join(', ');
export const claimKeyPart = (ks: ClaimKey[]) => (ks.length ? '|' + [...ks].sort().join('+') : '');
