/**
 * Versionierte Quellen und Referenzwerte. Vor einem Produktivbetrieb fachlich prüfen.
 * Prepmeup zählt bei Mikronährstoffen nur eingeplante Quellen – keine Mengen,
 * keine Supplementempfehlung und keine Garantie einer vollständigen Versorgung.
 */
import { Micro } from './foods';
import { Profile } from './types';

export const RULESET_VERSION = 'Prepmeup-Ernährungsbriefing 1.0 · Regelwerk 2.0 (Dezember 2026)';

export interface Source {
  id: string;
  title: string;
  publisher: string;
  version: string;
  url?: string;
  usedFor: string;
}

export const SOURCES: Source[] = [
  { id: 'dge-protein', title: 'Referenzwerte für die Nährstoffzufuhr – Protein', publisher: 'Deutsche Gesellschaft für Ernährung (DGE)', version: 'abgerufen 2026', url: 'https://www.dge.de/wissenschaft/referenzwerte/protein/', usedFor: 'Proteinfaktor 0,8 g/kg (19 bis < 65 J.) bzw. 1,0 g/kg (ab 65 J.)' },
  { id: 'dge-referenz', title: 'D-A-CH-Referenzwerte für die Nährstoffzufuhr', publisher: 'DGE, ÖGE, SGE', version: '2. Auflage, laufend aktualisiert', url: 'https://www.dge.de/wissenschaft/referenzwerte/', usedFor: 'Mikronährstoffe, Ballaststoffe (Richtwert 30 g/Tag)' },
  { id: 'dge-5amtag', title: 'Gut essen und trinken – DGE-Empfehlungen', publisher: 'DGE', version: '2024', url: 'https://www.dge.de/gesunde-ernaehrung/gut-essen-und-trinken/', usedFor: 'Startwerte Gemüse 400 g und Obst 250 g' },
  { id: 'bfr-mealprep', title: 'Verbrauchertipps: Schutz vor Lebensmittelinfektionen im Privathaushalt', publisher: 'Bundesinstitut für Risikobewertung (BfR)', version: 'abgerufen 2026', url: 'https://www.bfr.bund.de/', usedFor: 'Abkühlen, Kühlkette, Auftauen, Wiedererhitzen' },
  { id: 'eu-828', title: 'Durchführungsverordnung (EU) Nr. 828/2014', publisher: 'Europäische Kommission', version: '30.07.2014', url: 'https://eur-lex.europa.eu/eli/reg_impl/2014/828/oj', usedFor: '„glutenfrei“ ≤ 20 mg Gluten/kg' },
  { id: 'eu-1169', title: 'Verordnung (EU) Nr. 1169/2011, Anhang II', publisher: 'Europäische Union', version: 'konsolidierte Fassung', url: 'https://eur-lex.europa.eu/eli/reg/2011/1169/oj', usedFor: 'Kennzeichnung der Hauptallergene' },
  { id: 'msj', title: 'A new predictive equation for resting energy expenditure in healthy individuals', publisher: 'Mifflin MD, St Jeor ST et al., Am J Clin Nutr 51:241–247', version: '1990', usedFor: 'Optionale Energieschätzung' },
  { id: 'bls', title: 'Bundeslebensmittelschlüssel (BLS)', publisher: 'Max Rubner-Institut', version: '4.0 (gerundet)', url: 'https://www.blsdb.de/', usedFor: 'Nährwerte je 100 g' },
];

export const MICRO_LABEL: Record<Micro, string> = {
  iron: 'Eisen',
  calcium: 'Calcium',
  magnesium: 'Magnesium',
  zinc: 'Zink',
  folate: 'Folat',
  b12: 'Vitamin B12',
  vitD: 'Vitamin D',
  omega3: 'Omega-3',
  iodine: 'Jod',
  vitC: 'Vitamin C',
};
export const MICROS = Object.keys(MICRO_LABEL) as Micro[];

