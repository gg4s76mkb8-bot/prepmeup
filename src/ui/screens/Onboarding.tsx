/**
 * Onboarding (Schritt für Schritt) – nur bei der Ersteinrichtung; später als Profil-Editor nutzbar.
 * 1 Persönliche Daten · 2 Ziel · 3 Aktivität · 4 Präferenzen · 5 Unverträglichkeiten
 * 6 Lebensmittel (optional) · 7 Bedarf (transparent, anpassbar) · 8 Design
 */
import { parseGermanDate } from '../../domain/person';
import { BRAND_CLAIM } from '../brand';
import { Logo } from '../Logo';
import { BODY_GOAL_LABEL, BODY_GOALS, LIFE_GOALS, bodyGoalsOf, goalConflict, lifeGoalsOf, needsPrimary, withGoals } from '../../domain/goals';
import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FOODS, Food, normalizeName } from '../../domain/foods';
import { computeNeeds, recommendedSettings } from '../../domain/needs';
import {
  ACTIVITY_LEVELS,
  ageFrom,
  DIET_PREFS,
  INTOLERANCES,
  QUICK_EXCLUDES,
  RESTRICTION_CLASS_LABEL,
} from '../../domain/person';
import { HISTAMINE_DISCLAIMER } from '../../domain/rules';
import { BodyGoal, DietPref, IntoleranceKey, LifeGoal, Profile, Sex, ThemeMode } from '../../domain/types';
import { fmtNum } from '../../domain/units';
import { useStore } from '../../store/store';
import { Button, Card, Chip, Field, IconName, Notice, Row, Segmented, Stepper } from '../components';
import { useLayout } from '../hooks';
import { useDevice } from '../../store/device';
import { DateWheel, HeightWheel, WeightWheel } from '../Wheel';
import { alternativesText, LOW_MEAT_DEFAULT, meatBudget, MEAT_MEALS_MAX, MEAT_MEALS_MIN } from '../../domain/lowMeat';
import { applyTheme, C, F, FONT, R, S, THEMES } from '../theme';

const num = (s: string) => {
  const n = Number(s.trim().replace(',', '.'));
  return s.trim() && Number.isFinite(n) && n > 0 ? n : undefined;
};

/** TT.MM.JJJJ → JJJJ-MM-TT */
export { parseGermanDate };
export const toGerman = (iso?: string) => (iso ? iso.split('-').reverse().join('.') : '');

/** Tippen ohne Punkte: „01021990“ → „01.02.1990“ */
export function formatDateInput(v: string): string {
  if (/[^\d]/.test(v.replace(/\./g, ''))) return v;
  const d = v.replace(/\D/g, '').slice(0, 8);
  if (v.includes('.') && !/^\d{2}\.\d{2}\.?\d*$/.test(v)) return v;
  return [d.slice(0, 2), d.slice(2, 4), d.slice(4, 8)].filter(Boolean).join('.');
}

/** Geburtsdatum mit automatisch berechnetem Alter direkt daneben. */
export function BirthDateField({ value, onChange, testID, label = 'Geburtsdatum', child }: { value: string; onChange: (v: string) => void; testID?: string; label?: string; child?: boolean }) {
  const iso = value.trim() ? parseGermanDate(value) : undefined;
  const age = iso ? ageFrom(iso, 0) : undefined;
  const ageBox = (
    <View
      testID={testID ? `${testID}-age` : undefined}
      accessibilityLiveRegion="polite"
      accessibilityLabel={age !== undefined ? `Alter: ${age} Jahre` : 'Alter wird aus dem Geburtsdatum berechnet'}
      style={{ minWidth: 110, minHeight: 48, paddingHorizontal: S.md, paddingVertical: 6, borderRadius: R.md, backgroundColor: age !== undefined ? C.pinkSoft : C.sand, justifyContent: 'center' }}
    >
      <Text style={F.tiny}>Alter</Text>
      <Text style={[F.h3, F.num]}>{age !== undefined ? `${age} ${age === 1 ? 'Jahr' : 'Jahre'}` : '–'}</Text>
    </View>
  );
  if (!iso) {
    // noch kein Datum: Rädchen erst auf Wunsch öffnen (kein stillschweigend gesetztes Datum)
    const y = new Date().getFullYear() - (child ? 6 : 30);
    return (
      <View style={{ gap: 6 }}>
        <Text style={[F.small, { fontFamily: FONT[600], color: C.navy }]}>{label}</Text>
        <Row style={{ alignItems: 'center' }}>
          <Button testID={testID ? `${testID}-open` : undefined} kind="soft" icon="calendar-outline" label="Geburtsdatum auswählen" onPress={() => onChange(toGerman(`${y}-01-01`))} />
          {ageBox}
        </Row>
      </View>
    );
  }
  return <DateWheel testID={testID} title={label} child={child} iso={iso} onChange={(v) => onChange(toGerman(v))} aside={ageBox} />;
}

