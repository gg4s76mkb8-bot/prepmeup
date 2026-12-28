/**
 * Bausteine für Rezeptimport und Rezeptdetail: Kategorie-Tags, Profilstatus, Nährwertfokus
 * und das Auswahlrädchen für Zutatenalternativen. Minimalistisch, textreduziert, Details auf Abruf.
 */
import { cakeLabel, cakePieces, isCake } from '../domain/cake';
import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import { Image, Pressable, Text, View } from 'react-native';
import { AltOption, AltSuggestion, PROFILE_STATUS_ICON, PROFILE_STATUS_LABEL, ProfileStatus, ProfileVerdict } from '../domain/alternatives';
import { CAT_CRITERIA, CatId, CatResult, cardCategories } from '../domain/classify';
import { MICRO_REF, MicroKey } from '../domain/micros';
import { recipeMicros, recipeNutrition } from '../domain/nutrition';
import { Ingredient, Recipe } from '../domain/types';
import { OwnAltButton } from './OwnAltForm';
import { fmtAmount, fmtNum } from '../domain/units';
import { Button, Card, Row, Stepper } from './components';
import { C, F, FONT, R, S } from './theme';
import { Wheel, WheelGroup } from './Wheel';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

// ---------- Kategorie-Tags ----------

/** Kategorie-Tag: erfüllt = Pille mit Häkchen, unklar = gestrichelt mit „?“, nein = durchgestrichen. */
export function CatTag({ c, small }: { c: CatResult; small?: boolean }) {
  const yes = c.state === 'yes';
  return (
    <View
      testID={`cat-${c.id}`}
      accessibilityLabel={`${c.label}: ${yes ? 'ja' : c.state === 'no' ? 'nein' : 'nicht eindeutig überprüfbar'}`}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: small ? 3 : 5,
        borderRadius: R.pill,
        paddingHorizontal: small ? 8 : 12,
        paddingVertical: small ? 2 : 6,
        backgroundColor: yes ? (small ? C.sand : C.white) : 'transparent',
        borderWidth: yes ? 0 : 1,
        borderColor: C.line,
        borderStyle: c.state === 'unclear' ? 'dashed' : 'solid',
      }}
    >
      {yes && <Ionicons name="checkmark" size={small ? 11 : 15} color={C.navy} />}
      <Text style={{ fontFamily: FONT[small ? 600 : 500], fontSize: small ? 11 : 15, color: yes ? C.navy : C.muted, textDecorationLine: c.state === 'no' ? 'line-through' : 'none' }}>
        {c.label.replace('*', '')}
        {c.state === 'unclear' ? ' ?' : ''}
        {c.manual ? ' ✎' : ''}
      </Text>
    </View>
  );
}

export function CatTags({ cats, max = 4, small, testID }: { cats: CatResult[]; max?: number; small?: boolean; testID?: string }) {
  const shown = cardCategories(cats);
  if (!shown.length) return null;
  return (
    <Row gap={4} testID={testID}>
      {shown.slice(0, max).map((c) => (
        <CatTag key={c.id} c={c} small={small} />
      ))}
      {shown.length > max && <Text style={[F.tiny, { alignSelf: 'center' }]}>+{shown.length - max}</Text>}
    </Row>
  );
}

// ---------- Kennzeichnungen (nur bestätigt) ----------

/**
 * Rezept-Badges Glutenfrei, Vegan und Laktosefrei: exakt die für Prepmeup erstellten PNG-Dateien
 * (dunkelblaue Linie, beiger Grund, abgerundeter Rahmen – in beiden Farbschemata identisch).
 * Alle Badges haben dieselbe Höhe und behalten ihr Seitenverhältnis; der Schriftzug steht im Bild.
 */
const BADGES: Partial<Record<CatId, { src: number; w: number; h: number; name: string }>> = {
  glutenFree: { src: require('../../assets/images/badges/prepmeup-badge-glutenfrei.png'), w: 584, h: 160, name: 'Glutenfrei' },
  vegan: { src: require('../../assets/images/badges/prepmeup-badge-vegan.png'), w: 460, h: 160, name: 'Vegan' },
  lactoseFree: { src: require('../../assets/images/badges/prepmeup-badge-laktosefrei.png'), w: 632, h: 160, name: 'Laktosefrei' },
};
export const BADGE_CATS: CatId[] = ['glutenFree', 'vegan', 'lactoseFree'];

/** Ein Rezept-Badge (nur für bestätigte Merkmale verwenden). */
export function RecipeBadge({ id, height = 30 }: { id: CatId; height?: number }) {
  const b = BADGES[id];
  if (!b) return null;
  return (
    <Image
      testID={`label-${id}`}
      source={b.src}
      accessibilityRole="image"
      accessibilityLabel={`${b.name} – anhand der Zutaten bestätigt, keine Zertifizierung`}
      resizeMode="contain"
      style={{ height, width: (height * b.w) / b.h }}
    />
  );
}

const ICONS: Partial<Record<CatId, number>> = {
  glutenFree: require('../../assets/images/badges/prepmeup-icon-glutenfrei.png'),
  vegan: require('../../assets/images/badges/prepmeup-icon-vegan.png'),
  lactoseFree: require('../../assets/images/badges/prepmeup-icon-laktosefrei.png'),
};

/** Einzelnes Prepmeup-Ernährungsicon (Glutenfrei, Vegan, Laktosefrei). */
export function DietIcon({ id, size = 20 }: { id: CatId; size?: number }) {
  const src = ICONS[id];
  if (!src) return null;
  return <Image source={src} accessibilityElementsHidden importantForAccessibility="no" style={{ width: size, height: size }} resizeMode="contain" />;
}

