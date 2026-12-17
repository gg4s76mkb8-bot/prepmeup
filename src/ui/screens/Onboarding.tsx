/**
 * Onboarding (Schritt für Schritt) – nur bei der Ersteinrichtung; später als Profil-Editor nutzbar.
 * 1 Persönliche Daten · 2 Ziel · 3 Aktivität · 4 Präferenzen · 5 Unverträglichkeiten
 * 6 Lebensmittel (optional) · 7 Bedarf (transparent, anpassbar) · 8 Design
 */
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
  GOALS,
  INTOLERANCES,
  QUICK_EXCLUDES,
  RESTRICTION_CLASS_LABEL,
} from '../../domain/person';
import { HISTAMINE_DISCLAIMER } from '../../domain/rules';
import { DietPref, IntoleranceKey, Profile, Sex, ThemeMode } from '../../domain/types';
import { fmtNum } from '../../domain/units';
import { useStore } from '../../store/store';
import { Button, Card, Chip, Field, IconName, Notice, Row, Segmented } from '../components';
import { useLayout } from '../hooks';
import { applyTheme, C, F, FONT, R, S, THEMES } from '../theme';

const num = (s: string) => {
  const n = Number(s.trim().replace(',', '.'));
  return s.trim() && Number.isFinite(n) && n > 0 ? n : undefined;
};

/** TT.MM.JJJJ → JJJJ-MM-TT */
export function parseGermanDate(s: string): string | undefined {
  const m = s.trim().match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
  if (!m) return undefined;
  const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || y < 1900 || y > new Date().getFullYear()) return undefined;
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}
const toGerman = (iso?: string) => (iso ? iso.split('-').reverse().join('.') : '');

const STEPS = ['Persönliche Daten', 'Ziel', 'Aktivität', 'Präferenzen', 'Unverträglichkeiten', 'Lebensmittel', 'Dein Bedarf', 'Design'];

function BigOption({ label, text, icon, selected, onPress, testID }: { label: string; text?: string; icon?: string; selected: boolean; onPress: () => void; testID?: string }) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="radio"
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
      <Ionicons name={selected ? 'checkmark-circle' : 'ellipse-outline'} size={24} color={C.navy} />
    </Pressable>
  );
}