/** Mindestens ein Ziel gewählt und kein offener Widerspruch */
export const goalsComplete = (p: Profile) => {
  const body = bodyGoalsOf(p);
  return body.length + lifeGoalsOf(p).length > 0 && !needsPrimary(body, p.primaryGoal);
};

/** Ziele in zwei Kategorien mit Mehrfachauswahl; bei Widerspruch wird nach dem Hauptziel gefragt. */
export function GoalPicker({ p, child, onChange, compact }: { p: Profile; child: boolean; onChange: (x: Partial<Profile>) => void; compact?: boolean }) {
  const Opt = compact ? CompactOption : BigOption;
  const body = bodyGoalsOf(p);
  const life = lifeGoalsOf(p);
  // Für Kinder und Jugendliche keine Gewichtsziele (keine Diäten oder Defizite)
  const bodyOptions = BODY_GOALS.filter((g) => !child || g.id === 'healthy' || g.id === 'performance');
  const conflict = goalConflict(body);
  const setBody = (next: BodyGoal[]) => onChange(withGoals(next, life, p.primaryGoal));
  const setLife = (next: LifeGoal[]) => onChange(withGoals(body, next, p.primaryGoal));
  const toggleIn = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  return (
    <View style={{ gap: S.md }}>
      {!compact && <Text style={F.small}>Wähle alles, was auf dich zutrifft – mehrere Ziele sind möglich. Organisatorische Ziele ergänzen deine persönlichen Ziele und widersprechen ihnen nie.</Text>}
      <Text style={F.eyebrow} accessibilityRole="header">
        Persönliche Ernährungs- & Fitnessziele
      </Text>
      <View style={{ gap: compact ? 0 : S.sm }}>
        {bodyOptions.map((g) => (
          <Opt key={g.id} multi testID={`goal-${g.id}`} label={g.label} text={g.text} icon={g.icon} selected={body.includes(g.id)} onPress={() => setBody(toggleIn(body, g.id))} />
        ))}
      </View>
      {child && <Notice text="Für Kinder und Jugendliche berechnet Prepmeup keine Defizite oder Diäten – nur altersgerechte Orientierungswerte." />}
      {conflict.length > 0 && (
        <Notice tone="pink" icon="git-compare-outline" text={`${conflict.map((g) => BODY_GOAL_LABEL[g]).join(' und ')} widersprechen sich bei der Energiezufuhr. Was ist dein Hauptziel?`}>
          <Row testID="primary-goal">
            {conflict.map((g) => (
              <Chip key={g} testID={`primary-${g}`} label={BODY_GOAL_LABEL[g]} selected={p.primaryGoal === g} onPress={() => onChange(withGoals(body, life, g))} />
            ))}
          </Row>
        </Notice>
      )}
      <Text style={F.eyebrow} accessibilityRole="header">
        Organisatorische Alltagsziele
      </Text>
      <View style={{ gap: compact ? 0 : S.sm }}>
        {LIFE_GOALS.map((g) => (
          <Opt key={g.id} multi testID={`life-${g.id}`} label={g.label} text={g.text} icon={g.icon} selected={life.includes(g.id)} onPress={() => setLife(toggleIn(life, g.id))} />
        ))}
      </View>
      {body.length + life.length === 0 && <Text style={F.tiny}>Bitte mindestens ein Ziel wählen.</Text>}
    </View>
  );
}

const STEPS = ['Persönliche Daten', 'Ziele', 'Aktivität', 'Präferenzen', 'Unverträglichkeiten', 'Lebensmittel', 'Dein Bedarf', 'Design'];
/** Freundliche Überschriften je Schritt (Designvorlage „Erzähl uns von dir.“) */
const HEADS: { title: string; sub: string }[] = [
  { title: 'Erzähl uns von dir.', sub: 'Damit wir deine Ernährung optimal auf dich abstimmen können.' },
  { title: 'Was möchtest du erreichen?', sub: 'Mehrere Ziele sind möglich.' },
  { title: 'Wie aktiv bist du?', sub: 'Dein Alltag bestimmt deinen Energiebedarf.' },
  { title: 'Wie isst du am liebsten?', sub: 'Wir planen nur, was zu dir passt.' },
  { title: 'Was verträgst du nicht?', sub: 'Diese Regeln gelten für jedes Rezept und jeden Plan.' },
  { title: 'Was magst du nicht?', sub: 'Optional – einzelne Lebensmittel ausschließen.' },
  { title: 'Dein Tagesbedarf.', sub: 'Transparent berechnet – und jederzeit anpassbar.' },
  { title: 'Dein Look.', sub: 'Wähle das Farbschema, das dir gefällt.' },
];