/** Kompakte Ernährungs-Icons der Prepmeup-Badges (ohne Schriftzug) für Bildkacheln. */
export function DietIcons({ cats, size = 22, testID }: { cats: CatResult[]; size?: number; testID?: string }) {
  const shown = BADGE_CATS.filter((id) => cats.some((c) => c.id === id && c.state === 'yes'));
  if (!shown.length) return null;
  return (
    <View testID={testID} style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
      {shown.map((id) => (
        <Image key={id} testID={`label-${id}`} source={ICONS[id]!} accessibilityRole="image" accessibilityLabel={`${BADGES[id]!.name} – anhand der Zutaten bestätigt, keine Zertifizierung`} style={{ width: size, height: size }} resizeMode="contain" />
      ))}
    </View>
  );
}

/** Bestätigte Badges (Glutenfrei, Vegan, Laktosefrei) – gleiche Höhe, Umbruch in die nächste Zeile bei Bedarf. */
export function DietLabels({ cats, small, testID }: { cats: CatResult[]; small?: boolean; testID?: string }) {
  const shown = BADGE_CATS.filter((id) => cats.some((c) => c.id === id && c.state === 'yes'));
  if (!shown.length) return null;
  return (
    <View testID={testID} style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: small ? 6 : 8 }}>
      {shown.map((id) => (
        <RecipeBadge key={id} id={id} height={small ? 28 : 36} />
      ))}
    </View>
  );
}

/** Bestätigte, zutreffende Merkmale auf der Detailseite – ohne Fragezeichen, ohne Bearbeitung. */
export function ConfirmedCats({ cats, testID }: { cats: CatResult[]; testID?: string }) {
  if (!cats.length) return null;
  const rest = cats.filter((c) => !BADGE_CATS.includes(c.id));
  return (
    <View style={{ gap: 8 }} testID={testID}>
      <DietLabels cats={cats} testID={testID ? `${testID}-badges` : undefined} />
      {rest.length > 0 && (
        <Row gap={6}>
          {rest.map((c) => (
            <CatTag key={c.id} c={c} />
          ))}
        </Row>
      )}
      <Text style={[F.tiny, { color: C.muted }]}>
        Anhand der Zutaten eingestuft – keine Zertifizierung.{cats.some((c) => c.id === 'histamineLow') ? ' *Potenziell histaminverträglich, keine Garantie.' : ''}
      </Text>
    </View>
  );
}

/**
 * Merkmale prüfen (nur beim Bearbeiten): eindeutig eingestufte Merkmale sind festgelegt, offene können nach Prüfung
 * der Produktangaben bestätigt werden. Ausschließen ist immer möglich.
 */
export function CategoryEditor({ cats, onOverride, testID = 'cat-editor' }: { cats: CatResult[]; onOverride: (id: CatId, v: boolean | undefined) => void; testID?: string }) {
  const open = cats.filter((c) => c.state === 'unclear' && !c.manual);
  const order = (c: CatResult) => (c.state === 'unclear' ? 0 : c.manual ? 1 : c.state === 'yes' ? 2 : 3);
  return (
    <View style={{ gap: 10 }} testID={testID}>
      <Text style={[F.small, { color: C.muted }]} testID={`${testID}-summary`}>
        {open.length
          ? `${open.length} Merkmal${open.length === 1 ? '' : 'e'} offen – Produktangaben prüfen und bestätigen oder ausschließen.`
          : 'Alle Merkmale sind eindeutig eingestuft.'}
      </Text>
      {[...cats].sort((a, b) => order(a) - order(b)).map((c) => {
        const canYes = c.state === 'unclear' || (c.manual && c.state === 'yes');
        const canNo = c.state !== 'no' || c.manual;
        const selYes = !!c.manual && c.state === 'yes';
        const selNo = !!c.manual && c.state === 'no';
        return (
          <View key={c.id} style={{ gap: 2 }} testID={`${testID}-${c.id}`} {...{ dataSet: { state: c.state } }}>
            <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }} gap={6}>
              <Ionicons name={c.state === 'yes' ? 'checkmark-circle' : c.state === 'no' ? 'close-circle-outline' : 'help-circle-outline'} size={18} color={C.navy} />
              <Text style={[F.small, { flex: 1, fontFamily: FONT[700], color: C.navy }]}>
                {c.label}
                {c.state === 'unclear' ? ' – offen' : c.state === 'no' ? ' – trifft nicht zu' : ''}
              </Text>
              <Row gap={4}>
                {canYes && (
                  <Pressable
                    testID={`cat-set-${c.id}-yes`}
                    accessibilityRole="button"
                    accessibilityLabel={`${c.label}: geprüft, trifft zu`}
                    accessibilityState={{ selected: selYes }}
                    onPress={() => onOverride(c.id, selYes ? undefined : true)}
                    style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: R.pill, backgroundColor: selYes ? C.navy : C.sandDeep }}
                  >
                    <Text style={{ fontFamily: FONT[700], fontSize: 12, color: selYes ? C.white : C.navy }}>Trifft zu</Text>
                  </Pressable>
                )}
                {canNo && (
                  <Pressable
                    testID={`cat-set-${c.id}-no`}
                    accessibilityRole="button"
                    accessibilityLabel={`${c.label}: trifft nicht zu`}
                    accessibilityState={{ selected: selNo }}
                    onPress={() => onOverride(c.id, selNo ? undefined : false)}
                    style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: R.pill, backgroundColor: selNo ? C.navy : C.sandDeep }}
                  >
                    <Text style={{ fontFamily: FONT[700], fontSize: 12, color: selNo ? C.white : C.navy }}>Nein</Text>
                  </Pressable>
                )}
              </Row>
            </Row>
            <Text style={[F.tiny, { paddingLeft: 24 }]}>{c.why}</Text>
          </View>
        );
      })}
      <Text style={F.tiny}>
        Automatisch aus Zutaten, Mengen und Nährwerten eingestuft – nicht aus dem Rezeptnamen. Eindeutige Einstufungen (z. B. Ei ⇒ nicht vegan) lassen sich nicht überstimmen; bei zusammengesetzten Zutaten wie Schokolade entscheidet die
        Zutatenliste der Packung. Nach Änderungen an den Zutaten werden bestätigte Merkmale erneut geprüft. Eine Einstufung ist keine Zertifizierung. {CAT_CRITERIA.histamineLow}
      </Text>
    </View>
  );
}