export function ProfileWizard({ mode, onDone, startStep = 0 }: { mode: 'onboarding' | 'edit'; onDone: () => void; startStep?: number }) {
  const stored = useStore((s) => s.profile);
  const setProfile = useStore((s) => s.setProfile);
  const insets = useSafeAreaInsets();
  const { tablet } = useLayout();
  const [step, setStep] = useState(startStep);
  const [p, setP] = useState<Profile>(() => ({ ...stored }));
  const up = (x: Partial<Profile>) => setP((cur) => ({ ...cur, ...x }));

  // Schritt 1: Eingabefelder als Text
  const [name, setName] = useState(stored.name ?? '');
  const [birth, setBirth] = useState(toGerman(stored.birthDate));
  const [age, setAge] = useState(stored.birthDate ? '' : String(stored.age));
  const [height, setHeight] = useState(stored.heightCm ? String(stored.heightCm) : '');
  const [weight, setWeight] = useState(String(stored.weightKg).replace('.', ','));
  const [target, setTarget] = useState(stored.targetWeightKg ? String(stored.targetWeightKg).replace('.', ',') : '');
  const [query, setQuery] = useState('');

  const step1Errors = useMemo(() => {
    const e: string[] = [];
    if (!name.trim()) e.push('Vorname');
    const bd = birth.trim() ? parseGermanDate(birth) : undefined;
    if (birth.trim() && !bd) e.push('Geburtsdatum (TT.MM.JJJJ)');
    if (!birth.trim() && !(num(age) && num(age)! < 120)) e.push('Alter oder Geburtsdatum');
    if (!(num(height) && num(height)! > 50 && num(height)! < 250)) e.push('Größe');
    if (!(num(weight) && num(weight)! > 2 && num(weight)! < 350)) e.push('Gewicht');
    return e;
  }, [name, birth, age, height, weight]);

  const commitStep1 = () => {
    const birthDate = birth.trim() ? parseGermanDate(birth) : undefined;
    up({
      name: name.trim(),
      birthDate,
      age: ageFrom(birthDate, Math.round(num(age) ?? p.age)),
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
            <Text style={F.small}>Diese Angaben brauchen wir, um deinen Bedarf nachvollziehbar zu berechnen. Sie bleiben in deinem Konto und sind für niemanden sonst sichtbar.</Text>
            <Field testID="ob-name" label="Vorname" value={name} onChangeText={setName} autoComplete="given-name" />
            <Row style={{ alignItems: 'flex-start', flexWrap: 'wrap' }}>
              <Field testID="ob-birth" label="Geburtsdatum (optional)" placeholder="TT.MM.JJJJ" value={birth} onChangeText={setBirth} keyboardType="numbers-and-punctuation" style={{ flex: 1, minWidth: 150 }} />
              <Field testID="ob-age" label="oder Alter" value={age} onChangeText={setAge} keyboardType="number-pad" editable={!birth.trim()} style={{ flex: 1, minWidth: 100 }} />
            </Row>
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
            <Row style={{ alignItems: 'flex-start', flexWrap: 'wrap' }}>
              <Field testID="ob-height" label="Größe (cm)" value={height} onChangeText={setHeight} keyboardType="number-pad" style={{ flex: 1, minWidth: 100 }} />
              <Field testID="ob-weight" label="Gewicht (kg)" value={weight} onChangeText={setWeight} keyboardType="decimal-pad" style={{ flex: 1, minWidth: 100 }} />
              <Field testID="ob-target" label="Zielgewicht (optional)" value={target} onChangeText={setTarget} keyboardType="decimal-pad" style={{ flex: 1, minWidth: 120 }} />
            </Row>
            {step1Errors.length > 0 && <Text style={[F.tiny, { color: C.ink }]}>Noch offen: {step1Errors.join(', ')}</Text>}
          </View>
        );
      case 1:
        return (
          <View style={{ gap: S.sm }} accessibilityRole="radiogroup">
            {GOALS.map((g) => (
              <BigOption key={g.id} testID={`goal-${g.id}`} label={g.label} text={g.text} icon={g.icon} selected={p.goal === g.id} onPress={() => up({ goal: g.id })} />
            ))}
            {child && <Notice text="Für Kinder und Jugendliche berechnet Prepmeup keine Defizite oder Diäten – nur altersgerechte Orientierungswerte." />}
          </View>
        );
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

  return (
    <View style={{ flex: 1, backgroundColor: C.sand, paddingTop: mode === 'onboarding' ? insets.top : 0 }} testID="onboarding">
      <View style={{ paddingHorizontal: S.lg, paddingTop: S.lg, gap: S.sm, maxWidth: 760, width: '100%', alignSelf: 'center' }}>
        <Text style={F.eyebrow}>
          Schritt {step + 1} von {STEPS.length}
          {step === 5 ? ' · optional' : ''}
        </Text>
        <Text style={F.title} accessibilityRole="header">
          {STEPS[step]}
        </Text>
        <View style={{ flexDirection: 'row', gap: 4 }} accessibilityElementsHidden>
          {STEPS.map((_, i) => (
            <View key={i} style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: i <= step ? C.navy : C.sandDeep }} />
          ))}
        </View>
      </View>
      <ScrollView contentContainerStyle={{ padding: S.lg, gap: S.md, maxWidth: 760, width: '100%', alignSelf: 'center', paddingBottom: 120 }} keyboardShouldPersistTaps="handled">
        {body()}
      </ScrollView>
      <View style={{ flexDirection: 'row', gap: S.sm, padding: S.lg, paddingBottom: S.lg + insets.bottom, borderTopWidth: 1, borderTopColor: C.line, backgroundColor: C.card, justifyContent: tablet ? 'flex-end' : 'space-between' }}>
        {step > 0 ? <Button kind="ghost" label="Zurück" icon="chevron-back" onPress={() => setStep(step - 1)} testID="ob-back" /> : mode === 'edit' ? <Button kind="ghost" label="Abbrechen" onPress={onDone} /> : <View />}
        {step === 5 && <Button kind="soft" label="Überspringen" onPress={() => setStep(6)} testID="ob-skip" />}
        {mode === 'edit' && step < STEPS.length - 1 && step !== 0 && <Button kind="soft" label="Speichern" onPress={finish} testID="ob-save" />}
        <Button
          testID="ob-next"
          kind="primary"
          label={step === STEPS.length - 1 ? (mode === 'edit' ? 'Speichern' : 'Los geht’s') : 'Weiter'}
          icon={step === STEPS.length - 1 ? 'checkmark' : 'chevron-forward'}
          disabled={(step === 0 && step1Errors.length > 0) || (step === 1 && !p.goal) || (step === 2 && !p.activityLevel)}
          onPress={next}
        />
      </View>
    </View>
  );
}