/** Kompakte Zeile: kleines Icon, Titel, Info-Icon (Erklärung nur auf Wunsch), Häkchen. */
export function CompactOption({ label, text, icon, selected, onPress, testID, multi }: { label: string; text?: string; icon?: string; selected: boolean; onPress: () => void; testID?: string; multi?: boolean }) {
  const [info, setInfo] = useState(false);
  return (
    <View style={{ borderRadius: R.md, backgroundColor: selected ? C.pinkSoft : 'transparent' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Pressable
          testID={testID}
          accessibilityRole={multi ? 'checkbox' : 'radio'}
          aria-checked={selected}
          accessibilityLabel={label}
          onPress={onPress}
          style={({ pressed }) => ({ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 46, paddingHorizontal: 10, opacity: pressed ? 0.7 : 1 })}
        >
          {icon ? <Ionicons name={icon as IconName} size={19} color={C.navy} /> : null}
          <Text style={[F.body, { flex: 1, fontSize: 15, fontFamily: selected ? FONT[600] : FONT[400] }]}>{label}</Text>
        </Pressable>
        {text ? (
          <Pressable testID={testID ? `${testID}-info` : undefined} accessibilityRole="button" accessibilityLabel={`Info zu ${label}`} aria-expanded={info} onPress={() => setInfo(!info)} hitSlop={6} style={{ width: 36, height: 40, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name={info ? 'information-circle' : 'information-circle-outline'} size={18} color={C.muted} />
          </Pressable>
        ) : null}
        <Pressable onPress={onPress} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: 38, height: 40, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name={selected ? 'checkmark-circle' : multi ? 'ellipse-outline' : 'radio-button-off'} size={22} color={selected ? C.pinkDeep : C.coastStrong} />
        </Pressable>
      </View>
      {info && text ? <Text style={[F.tiny, { paddingLeft: 41, paddingRight: 12, paddingBottom: 8 }]}>{text}</Text> : null}
    </View>
  );
}

function BigOption({ label, text, icon, selected, onPress, testID, multi }: { label: string; text?: string; icon?: string; selected: boolean; onPress: () => void; testID?: string; multi?: boolean }) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole={multi ? 'checkbox' : 'radio'}
      aria-checked={selected}
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: S.md,
        minHeight: 64,
        padding: S.md,
        borderRadius: R.md,
        borderWidth: 2,
        borderColor: selected ? C.navy : C.line,
        backgroundColor: selected ? C.pinkSoft : C.card,
        opacity: pressed ? 0.8 : 1,
      })}
    >
      {icon ? (
        <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: selected ? C.pink : C.coast, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name={icon as IconName} size={22} color={selected ? C.ink : C.navy} />
        </View>
      ) : null}
      <View style={{ flex: 1 }}>
        <Text style={[F.h3, { fontSize: 16 }]}>{label}</Text>
        {text ? <Text style={F.tiny}>{text}</Text> : null}
      </View>
      <Ionicons name={multi ? (selected ? 'checkbox' : 'square-outline') : selected ? 'checkmark-circle' : 'ellipse-outline'} size={24} color={C.navy} />
    </Pressable>
  );
}

/** „Wenig Fleisch“: optionale Anzahl fleischhaltiger Mahlzeiten pro Woche + passende Proteinquellen. */
export function LowMeatCard({ p, onChange, testID = 'low-meat' }: { p: Profile; onChange: (n: number) => void; testID?: string }) {
  const excluded = p.prefs?.some((x) => x === 'vegetarian' || x === 'vegan' || x === 'pescetarian');
  const alt = alternativesText(p, 6);
  return (
    <Card style={{ gap: S.sm }} testID={testID}>
      <Text style={F.h3}>Wenig Fleisch</Text>
      {excluded ? (
        <Text style={F.small}>Mit deiner Auswahl „Vegetarisch“, „Vegan“ oder „Pescetarisch“ ist Fleisch bereits ausgeschlossen.</Text>
      ) : (
        <>
          <Text style={F.small}>Wochenpläne und Vorschläge sind überwiegend fleischlos. Fleisch wird weiterhin gelegentlich eingeplant – höchstens so oft, wie du hier festlegst.</Text>
          <Row style={{ alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: S.sm }}>
            <Text style={[F.body, { flex: 1, minWidth: 180 }]}>Mahlzeiten mit Fleisch pro Woche (optional)</Text>
            <Stepper testID={`${testID}-count`} label="Mahlzeiten mit Fleisch pro Woche" value={meatBudget(p) ?? LOW_MEAT_DEFAULT} step={1} min={MEAT_MEALS_MIN} max={MEAT_MEALS_MAX} format={(v) => `${v}×`} onChange={onChange} />
          </Row>
        </>
      )}
      {!!alt && <Text style={F.small} testID={`${testID}-alternatives`}>Proteinquellen, die zu deinen Angaben passen: {alt}. Dein Proteinbedarf bleibt das Ziel jedes Wochenplans.</Text>}
    </Card>
  );
}