/** Alle Kategorien mit Kriterien – zum Prüfen und Korrigieren (ausklappbar). */
export function CategoryPanel({ cats, onOverride, testID = 'cat-panel' }: { cats: CatResult[]; onOverride?: (id: CatId, v: boolean | undefined) => void; testID?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={{ gap: S.xs }} testID={testID}>
      <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
        <Row gap={6} style={{ flex: 1 }}>
          {[...cats]
            .filter((c) => c.state !== 'no')
            .sort((x, y) => (x.state === y.state ? 0 : x.state === 'yes' ? -1 : 1))
            .map((c) => (
              <CatTag key={c.id} c={c} />
            ))}
        </Row>
        <Pressable testID={`${testID}-toggle`} accessibilityRole="button" accessibilityLabel={open ? 'Kategorien ausblenden' : 'Kategorien prüfen'} onPress={() => setOpen(!open)} hitSlop={10}>
          <Ionicons name={open ? 'chevron-up-circle-outline' : 'information-circle-outline'} size={22} color={C.navy} />
        </Pressable>
      </Row>
      {open && (
        <View style={{ gap: 8, paddingTop: 4 }}>
          {cats.map((c) => (
            <View key={c.id} style={{ gap: 2 }}>
              <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }} gap={6}>
                <Ionicons name={c.state === 'yes' ? 'checkmark-circle' : c.state === 'no' ? 'close-circle-outline' : 'help-circle-outline'} size={16} color={C.navy} />
                <Text style={[F.small, { flex: 1, fontFamily: FONT[700], color: C.navy }]}>{c.label}</Text>
                {onOverride && (
                  <Row gap={4}>
                    {(['yes', 'no'] as const).map((v) => (
                      <Pressable
                        key={v}
                        testID={`cat-set-${c.id}-${v}`}
                        accessibilityRole="button"
                        accessibilityState={{ selected: c.manual && c.state === v }}
                        onPress={() => onOverride(c.id, c.manual && c.state === v ? undefined : v === 'yes')}
                        style={{ paddingHorizontal: 8, paddingVertical: 2, borderRadius: R.pill, backgroundColor: c.manual && c.state === v ? C.navy : C.sandDeep }}
                      >
                        <Text style={{ fontFamily: FONT[700], fontSize: 11, color: c.manual && c.state === v ? C.white : C.navy }}>{v === 'yes' ? 'Ja' : 'Nein'}</Text>
                      </Pressable>
                    ))}
                  </Row>
                )}
              </Row>
              <Text style={[F.tiny, { paddingLeft: 22 }]}>{c.why}</Text>
            </View>
          ))}
          <Text style={F.tiny}>Automatisch aus Zutaten, Mengen und Nährwerten erkannt – nicht aus dem Rezeptnamen. {CAT_CRITERIA.histamineLow}</Text>
        </View>
      )}
    </View>
  );
}

// ---------- Profilstatus ----------

export function StatusPill({ status, testID = 'profile-status' }: { status: ProfileStatus; testID?: string }) {
  const good = status === 'fits';
  const bad = status === 'unsuitable';
  return (
    <View
      testID={testID}
      {...{ dataSet: { status } }}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', borderRadius: R.pill, paddingHorizontal: 9, paddingVertical: 4, backgroundColor: good ? C.coast : bad ? C.warnBg : C.pinkSoft }}
    >
      <Ionicons name={PROFILE_STATUS_ICON[status] as IconName} size={15} color={good ? C.navy : C.ink} />
      <Text style={{ fontFamily: FONT[700], fontSize: 12, color: good ? C.navy : C.ink }}>{PROFILE_STATUS_LABEL[status]}</Text>
    </View>
  );
}

/** Status + immer sichtbare Sicherheitshinweise; Details hinter dem Info-Symbol. */
export function StatusBlock({ verdict, details, testID = 'status-block' }: { verdict: ProfileVerdict; details?: React.ReactNode; testID?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={{ gap: 6 }} testID={testID}>
      <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
        <StatusPill status={verdict.status} />
        {(details || verdict.open.length > 0) && (
          <Pressable testID={`${testID}-info`} accessibilityRole="button" accessibilityLabel={open ? 'Details ausblenden' : 'Details zur Verträglichkeit'} onPress={() => setOpen(!open)} hitSlop={10}>
            <Ionicons name={open ? 'chevron-up-circle-outline' : 'information-circle-outline'} size={22} color={C.navy} />
          </Pressable>
        )}
      </Row>
      {verdict.safety.map((x) => (
        <Row key={x} gap={6} style={{ flexWrap: 'nowrap', alignItems: 'flex-start' }}>
          <Ionicons name="alert-circle" size={15} color={C.ink} style={{ marginTop: 1 }} />
          <Text style={[F.tiny, { flex: 1, color: C.ink, fontFamily: FONT[600] }]}>{x}</Text>
        </Row>
      ))}
      {open && (
        <View style={{ gap: 4 }} testID={`${testID}-details`}>
          {verdict.open.map((x) => (
            <Text key={x.text} style={F.tiny}>
              • {x.text}
            </Text>
          ))}
          {details}
        </View>
      )}
    </View>
  );
}