export const MICRO_SOURCES_TEXT: Record<Micro, string> = {
  iron: 'frisches Rind, Kürbiskerne, Hirse, Quinoa, glutenfreie Haferflocken – mit Vitamin-C-Quellen wie Brokkoli oder Paprika kombinieren',
  calcium: 'calciumangereicherte Pflanzendrinks, Quark, Brokkoli, Mandeln, Chiasamen',
  magnesium: 'Kürbiskerne, Hirse, Quinoa, Mandeln, Haferflocken (glutenfrei)',
  zinc: 'Rind, Pute, Kürbiskerne, Haferflocken (glutenfrei)',
  folate: 'Brokkoli, grünes Blattgemüse, Hülsenfrüchte bei Verträglichkeit',
  b12: 'Eier, Fleisch, Milchprodukte, Fisch bei Verträglichkeit',
  vitD: 'Eier, fetter Fisch bei Verträglichkeit; Eigensynthese über Sonnenlicht',
  omega3: 'Leinsamen, Chiasamen, Leinöl, Rapsöl, Lachs bei Verträglichkeit',
  iodine: 'Jodsalz, Milchprodukte, Eier, Seefisch bei Verträglichkeit',
  vitC: 'Paprika, Brokkoli, Kohlrabi, Beeren, Kiwi bei Verträglichkeit',
};

/**
 * Referenzwerte (D-A-CH) für Erwachsene – Stand der Hinterlegung Dezember 2026.
 * Werte vor Produktivbetrieb fachlich prüfen; Lebensphase berücksichtigen.
 */
export function microReference(p: Pick<Profile, 'sex' | 'age' | 'condition'>): Record<Micro, string> {
  const f = p.sex === 'female';
  const preg = p.condition === 'pregnant';
  const lact = p.condition === 'lactating';
  const adult = p.age >= 19;
  return {
    iron: f
      ? p.age < 51
        ? 'Frauen mit Menstruation haben einen deutlich höheren Bedarf als Männer – aktuellen D-A-CH-Wert prüfen'
        : 'aktuellen D-A-CH-Wert prüfen'
      : 'aktuellen D-A-CH-Wert prüfen',
    calcium: adult ? '1000 mg/Tag' : '1200 mg/Tag (Jugendliche)',
    magnesium: f ? '300 mg/Tag (Schätzwert)' : '350 mg/Tag (Schätzwert)',
    zinc: f ? '7–10 mg/Tag, abhängig von der Phytatzufuhr' : '11–16 mg/Tag, abhängig von der Phytatzufuhr',
    folate: preg ? '550 µg Folat-Äquivalente/Tag' : lact ? '450 µg Folat-Äquivalente/Tag' : '300 µg Folat-Äquivalente/Tag',
    b12: preg ? '4,5 µg/Tag (Schätzwert)' : lact ? '5,5 µg/Tag (Schätzwert)' : '4,0 µg/Tag (Schätzwert)',
    vitD: '20 µg/Tag bei fehlender Eigensynthese (Schätzwert)',
    omega3: 'α-Linolensäure 0,5 % der Energie (Richtwert)',
    iodine: preg ? '230 µg/Tag' : lact ? '260 µg/Tag' : '150 µg/Tag (D-A-CH-Wert vor Veröffentlichung prüfen)',
    vitC: f ? '95 mg/Tag' : '110 mg/Tag',
  };
}

export const MICRO_DISCLAIMER =
  'Prepmeup zeigt, welche nennenswerten Quellen eingeplant sind – keine Mengenbilanz, keine Supplementempfehlung und keine Garantie einer vollständigen Versorgung. Referenzwerte sind alters- und lebensphasenabhängig.';

/** Annahmen, die laut Briefing konfigurierbar sind */
export const CONFIGURABLE_ASSUMPTIONS =
  'Die Obstmenge von 250 g, die Protein-Toleranz von ±10 g und die Mahlzeitenverteilung sind Implementierungsvorschläge, keine persönlichen Grenzwerte – alle lassen sich im Profil anpassen.';