export function ProfileWizard({ mode, onDone, startStep = 0 }: { mode: 'onboarding' | 'edit'; onDone: () => void; startStep?: number }) {
  const stored = useStore((s) => s.profile);
  const setProfile = useStore((s) => s.setProfile);
  const insets = useSafeAreaInsets();
  const { tablet } = useLayout();
  const [step, setStep] = useState(startStep);
  // vorausgewählt: das bereits auf dem Startbildschirm gewählte Farbschema (kein Pflichtschritt)
  const [p, setP] = useState<Profile>(() => ({ ...stored, theme: stored.theme ?? useDevice.getState().theme }));
  const up = (x: Partial<Profile>) => setP((cur) => ({ ...cur, ...x }));

  // Schritt 1: Eingabefelder als Text
  const [name, setName] = useState(stored.name ?? '');
  const [birth, setBirth] = useState(toGerman(stored.birthDate));
  // Rädchen zeigen immer einen Wert – der angezeigte Startwert gilt als gewählt
  const [height, setHeight] = useState(stored.heightCm ? String(stored.heightCm) : '170');
  const [weight, setWeight] = useState(String(stored.weightKg).replace('.', ','));
  const [target, setTarget] = useState(stored.targetWeightKg ? String(stored.targetWeightKg).replace('.', ',') : '');
  const [query, setQuery] = useState('');

  const step1Errors = useMemo(() => {
    const e: string[] = [];
    if (!name.trim()) e.push('Vorname');
    const bd = birth.trim() ? parseGermanDate(birth) : undefined;
    if (!bd || ageFrom(bd, 0) > 120) e.push('Geburtsdatum');
    if (!(num(height) && num(height)! > 50 && num(height)! < 250)) e.push('Größe');
    if (!(num(weight) && num(weight)! > 2 && num(weight)! < 350)) e.push('Gewicht');
    return e;
  }, [name, birth, height, weight]);

  const stepChild = (() => {
    const bd = birth.trim() ? parseGermanDate(birth) : undefined;
    return bd ? ageFrom(bd, p.age) < 18 : false;
  })();

  const commitStep1 = () => {
    const birthDate = birth.trim() ? parseGermanDate(birth) : undefined;
    up({
      name: name.trim(),
      birthDate,
      // Alter wird nicht eingegeben, sondern aus dem Geburtsdatum berechnet
      age: ageFrom(birthDate, p.age),
      heightCm: Math.round(num(height)!),
      weightKg: num(weight)!,
      targetWeightKg: num(target),
    });
  };

  const needs = useMemo(() => computeNeeds({ ...p, ...recommendedSettings(p), manualProteinTarget: p.manualProteinTarget, manualKcal: p.manualKcal }), [p]);
  const child = p.age < 18;

  const next = () => {
    if (step === 0) {
      if (step1Errors.length) return;
      commitStep1();
    }
    if (step === 6 && !p.needsBasis) up(recommendedSettings(p));
    if (step < STEPS.length - 1) setStep(step + 1);
    else finish();
  };

  const finish = () => {
    const rec = recommendedSettings(p);
    const final: Profile = {
      ...p,
      ...rec,
      // manuelle Werte bleiben erhalten
      manualProteinTarget: p.manualProteinTarget,
      manualKcal: p.manualKcal,
      manualCarbsG: p.manualCarbsG,
      manualFatG: p.manualFatG,
      vegGoalG: p.vegGoalG !== stored.vegGoalG ? p.vegGoalG : (rec.vegGoalG ?? p.vegGoalG),
      onboarded: true,
    };
    setProfile(final);
    applyTheme(final.theme);
    onDone();
  };

  const toggle = <T,>(list: T[] | undefined, v: T) => (list?.includes(v) ? list.filter((x) => x !== v) : [...(list ?? []), v]);

  const blocked = p.rules.blocked;
  const toggleBlocked = (key: string, nm: string) =>
    up({ rules: { ...p.rules, blocked: blocked.some((b) => b.key === key) ? blocked.filter((b) => b.key !== key) : [...blocked, { key, name: nm }] } });
  const setTol = (key: string, t?: 'ok' | 'unclear' | 'no') => {
    const tolerances = { ...p.rules.tolerances };
    if (t) tolerances[key] = t;
    else delete tolerances[key];
    up({ rules: { ...p.rules, tolerances } });
  };

  const foods = useMemo(() => {
    const q = normalizeName(query);
    if (q.length < 2) return [] as Food[];
    return FOODS.filter((f) => normalizeName(f.name).includes(q) || f.aliases.some((a) => normalizeName(a).includes(q))).slice(0, 12);
  }, [query]);

  const body = () => {
    switch (step) {
      case 0:
        return (
          <View style={{ gap: S.md }}>
            <Field plain testID="ob-name" label="Wie heißt du?" placeholder="Dein Vorname" value={name} onChangeText={setName} autoComplete="given-name" />
            <BirthDateField testID="ob-birth" value={birth} onChange={setBirth} />
            <Text style={[F.small, { color: C.navy, fontFamily: FONT[600] }]}>Geschlecht (für die Grundumsatz-Formel)</Text>
            <Segmented<Sex>
              label="Geschlecht"
              value={p.sex}
              onChange={(sex) => up({ sex })}
              options={[
                { value: 'female', label: 'weiblich' },
                { value: 'male', label: 'männlich' },
                { value: 'unspecified', label: 'keine Angabe' },
              ]}
            />
            <View style={{ flexDirection: tablet ? 'row' : 'column', gap: S.md }}>
              <View style={{ flex: tablet ? 1 : undefined }}>
                <HeightWheel testID="ob-height" title="Wie groß bist du?" value={num(height) ?? 170} onChange={(v) => setHeight(String(v))} />
              </View>
              <View style={{ flex: tablet ? 1 : undefined }}>
                <WeightWheel testID="ob-weight" title="Wie viel wiegst du?" value={num(weight) ?? 70} onChange={(v) => setWeight(String(v).replace('.', ','))} />
              </View>
            </View>
            {!stepChild && (
              <View style={{ gap: S.sm }}>
                <Pressable testID="ob-target-toggle" accessibilityRole="checkbox" aria-checked={!!target} onPress={() => setTarget(target ? '' : (weight || '70'))} style={{ flexDirection: 'row', gap: 10, alignItems: 'center', minHeight: 44 }}>
                  <Ionicons name={target ? 'checkbox' : 'square-outline'} size={24} color={C.navy} />
                  <Text style={[F.small, { flex: 1, color: C.navy }]}>Wunschgewicht festlegen (optional)</Text>
                </Pressable>
                 {!!target && <WeightWheel testID="ob-target" title="Dein Wunschgewicht" value={num(target) ?? 70} onChange={(v) => setTarget(String(v).replace('.', ','))} />}
              </View>
            )}
            {step1Errors.length > 0 && <Text style={[F.tiny, { color: C.ink }]}>Noch offen: {step1Errors.join(', ')}</Text>}
          </View>
        );
      case 1:
        return <GoalPicker p={p} child={child} onChange={(x) => up(x)} />;
      case 2:
        return (
          <View style={{ gap: S.sm }} accessibilityRole="radiogroup">
            {ACTIVITY_LEVELS.map((a) => (
              <BigOption key={a.id} testID={`activity-${a.id}`} label={a.label} text={`${a.text} · PAL ${fmtNum(a.pal, 1)}`} selected={p.activityLevel === a.id} onPress={() => up({ activityLevel: a.id, activity: a.pal })} />
            ))}
            <Pressable accessibilityRole="checkbox" aria-checked={p.sportIncluded !== false} onPress={() => up({ sportIncluded: p.sportIncluded === false })} style={{ flexDirection: 'row', gap: 10, alignItems: 'center', minHeight: 44 }}>
              <Ionicons name={p.sportIncluded !== false ? 'checkbox' : 'square-outline'} size={24} color={C.navy} />
              <Text style={[F.small, { flex: 1, color: C.navy }]}>Mein Training ist in diesem Aktivitätslevel bereits enthalten (keine Doppelzählung bei Trainingseinheiten)</Text>
            </Pressable>
          </View>
        );
      case 3:
        return (
          <View style={{ gap: S.md }}>
            <Text style={F.small}>Mehrfachauswahl möglich.</Text>
            <Row style={{ flexWrap: 'wrap' }}>
              {DIET_PREFS.map((d) => (
                <Chip key={d.id} testID={`pref-${d.id}`} label={d.label} selected={p.prefs?.includes(d.id)} onPress={() => up({ prefs: toggle<DietPref>(p.prefs, d.id) })} />
              ))}
            </Row>
            {p.prefs?.includes('lowMeat') && <LowMeatCard p={p} onChange={(n) => up({ meatMealsPerWeek: n })} />}
          </View>
        );
      case 4: {
        const ints = p.intolerances ?? [];
        return (
          <View style={{ gap: S.md }}>
            <Text style={F.small}>Wähle alles Zutreffende. Prepmeup unterscheidet Allergie, medizinische Ausschlussdiät, Unverträglichkeit und Vorliebe.</Text>
            <View style={{ gap: S.sm }}>
              {INTOLERANCES.map((i) => {
                const on = ints.includes(i.id);
                return (
                  <Pressable
                    key={i.id}
                    testID={`int-${i.id}`}
                    accessibilityRole="checkbox"
                    aria-checked={on}
                    accessibilityLabel={i.label}
                    onPress={() =>
                      up({
                        intolerances: i.id === 'none' ? (on ? [] : ['none']) : toggle<IntoleranceKey>(ints.filter((x) => x !== 'none'), i.id),
                        rules: i.id === 'histamine' ? { ...p.rules, histamine: on ? 'off' : 'strict' } : p.rules,
                      })
                    }
                    style={{ flexDirection: 'row', gap: S.md, alignItems: 'center', padding: S.md, borderRadius: R.md, borderWidth: 2, borderColor: on ? C.navy : C.line, backgroundColor: on ? C.pinkSoft : C.card }}
                  >
                    <Ionicons name={on ? 'checkbox' : 'square-outline'} size={24} color={C.navy} />
                    <View style={{ flex: 1 }}>
                      <Text style={[F.body, { fontFamily: FONT[700] }]}>{i.label}</Text>
                      {i.id !== 'none' && <Text style={[F.tiny, { color: C.navy }]}>{RESTRICTION_CLASS_LABEL[i.cls]}</Text>}
                      {on && i.text ? <Text style={F.tiny}>{i.text}</Text> : null}
                    </View>
                  </Pressable>
                );
              })}
            </View>
            {ints.includes('other') && <Field label="Welche?" value={p.otherIntolerance ?? ''} onChangeText={(v) => up({ otherIntolerance: v })} />}
            {ints.includes('histamine') && <Notice tone="warn" icon="alert-circle-outline" text={HISTAMINE_DISCLAIMER} />}
          </View>
        );
      }
      case 5:
        return (
          <View style={{ gap: S.md }}>
            <Text style={F.small}>Optional: Einzelne Lebensmittel ausschließen oder deine persönliche Verträglichkeit festlegen. Du kannst diesen Schritt überspringen.</Text>
            <Row style={{ flexWrap: 'wrap' }}>
              {QUICK_EXCLUDES.map((q) => (
                <Chip key={q.key} label={q.label} selected={blocked.some((b) => b.key === q.key)} onPress={() => toggleBlocked(q.key, q.name)} />
              ))}
            </Row>
            <Field testID="ob-food-search" label="Lebensmittel suchen" placeholder="z. B. Paprika, Lachs, Hafer" value={query} onChangeText={setQuery} />
            {foods.map((f) => {
              const tol = p.rules.tolerances[f.id];
              const isBlocked = blocked.some((b) => b.key === f.id);
              return (
                <Card key={f.id} style={{ padding: S.md, gap: S.sm }}>
                  <Text style={F.h3}>{f.name}</Text>
                  <Row style={{ flexWrap: 'wrap' }}>
                    <Chip label="Ausschließen" selected={isBlocked} onPress={() => toggleBlocked(f.id, f.name)} />
                    <Chip label="Verträglich" selected={tol === 'ok'} onPress={() => setTol(f.id, tol === 'ok' ? undefined : 'ok')} />
                    <Chip label="Unklar" selected={tol === 'unclear'} onPress={() => setTol(f.id, tol === 'unclear' ? undefined : 'unclear')} />
                    <Chip label="Unverträglich" selected={tol === 'no'} onPress={() => setTol(f.id, tol === 'no' ? undefined : 'no')} />
                  </Row>
                </Card>
              );
            })}
            {blocked.length > 0 && <Text style={F.tiny}>Ausgeschlossen: {blocked.map((b) => b.name).join(', ')}</Text>}
          </View>
        );
      case 6:
        return (
          <View style={{ gap: S.md }}>
            {child ? (
              <Notice text="Für Kinder und Jugendliche zeigt Prepmeup altersgerechte Orientierungswerte – keine Kalorienziele, keine Defizite." />
            ) : (
              <Text style={F.small}>So haben wir gerechnet – alle Werte kannst du anpassen. Ändern sich Gewicht, Aktivität oder Ziel, bieten wir eine Neuberechnung an.</Text>
            )}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: S.sm }}>
              {[
                ['Energie', `${fmtNum(needs.kcal)} kcal`],
                ['Protein', `${fmtNum(needs.protein)} g`],
                ['Kohlenhydrate', `${fmtNum(needs.carbs)} g`],
                ['Fett', `${fmtNum(needs.fat)} g`],
                ['Ballaststoffe', `${fmtNum(needs.fiber)} g`],
                ['Gemüse', `${fmtNum(needs.veg)} g`],
                ['Obst', `${fmtNum(needs.fruit)} g`],
              ].map(([k, v]) => (
                <View key={k} testID={`need-${k}`} style={{ minWidth: 140, flexGrow: 1, padding: S.md, borderRadius: R.md, backgroundColor: C.card, borderWidth: 1, borderColor: C.line }}>
                  <Text style={F.eyebrow}>{k}</Text>
                  <Text style={[F.h2, F.num]}>{v}</Text>
                </View>
              ))}
            </View>
            <Card style={{ gap: S.sm }}>
              <Text style={F.h3}>Rechenweg</Text>
              {needs.explain.map((x) => (
                <Text key={x.key} style={F.tiny}>
                  <Text style={{ fontFamily: FONT[700], color: C.navy }}>{x.label}: </Text>
                  {x.calc}
                </Text>
              ))}
              {needs.notes.map((n) => (
                <Text key={n} style={F.tiny}>
                  {n}
                </Text>
              ))}
            </Card>
            {!child && (
              <Row style={{ alignItems: 'flex-start', flexWrap: 'wrap' }}>
                <Field testID="ob-protein" label="Protein (g/Tag)" placeholder={String(needs.protein)} value={p.manualProteinTarget ? String(p.manualProteinTarget) : ''} onChangeText={(v) => up({ manualProteinTarget: num(v) })} keyboardType="number-pad" style={{ flex: 1, minWidth: 120 }} />
                <Field label="Energie (kcal/Tag)" placeholder={String(needs.kcal)} value={p.manualKcal ? String(p.manualKcal) : ''} onChangeText={(v) => up({ manualKcal: num(v) })} keyboardType="number-pad" style={{ flex: 1, minWidth: 120 }} />
                <Field label="Gemüse (g/Tag)" value={String(p.vegGoalG)} onChangeText={(v) => num(v) && up({ vegGoalG: num(v)! })} keyboardType="number-pad" style={{ flex: 1, minWidth: 120 }} />
              </Row>
            )}
            {!child && (p.goal === 'lose' || p.goal === 'gain' || p.goal === 'muscle') && (
              <Pressable accessibilityRole="checkbox" aria-checked={!!p.acceptEnergyAdjust} onPress={() => up({ acceptEnergyAdjust: !p.acceptEnergyAdjust })} style={{ flexDirection: 'row', gap: 10, alignItems: 'center', minHeight: 44 }}>
                <Ionicons name={p.acceptEnergyAdjust ? 'checkbox' : 'square-outline'} size={24} color={C.navy} />
                <Text style={[F.small, { flex: 1, color: C.navy }]}>
                  Zielanpassung übernehmen ({needs.kcalAdjust > 0 ? '+' : ''}
                  {fmtNum(needs.kcalAdjust)} kcal/Tag). Ohne Bestätigung planen wir mit dem Erhaltungsbedarf.
                </Text>
              </Pressable>
            )}
          </View>
        );
      case 7:
        return (
          <View style={{ gap: S.md }} accessibilityRole="radiogroup">
            <Text style={F.small}>Wähle dein Design. Du kannst es jederzeit im Profil ändern.</Text>
            {(Object.keys(THEMES) as ThemeMode[]).map((id) => {
              const t = THEMES[id];
              const on = (p.theme ?? 'candy') === id;
              return (
                <Pressable
                  key={id}
                  testID={`theme-${id}`}
                  accessibilityRole="radio"
                  aria-checked={on}
                  accessibilityLabel={t.name}
                  onPress={() => up({ theme: id })}
                  style={{ borderRadius: R.lg, borderWidth: 2, borderColor: on ? C.navy : C.line, overflow: 'hidden', backgroundColor: '#ECE1DB' }}
                >
                  <View style={{ flexDirection: 'row', height: 56 }}>
                    <View style={{ flex: 6, backgroundColor: '#ECE1DB' }} />
                    <View style={{ flex: 3, backgroundColor: '#214669' }} />
                    <View style={{ flex: 1, backgroundColor: t.accent }} />
                  </View>
                  <View style={{ padding: S.md, flexDirection: 'row', alignItems: 'center', gap: S.md }}>
                    <View style={{ flex: 1 }}>
                      <Text style={F.h3}>{t.name}</Text>
                      <Text style={F.tiny}>{t.text}</Text>
                    </View>
                    <View style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: R.pill, backgroundColor: t.accent }}>
                      <Text style={{ fontFamily: FONT[700], color: '#13263A' }}>Aktiv</Text>
                    </View>
                    <Ionicons name={on ? 'checkmark-circle' : 'ellipse-outline'} size={26} color={C.navy} />
                  </View>
                </Pressable>
              );
            })}
          </View>
        );
    }
  };

  const head = HEADS[step];
  const canNext = !((step === 0 && step1Errors.length > 0) || (step === 1 && !goalsComplete(p)) || (step === 2 && !p.activityLevel));
  return (
    <View style={{ flex: 1, backgroundColor: C.sand, paddingTop: mode === 'onboarding' ? insets.top : 0 }} testID="onboarding">
      <View style={{ paddingHorizontal: S.lg, paddingTop: S.lg, gap: S.md, maxWidth: 760, width: '100%', alignSelf: 'center' }}>
        {mode === 'onboarding' && <Logo variant="stacked" size={30} onDark={false} align="left" />}
        <View
          style={{ flexDirection: 'row', gap: 6 }}
          accessible
          accessibilityRole="progressbar"
          accessibilityLabel={`Schritt ${step + 1} von ${STEPS.length}: ${STEPS[step]}${step === 5 ? ' (optional)' : ''}`}
          accessibilityValue={{ min: 1, max: STEPS.length, now: step + 1 }}
          testID="ob-progress"
        >
          {STEPS.map((_, i) => (
            <View key={i} style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: i <= step ? C.navy : C.sandDeep }} />
          ))}
        </View>
        <Text style={[F.title, { fontSize: 32, lineHeight: 38, marginTop: S.sm }]} accessibilityRole="header" testID="ob-title">
          {head.title}
        </Text>
        <Text style={[F.body, { marginTop: -S.xs }]}>{head.sub}</Text>
      </View>
      <ScrollView contentContainerStyle={{ padding: S.lg, gap: S.md, maxWidth: 760, width: '100%', alignSelf: 'center', paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        {body()}
      </ScrollView>
      <View style={{ gap: S.sm, paddingHorizontal: S.lg, paddingTop: S.sm, paddingBottom: S.md + insets.bottom, maxWidth: 760, width: '100%', alignSelf: 'center' }}>
        {(step === 5 || (mode === 'edit' && step < STEPS.length - 1 && step !== 0)) && (
          <View style={{ flexDirection: 'row', justifyContent: 'center', gap: S.sm }}>
            {step === 5 && <Button kind="ghost" small label="Überspringen" onPress={() => setStep(6)} testID="ob-skip" />}
            {mode === 'edit' && step < STEPS.length - 1 && step !== 0 && <Button kind="ghost" small label="Speichern und schließen" onPress={finish} testID="ob-save" />}
          </View>
        )}
        <View style={{ flexDirection: 'row', gap: S.sm }}>
          {step > 0 ? (
            <Button kind="outline" big label="" a11y="Zurück" icon="chevron-back" onPress={() => setStep(step - 1)} testID="ob-back" style={{ alignSelf: 'auto', width: 56, paddingHorizontal: 0 }} />
          ) : mode === 'edit' ? (
            <Button kind="outline" big label="" a11y="Abbrechen" icon="close" onPress={onDone} style={{ alignSelf: 'auto', width: 56, paddingHorizontal: 0 }} />
          ) : null}
          <Button
            testID="ob-next"
            kind="accent"
            big
            style={{ flex: 1 }}
            label={step === STEPS.length - 1 ? (mode === 'edit' ? 'Speichern' : 'Los geht’s') : 'Weiter'}
            disabled={!canNext}
            onPress={next}
          />
        </View>
        {mode === 'onboarding' && <Text style={[F.small, { color: C.navy, textAlign: 'center' }]}>{BRAND_CLAIM}</Text>}
      </View>
    </View>
  );
}