/** Überschrift + Unterzeile je Status für die Profilkarte („An dein Profil anpassen“). */
function profileHead(v: ProfileVerdict, picked: number): { icon: IconName; title: string; sub: string; line?: string } {
  const n = v.suggestions.length;
  const names = v.suggestions.map((x) => x.from);
  const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} und ${names[names.length - 1]}` : names[0];
  switch (v.status) {
    case 'fits':
      return { icon: 'checkmark-circle-outline', title: 'Passt zu deinem Profil', sub: picked ? `${picked} Zutat${picked > 1 ? 'en' : ''} angepasst` : 'Keine Anpassung nötig' };
    case 'adapt':
      return {
        icon: 'sparkles-outline',
        title: 'An dein Profil anpassen',
        sub: `${n} Zutatenalternative${n > 1 ? 'n' : ''} verfügbar`,
        line: `${list} durch ${n > 1 ? 'geeignete Alternativen' : 'eine geeignete Alternative'} ersetzen.`,
      };
    case 'check':
      return { icon: 'ellipsis-horizontal-circle-outline', title: 'Noch nicht bestätigt', sub: 'Einzelne Angaben sind nicht eindeutig – bitte die markierten Zutaten prüfen (Produktangaben).' };
    default:
      return { icon: 'close-circle-outline', title: 'Nicht geeignet', sub: n ? `${n} Zutatenalternative${n > 1 ? 'n' : ''} verfügbar` : 'Für einzelne Zutaten gibt es keine passende Alternative' };
  }
}

/**
 * Profilkarte im Stil der Designvorlage: Status als Überschrift, kurze Unterzeile,
 * Alternativen direkt darunter (Rädchen), Sicherheitshinweise immer sichtbar, Details hinter „i“.
 */
export function ProfileCard({
  verdict,
  picks,
  onPick,
  details,
  testID = 'profile-card',
  altTestID = 'alts',
  hideOpen,
}: {
  /** Detailseite: offene Prüfpunkte nur beim Bearbeiten zeigen */
  hideOpen?: boolean;
  verdict: ProfileVerdict;
  picks?: Picks;
  onPick?: (ingredientId: string, o: AltOption | undefined) => void;
  details?: React.ReactNode;
  testID?: string;
  altTestID?: string;
}) {
  const [open, setOpen] = useState(false);
  const h = profileHead(verdict, Object.keys(picks ?? {}).length);
  return (
    <View testID={testID} style={{ backgroundColor: C.white, borderRadius: 22, padding: S.lg, gap: S.sm }}>
      <Row style={{ flexWrap: 'nowrap', alignItems: 'center' }} gap={10}>
        <Ionicons name={h.icon} size={24} color={C.navy} />
        <Text testID="profile-status" {...{ dataSet: { status: verdict.status } }} accessibilityLabel={`${PROFILE_STATUS_LABEL[verdict.status]}. ${h.title}`} style={[F.h2, { flex: 1, fontFamily: FONT[600] }]}>
          {h.title}
        </Text>
        {(details || (!hideOpen && verdict.open.length > 0)) && (
          <Pressable testID={`${testID}-info`} accessibilityRole="button" accessibilityLabel={open ? 'Details ausblenden' : 'Details zur Verträglichkeit'} onPress={() => setOpen(!open)} hitSlop={10}>
            <Ionicons name={open ? 'chevron-up-circle-outline' : 'information-circle-outline'} size={22} color={C.navy} />
          </Pressable>
        )}
      </Row>
      <Text style={[F.small, { color: C.muted }]}>{h.sub}</Text>
      {h.line && <Text style={[F.body, { color: C.navy }]}>{h.line}</Text>}
      {verdict.safety.map((x) => (
        <Row key={x} gap={6} style={{ flexWrap: 'nowrap', alignItems: 'flex-start' }}>
          <Ionicons name="alert-circle" size={16} color={C.ink} style={{ marginTop: 1 }} />
          <Text style={[F.tiny, { flex: 1, color: C.ink, fontFamily: FONT[600] }]}>{x}</Text>
        </Row>
      ))}
      {open && (
        <View style={{ gap: 4 }} testID={`${testID}-details`}>
          {!hideOpen && verdict.open.map((x) => (
            <Text key={x.text} style={F.tiny}>
              • {x.text}
            </Text>
          ))}
          {details}
        </View>
      )}
      {onPick && picks && <AlternativesPanel bare suggestions={verdict.suggestions} picks={picks} onPick={onPick} testID={altTestID} />}
    </View>
  );
}

// ---------- Zutatenalternativen ----------

const NUTR_WORD: Record<string, string> = { kcal: 'Energie', protein: 'Protein', carbs: 'Kohlenhydrate', fat: 'Fett', fiber: 'Ballaststoffe' };
const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
/** „Sojajoghurt (vegan, laktosefrei)“ – zutreffende Eigenschaften direkt hinter der Bezeichnung */
export const optLabel = (o: Pick<AltOption, 'name' | 'props' | 'own'>) => `${o.own ? '★ ' : ''}${cap(o.name)}${o.props?.length ? ` (${o.props.join(', ')})` : ''}`;
export const optKey = (o: AltOption) => o.foodId ?? 'orig';

/** Auswahlrädchen: Originalzutat + Alternativen; Übernahme per Bestätigungsbutton. */
export function AltWheel({ s, initial, onConfirm, testID, ing }: { s: AltSuggestion; initial?: string; onConfirm: (o: AltOption) => void; testID: string; /** Originalzutat – blendet „+ Eigene Alternative hinzufügen“ ein */ ing?: Ingredient }) {
  const [v, setV] = useState<string>(initial ?? optKey(s.options[s.best] ?? s.options[0]));
  const [own, setOwn] = useState(false);
  const sel = s.options.find((o) => optKey(o) === v) ?? s.options[0];
  return (
    <View style={{ gap: S.sm }}>
      <WheelGroup title={`Statt ${s.from}`} stretch testID={`${testID}-group`}>
        <Wheel
          testID={testID}
          label={`Alternative für ${s.from}`}
          items={s.options.map((o) => ({ value: optKey(o), label: optLabel(o) }))}
          value={v}
          onChange={setV}
          width="100%"
          fontSize={16}
        />
      </WheelGroup>
      {!own && (
        <>
      <Text style={[F.small, F.num]} testID={`${testID}-amount`}>
        {sel.amount !== undefined ? `${fmtAmount(sel.amount, sel.unit)} ` : ''}
        {sel.amount !== undefined ? `${sel.name}${sel.props?.length ? ` (${sel.props.join(', ')})` : ''}` : optLabel(sel)}
        {sel.extra ? ` + ${fmtAmount(sel.extra.amount, sel.extra.unit)} ${sel.extra.name}` : ''}
      </Text>
      {sel.note && <Text style={F.tiny}>{sel.note}</Text>}
      <Button testID={`${testID}-confirm`} small kind="accent" icon="checkmark" label="Übernehmen" onPress={() => onConfirm(sel)} disabled={s.options.length < 2} />
        </>
      )}
      {ing && <OwnAltButton ing={ing} testID={testID} onDone={onConfirm} open={own} setOpen={setOwn} />}
    </View>
  );
}

export type Picks = Record<string, AltOption>;

/** Liste der Zutaten mit Alternativen – je Zeile ein ausklappbares Rädchen. */
export function AlternativesPanel({ suggestions, picks, onPick, testID = 'alts', bare }: { suggestions: AltSuggestion[]; picks: Picks; onPick: (ingredientId: string, o: AltOption | undefined) => void; testID?: string; bare?: boolean }) {
  const [open, setOpen] = useState<string | undefined>();
  if (!suggestions.length) return null;
  return (
    <View style={{ gap: S.sm }} testID={testID}>
      {!bare && <Text style={F.h3}>Alternativen</Text>}
      {suggestions.map((s) => {
        const p = picks[s.ingredientId];
        return (
          <View key={s.ingredientId} style={{ gap: S.sm, padding: S.sm, borderRadius: R.md, backgroundColor: C.sand }}>
            <Pressable
              testID={`${testID}-${s.ingredientId}`}
              accessibilityRole="button"
              accessibilityLabel={`${s.from}, ${s.reason}${p ? `, ersetzt durch ${p.name}` : ''}. Alternative wählen`}
              onPress={() => setOpen(open === s.ingredientId ? undefined : s.ingredientId)}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}
            >
              <Ionicons name={p ? 'swap-horizontal' : 'alert-circle-outline'} size={18} color={C.navy} />
              <View style={{ flex: 1 }}>
                <Text style={[F.small, { fontFamily: FONT[700], color: C.navy, textDecorationLine: p ? 'line-through' : 'none' }]}>{s.from}</Text>
                {p ? <Text style={[F.small, { color: C.navy }]}>→ {p.name}</Text> : <Text style={F.tiny}>{s.reason}</Text>}
              </View>
              <Ionicons name={open === s.ingredientId ? 'chevron-up' : 'chevron-down'} size={18} color={C.navy} />
            </Pressable>
            {open === s.ingredientId && (
              <AltWheel
                s={s}
                testID={`${testID}-wheel-${s.ingredientId}`}
                initial={p ? optKey(p) : undefined}
                onConfirm={(o) => {
                  onPick(s.ingredientId, o.original ? undefined : o);
                  setOpen(undefined);
                }}
              />
            )}
          </View>
        );
      })}
    </View>
  );
}

/** Button „Alternativen“ direkt über der Zutatenliste: blendet die Austauschmöglichkeiten je Zutat ein. */
export function AltToggle({ on, onPress, testID = 'alts-toggle' }: { on: boolean; onPress: () => void; testID?: string }) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      aria-expanded={on}
      accessibilityLabel="Alternativen – einzelne Zutaten austauschen"
      onPress={onPress}
      style={{ flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 8, minHeight: 44, paddingHorizontal: 16, borderRadius: R.pill, borderWidth: 1.5, borderColor: C.navy, backgroundColor: on ? C.navy : 'transparent' }}
    >
      <Ionicons name="swap-horizontal" size={20} color={on ? C.white : C.navy} />
      <Text style={[F.body, { fontFamily: FONT[700], color: on ? C.white : C.navy }]}>Alternativen</Text>
    </Pressable>
  );
}

/** Hinweis hinter einer Zutat: bei getauschten Zutaten die Eigenschaften der Alternative, dazu Sicherheitshinweise */
export function mergeHints(props: string[] | undefined, hints: string[]): string[] {
  const out = [...(props ?? [])];
  const has = (x: string) => out.includes(x);
  for (const h of hints) {
    if (has(h)) continue;
    if ((h === 'mit Laktose' || h === 'ggf. mit Laktose') && has('laktosefrei')) continue;
    if ((h === 'glutenhaltig' || h === 'ggf. glutenhaltig') && has('glutenfrei')) continue;
    out.push(h);
  }
  return out;
}

// ---------- Nährwerte ----------

const n1 = (v: number) => (v >= 10 ? fmtNum(v) : fmtNum(v, 1));

/** Fortschrittsring (ohne SVG): 72 Segmente im Kreis, gefüllt im Uhrzeigersinn ab 12 Uhr. */
export function Ring({ pct, size = 104, stroke = 9, label, sub, testID, color }: { pct: number; size?: number; stroke?: number; label: string; sub: string; testID?: string; color?: string }) {
  const N = 72;
  const filled = Math.round((Math.max(0, Math.min(100, pct)) / 100) * N);
  return (
    <View testID={testID} accessible accessibilityRole="progressbar" accessibilityLabel={`${label} ${sub}`} style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      {Array.from({ length: N }, (_, i) => (
        <View key={i} pointerEvents="none" style={{ position: 'absolute', width: size, height: size, alignItems: 'center', transform: [{ rotate: `${(i * 360) / N}deg` }] }}>
          <View style={{ width: (Math.PI * size) / N + 0.8, height: stroke, borderRadius: i === 0 || i === filled - 1 ? stroke / 2 : 0, backgroundColor: i < filled ? (color ?? C.pink) : C.sand }} />
        </View>
      ))}
      <Text style={[F.num, { fontFamily: FONT[700], fontSize: size < 90 ? 17 : 22, color: C.navy }]}>{label}</Text>
      {sub ? <Text style={{ fontFamily: FONT[500], fontSize: 11, color: C.navy }}>{sub}</Text> : null}
    </View>
  );
}

function Stat({ label, value, unit, pct, approx, testID }: { label: string; value: number | undefined; unit: string; pct?: number; approx?: 'est' | 'min'; testID: string }) {
  return (
    <View testID={testID} style={{ width: '50%', paddingVertical: 8, paddingRight: 8, gap: 4 }}>
      <Text style={[F.small, { color: C.muted }]}>{label}</Text>
      <Text style={[F.num, { fontFamily: FONT[600], fontSize: 20, color: C.navy }]}>
        {value === undefined ? '–' : `${approx === 'min' ? 'ca. ' : ''}${n1(value)} ${unit}`}
        {pct !== undefined && value !== undefined && (
          <Text style={{ fontFamily: FONT[500], fontSize: 13, color: C.muted }} accessibilityLabel={`${Math.round(pct)} Prozent des Tagesbedarfs`}>
            {'  '}
            {Math.round(pct)} %
          </Text>
        )}
      </Text>
    </View>
  );
}

/**
 * Nährwerte pro Portion (Designvorlage): Protein groß mit Ring „% Tagesziel“, darunter Eisen,
 * Magnesium, Vitamin C, Omega-3, Energie und Ballaststoffe; Gemüse, Kohlenhydrate, Fett & Co.
 * unter „Weitere Nährwerte“. Unvollständige Werte „ca.“, fehlende „–“ (nie 0); alle Werte geschätzt.
 */
export function NutritionFocus({ recipe, servings, onServings, need, testID = 'nutrition-card', part = 'all' }: { recipe: Recipe; servings?: number; onServings?: (n: number) => void; need?: { protein: number; kcal: number }; testID?: string; /** Detailseite: 'top' = Protein, Gemüse, Obst oben; 'more' = weitere Nährwerte ganz unten */ part?: 'all' | 'top' | 'more' }) {
  const [w, setW] = useState(0);
  const [more, setMore] = useState(false);
  const [pctOn, setPctOn] = useState(false);
  // Kuchen: Zutaten = ganzer Kuchen, Nährwerte pro Stück = Gesamt ÷ 12
  const cake = isCake(recipe);
  const rec = useMemo(() => (cake && recipe.servings !== cakePieces(recipe) ? { ...recipe, servings: cakePieces(recipe) } : recipe), [recipe, cake]);
  const n = useMemo(() => recipeNutrition(rec), [rec]);
  const m = useMemo(() => recipeMicros(rec), [rec]);
  const ps = n.perServing;
  const empty = recipe.ingredients.length === 0;
  const macroApprox: 'est' | 'min' = n.provisional ? 'min' : 'est';
  const microVal = (k: MicroKey) => (empty || (m.gaps.length === recipe.ingredients.length && recipe.ingredients.length > 0) ? undefined : m.perServing[k]);
  const microApprox: 'est' | 'min' = m.gaps.length ? 'min' : 'est';
  const pct = (k: MicroKey) => (pctOn && MICRO_REF[k] ? ((m.perServing[k] ?? 0) / MICRO_REF[k]!) * 100 : undefined);
  const k = cake ? cakePieces(recipe) : (servings ?? recipe.servings);
  const proteinPct = need?.protein && !empty ? (ps.protein / need.protein) * 100 : undefined;
  const big = w && w < 420 ? 24 : w && w < 620 ? 30 : 40;
  const veg = empty ? '–' : `${macroApprox === 'min' ? 'ca. ' : ''}${fmtNum(ps.veg)} g`;
  const fruit = empty ? '–' : `${macroApprox === 'min' ? 'ca. ' : ''}${fmtNum(ps.fruit)} g`;
  const col = (label: string, value: string, tid: string, extra?: React.ReactNode, flex = 1) => {
    const txt = (
      <View style={{ gap: 2, minWidth: 0 }} accessible accessibilityLabel={`${label}: ${value}`}>
        <Text style={[F.num, { fontFamily: FONT[700], fontSize: big, lineHeight: big * 1.15, color: C.navy }]} numberOfLines={1} adjustsFontSizeToFit testID={tid === 'nut-protein' ? 'protein-per-serving' : undefined}>
          {value}
        </Text>
        <Text style={[F.h2, { fontFamily: FONT[500], fontSize: big < 30 ? 16 : 20 }]}>{label}</Text>
      </View>
    );
    // Breite Ansicht (iPad): Ring wie bisher rechts neben dem Proteinwert; schmal: darunter
    const side = extra && big >= 40;
    return (
      <View style={{ flex, minWidth: 0, gap: 2, flexDirection: side ? 'row' : 'column', alignItems: side ? 'center' : 'stretch', justifyContent: side ? 'space-between' : 'flex-start', paddingRight: side ? S.md : 0 }} testID={tid}>
        {txt}
        {extra}
      </View>
    );
  };
  if (part === 'top')
    return (
      <View testID={testID} onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ backgroundColor: C.white, borderRadius: 22, padding: S.lg, gap: S.md }}>
      <Row style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={[F.small, { color: C.muted }]} testID={`${testID}-unit`}>{cake ? 'Nährwerte pro Stück' : 'Nährwerte pro Portion'}</Text>
        {cake ? (
          <View testID={`${testID}-cake`} style={{ backgroundColor: C.sand, borderRadius: R.pill, paddingHorizontal: 12, paddingVertical: 6 }}>
            <Text style={[F.small, F.num, { fontFamily: FONT[600], color: C.navy }]}>{cakeLabel(recipe)}</Text>
          </View>
        ) : onServings && <Stepper testID="detail-servings" label="Portionen" value={k} onChange={onServings} step={1} min={1} format={(v) => `${fmtNum(v, 1)} Port.`} />}
      </Row>
        <Row testID="nutrition-top" gap={S.md} style={{ flexWrap: 'nowrap', alignItems: 'flex-start' }}>
          {col(
            'Protein',
            empty ? '–' : `${n.provisional ? 'ca. ' : ''}${fmtNum(ps.protein)} g`,
            'nut-protein',
            proteinPct !== undefined && (
              <View style={{ marginTop: big >= 40 ? 0 : 6 }}>
                <Ring testID="protein-ring" pct={proteinPct} size={big < 30 ? 84 : 104} label={`${Math.round(proteinPct)} %`} sub="Tagesziel" />
              </View>
            ),
            big >= 40 ? 1.8 : 1.2,
          )}
          {col('Gemüse', veg, 'nut-veg')}
          {col('Obst', fruit, 'nut-fruit')}
        </Row>
      </View>
    );
  if (part === 'more')
    return (
      <View testID={testID} style={{ backgroundColor: C.white, borderRadius: 22, padding: S.lg, gap: S.md }}>
        <Text style={[F.h2, { fontFamily: FONT[600] }]} accessibilityRole="header">
          Weitere Nährwerte
        </Text>
        <Text style={[F.small, { color: C.muted }]}>{cake ? 'pro Stück' : 'pro Portion'}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          <Stat testID="nut-iron" label="Eisen" value={microVal('iron')} unit="mg" approx={microApprox} pct={pct('iron')} />
          <Stat testID="nut-magnesium" label="Magnesium" value={microVal('magnesium')} unit="mg" approx={microApprox} pct={pct('magnesium')} />
          <Stat testID="nut-vitc" label="Vitamin C" value={microVal('vitC')} unit="mg" approx={microApprox} pct={pct('vitC')} />
          <Stat testID="nut-omega3" label="Omega-3" value={microVal('omega3')} unit="g" approx={microApprox} pct={pct('omega3')} />
          <Stat testID="nut-kcal" label="Energie" value={empty ? undefined : ps.kcal} unit="kcal" approx={macroApprox} pct={pctOn && need?.kcal ? (ps.kcal / need.kcal) * 100 : undefined} />
          <Stat testID="nut-fiber" label="Ballaststoffe" value={empty ? undefined : ps.fiber} unit="g" approx={macroApprox} />
        </View>
        <Pressable testID="more-nutrients" accessibilityRole="button" accessibilityState={{ expanded: more }} onPress={() => setMore(!more)} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 32 }}>
          <Ionicons name={more ? 'chevron-up' : 'chevron-down'} size={16} color={C.navy} />
          <Text style={[F.small, { fontFamily: FONT[700], color: C.navy }]}>{part === 'more' ? 'Mehr anzeigen' : 'Weitere Nährwerte'}</Text>
        </Pressable>
        {more && (
          <View style={{ gap: 6 }} testID="more-nutrients-list">
            <Text style={[F.small, F.num, { color: C.navy }]} testID="macros-per-serving">
              Kohlenhydrate {fmtNum(ps.carbs)} g · Fett {fmtNum(ps.fat)} g · Zucker {microVal('sugar') === undefined ? '–' : `${n1(m.perServing.sugar)} g`}
            </Text>
            <Text style={[F.small, F.num, { color: C.navy }]}>
              Calcium {microVal('calcium') === undefined ? '–' : `${fmtNum(m.perServing.calcium)} mg`} · Zink {microVal('zinc') === undefined ? '–' : `${n1(m.perServing.zinc)} mg`}
            </Text>
            <Text style={[F.small, F.num, { color: C.navy }]} testID="protein-total">
              {cake ? `Ganzer Kuchen (${cakePieces(recipe)} Stücke)` : `Für ${fmtNum(k, 1)} Portionen`}: {fmtNum(ps.protein * k)} g Protein · {fmtNum(ps.kcal * k)} kcal
            </Text>
            {need && (
              <Pressable testID="pct-toggle" accessibilityRole="switch" aria-checked={pctOn} onPress={() => setPctOn(!pctOn)} style={{ alignSelf: 'flex-start', paddingHorizontal: 12, paddingVertical: 6, borderRadius: R.pill, backgroundColor: pctOn ? C.navy : C.sand }}>
                <Text style={{ fontFamily: FONT[600], fontSize: 13, color: pctOn ? C.white : C.navy }}>% Tagesbedarf anzeigen</Text>
              </Pressable>
            )}
          </View>
        )}
        <Text style={[F.small, { color: C.muted }]} testID="nutrition-note">
          {n.manualProtein ? 'Protein manuell festgelegt. ' : ''}{n.fromSource.length ? `${n.fromSource.map((k) => NUTR_WORD[k]).join(', ')} laut Rezeptvorlage, sonst geschätzt (BLS/USDA)` : 'Geschätzte Werte (BLS/USDA)'}
          {m.gaps.length || n.provisional ? ` · „ca.“ = unvollständig, keine Daten für: ${[...new Set([...n.missing.map((x) => (x.reason === "nach Gefühl" ? `${x.name} (nach Gefühl)` : x.name)), ...m.gaps])].join(', ')}` : ''}
        </Text>
      </View>
    );
  return (
    <View testID={testID} style={{ backgroundColor: C.white, borderRadius: 22, padding: S.lg, gap: S.md }}>
      <Row style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={[F.small, { color: C.muted }]} testID={`${testID}-unit`}>{cake ? 'Nährwerte pro Stück' : 'Nährwerte pro Portion'}</Text>
        {cake ? (
          <View testID={`${testID}-cake`} style={{ backgroundColor: C.sand, borderRadius: R.pill, paddingHorizontal: 12, paddingVertical: 6 }}>
            <Text style={[F.small, F.num, { fontFamily: FONT[600], color: C.navy }]}>{cakeLabel(recipe)}</Text>
          </View>
        ) : onServings && <Stepper testID="detail-servings" label="Portionen" value={k} onChange={onServings} step={1} min={1} format={(v) => `${fmtNum(v, 1)} Port.`} />}
      </Row>
      <Row style={{ alignItems: 'center', justifyContent: 'space-between', flexWrap: 'nowrap' }}>
        <View style={{ flex: 1 }}>
          <Text style={[F.num, { fontFamily: FONT[700], fontSize: 46, lineHeight: 52, color: C.navy }]} testID="protein-per-serving">
            {empty ? '–' : `${n.provisional ? 'ca. ' : ''}${fmtNum(ps.protein)} g`}
          </Text>
          <Text style={[F.h2, { fontFamily: FONT[500], fontSize: 22 }]}>Protein</Text>
        </View>
        {proteinPct !== undefined && <Ring testID="protein-ring" pct={proteinPct} label={`${Math.round(proteinPct)} %`} sub="Tagesziel" />}
      </Row>
      <View style={{ height: 1, backgroundColor: C.line }} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        <Stat testID="nut-iron" label="Eisen" value={microVal('iron')} unit="mg" approx={microApprox} pct={pct('iron')} />
        <Stat testID="nut-magnesium" label="Magnesium" value={microVal('magnesium')} unit="mg" approx={microApprox} pct={pct('magnesium')} />
        <Stat testID="nut-vitc" label="Vitamin C" value={microVal('vitC')} unit="mg" approx={microApprox} pct={pct('vitC')} />
        <Stat testID="nut-omega3" label="Omega-3" value={microVal('omega3')} unit="g" approx={microApprox} pct={pct('omega3')} />
        <Stat testID="nut-kcal" label="Energie" value={empty ? undefined : ps.kcal} unit="kcal" approx={macroApprox} pct={pctOn && need?.kcal ? (ps.kcal / need.kcal) * 100 : undefined} />
        <Stat testID="nut-fiber" label="Ballaststoffe" value={empty ? undefined : ps.fiber} unit="g" approx={macroApprox} />
      </View>
      <Pressable testID="more-nutrients" accessibilityRole="button" accessibilityState={{ expanded: more }} onPress={() => setMore(!more)} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 32 }}>
        <Ionicons name={more ? 'chevron-up' : 'chevron-down'} size={16} color={C.navy} />
        <Text style={[F.small, { fontFamily: FONT[700], color: C.navy }]}>Weitere Nährwerte</Text>
      </Pressable>
      {more && (
        <View style={{ gap: 6 }} testID="more-nutrients-list">
{part === 'all' && (
          <Text style={[F.small, F.num, { color: C.navy }]} testID="nut-veg">
            Gemüse {empty ? '–' : `${macroApprox === 'min' ? 'ca. ' : ''}${fmtNum(ps.veg)} g`} · Obst {empty ? '–' : `${fmtNum(ps.fruit)} g`}
          </Text>
          )}
          <Text style={[F.small, F.num, { color: C.navy }]} testID="macros-per-serving">
            Kohlenhydrate {fmtNum(ps.carbs)} g · Fett {fmtNum(ps.fat)} g · Zucker {microVal('sugar') === undefined ? '–' : `${n1(m.perServing.sugar)} g`}
          </Text>
          <Text style={[F.small, F.num, { color: C.navy }]}>
            Calcium {microVal('calcium') === undefined ? '–' : `${fmtNum(m.perServing.calcium)} mg`} · Zink {microVal('zinc') === undefined ? '–' : `${n1(m.perServing.zinc)} mg`}
          </Text>
          <Text style={[F.small, F.num, { color: C.navy }]} testID="protein-total">
            {cake ? `Ganzer Kuchen (${cakePieces(recipe)} Stücke)` : `Für ${fmtNum(k, 1)} Portionen`}: {fmtNum(ps.protein * k)} g Protein · {fmtNum(ps.kcal * k)} kcal
          </Text>
          {need && (
            <Pressable testID="pct-toggle" accessibilityRole="switch" aria-checked={pctOn} onPress={() => setPctOn(!pctOn)} style={{ alignSelf: 'flex-start', paddingHorizontal: 12, paddingVertical: 6, borderRadius: R.pill, backgroundColor: pctOn ? C.navy : C.sand }}>
              <Text style={{ fontFamily: FONT[600], fontSize: 13, color: pctOn ? C.white : C.navy }}>% Tagesbedarf anzeigen</Text>
            </Pressable>
          )}
        </View>
      )}
      <Text style={[F.small, { color: C.muted }]} testID="nutrition-note">
        {n.manualProtein ? 'Protein manuell festgelegt. ' : ''}{n.fromSource.length ? `${n.fromSource.map((k) => NUTR_WORD[k]).join(', ')} laut Rezeptvorlage, sonst geschätzt (BLS/USDA)` : 'Geschätzte Werte (BLS/USDA)'}
        {m.gaps.length || n.provisional ? ` · „ca.“ = unvollständig, keine Daten für: ${[...new Set([...n.missing.map((x) => (x.reason === "nach Gefühl" ? `${x.name} (nach Gefühl)` : x.name)), ...m.gaps])].join(', ')}` : ''}
      </Text>
    </View>
  );
}
