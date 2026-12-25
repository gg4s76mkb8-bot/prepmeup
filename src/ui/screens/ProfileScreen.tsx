/**
 * Profil: persönliche Übersicht, kompaktes Tagesziel-Dashboard und thematisch gruppierte Einstellungen.
 * Kleine Bereiche klappen direkt auf (immer nur einer offen), umfangreiche Funktionen öffnen eigene Unterseiten.
 * Alle Änderungen werden sofort im Profil gespeichert – beim Zuklappen geht nichts verloren.
 */
import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useRef, useState } from 'react';
import { LayoutAnimation, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { FOODS, FOOD_BY_ID, normalizeName } from '../../domain/foods';
import { BODY_GOAL_LABEL, LIFE_GOAL_LABEL, bodyGoalsOf, lifeGoalsOf, needsPrimary } from '../../domain/goals';
import { computeNeeds } from '../../domain/needs';
import { ACTIVITY_LEVELS, DIET_PREFS, INTOLERANCES, PREF_LABEL, QUICK_EXCLUDES, RESTRICTION_CLASS_LABEL, ageFrom, parseGermanDate } from '../../domain/person';
import { PROTEIN_FACTOR_PRESETS, PROTEIN_REFERENCE, SPECIAL_CONDITION_LABEL, energyEstimate, proteinTarget } from '../../domain/protein';
import { CELIAC_NOTE, GLUTEN_NOTE, HISTAMINE_CANDIDATES, HISTAMINE_DISCLAIMER, histamineDefault, rulesOf } from '../../domain/rules';
import type { CatId } from '../../domain/classify';
import { Condition, DietPref, HistamineMode, IntoleranceKey, Sex, Tolerance } from '../../domain/types';
import { fmtNum } from '../../domain/units';
import { useStore } from '../../store/store';
import { useSession } from '../../sync/session';
import { BRAND_CLAIM } from '../brand';
import { Button, Chip, Field, IconName, Notice, Row, Segmented, Stepper } from '../components';
import { FoodDot } from '../FoodDot';
import { useLayout } from '../hooks';
import { useFamilyCtx } from '../people';
import { DietIcon } from '../recipeParts';
import { C, F, FONT, R, S, THEMES, ThemeId } from '../theme';
import { confirmAction, useUi } from '../uiStore';
import { HeightWheel, WeightWheel } from '../Wheel';
import { BirthDateField, GoalPicker, LowMeatCard, toGerman } from './Onboarding';
import { IconHint } from './ProfileHeader';
import { RecalcOffer } from './TodayScreen';

export { BriefPreset, ProfileBasics } from './ProfileExtras';

const num = (s: string) => {
  const n = Number(s.trim().replace(',', '.'));
  return s.trim() && Number.isFinite(n) && n > 0 ? n : undefined;
};
const inputStyle = { minHeight: 44, borderRadius: R.md, borderWidth: 1, borderColor: C.line, backgroundColor: C.white, paddingHorizontal: 12, fontSize: 16, fontFamily: FONT[400], color: C.navy } as const;

const SYNC_TEXT: Record<string, string> = {
  connecting: 'Verbinde …',
  synced: 'Dein Profil ist synchronisiert',
  saving: 'Speichert …',
  offline: 'Offline – Änderungen werden später übertragen',
  error: 'Synchronisierung gestört',
  off: 'Nicht verbunden',
};

/** kurze Namen für die Zusammenfassung im Dashboard */
const SHORT_GOAL: Record<string, string> = { healthy: 'Ausgewogen essen', performance: 'Sportliche Leistung', lose: 'Gewicht reduzieren', gain: 'Gewicht zunehmen', maintain: 'Gewicht halten' };

type Section = 'personal' | 'goals' | 'needs' | 'tolerances' | 'prefs' | 'design';

const animate = () => {
  if (Platform.OS !== 'web') LayoutAnimation.configureNext(LayoutAnimation.create(220, 'easeInEaseOut', 'opacity'));
};

// ───────────────────────── Bausteine ─────────────────────────

function Group({ title, children, testID }: { title: string; children: React.ReactNode; testID?: string }) {
  const items = React.Children.toArray(children).filter(Boolean);
  return (
    <View style={{ gap: 8 }} testID={testID}>
      <Text style={[F.eyebrow, { marginLeft: 2 }]} accessibilityRole="header">
        {title}
      </Text>
      <View style={{ backgroundColor: C.card, borderRadius: R.lg, paddingHorizontal: S.md }}>
        {items.map((c, i) => (
          <View key={i} style={i > 0 ? { borderTopWidth: 1, borderTopColor: C.sandDeep } : undefined}>
            {c}
          </View>
        ))}
      </View>
    </View>
  );
}

function MenuRow({
  icon,
  title,
  sub,
  testID,
  onPress,
  kind,
  open,
  right,
}: {
  icon: IconName;
  title: string;
  sub?: string;
  testID: string;
  onPress: () => void;
  kind: 'accordion' | 'page';
  open?: boolean;
  right?: React.ReactNode;
}) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={sub ? `${title}, ${sub}` : title}
      aria-expanded={kind === 'accordion' ? !!open : undefined}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: sub ? 64 : 54, paddingVertical: 10, opacity: pressed ? 0.7 : 1 })}
    >
      <Ionicons name={icon} size={21} color={C.navy} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[F.h3, { fontFamily: FONT[600], fontSize: 16 }]} numberOfLines={1}>
          {title}
        </Text>
        {sub ? (
          <Text style={F.tiny} numberOfLines={1} testID={`${testID}-sub`}>
            {sub}
          </Text>
        ) : null}
      </View>
      {right}
      <Ionicons name={kind === 'page' ? 'chevron-forward' : open ? 'chevron-up' : 'chevron-down'} size={18} color={C.navy} />
    </Pressable>
  );
}

/** Kompakte Zeile mit Wert; Tippen öffnet das vorhandene Eingabeelement (Rädchen, Datum …). */
function ValueRow({ label, value, testID, children, open, onToggle }: { label: string; value: string; testID: string; children: React.ReactNode; open: boolean; onToggle: () => void }) {
  return (
    <View style={{ borderTopWidth: 1, borderTopColor: C.sandDeep }}>
      <Pressable testID={testID} onPress={onToggle} accessibilityRole="button" aria-expanded={open} accessibilityLabel={`${label}: ${value}`} style={{ flexDirection: 'row', alignItems: 'center', minHeight: 46, gap: 8 }}>
        <Text style={[F.body, { flex: 1, fontSize: 15 }]}>{label}</Text>
        <Text style={[F.body, F.num, { fontSize: 15, fontFamily: FONT[600] }]} testID={`${testID}-value`}>
          {value}
        </Text>
        <Ionicons name={open ? 'chevron-up' : 'create-outline'} size={16} color={C.muted} />
      </Pressable>
      {open && <View style={{ paddingBottom: S.md }}>{children}</View>}
    </View>
  );
}

function CheckRow({ label, sub, selected, onPress, testID, icon, multi = true, info }: { label: string; sub?: string; selected: boolean; onPress: () => void; testID?: string; icon?: React.ReactNode; multi?: boolean; info?: string }) {
  const [showInfo, setShowInfo] = useState(false);
  return (
    <View style={{ borderRadius: R.md, backgroundColor: selected ? C.pinkSoft : 'transparent' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Pressable testID={testID} accessibilityRole={multi ? 'checkbox' : 'radio'} aria-checked={selected} accessibilityLabel={label} onPress={onPress} style={({ pressed }) => ({ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, paddingHorizontal: 10, opacity: pressed ? 0.7 : 1 })}>
          {icon}
          <View style={{ flex: 1 }}>
            <Text style={[F.body, { fontSize: 15, fontFamily: selected ? FONT[600] : FONT[400] }]}>{label}</Text>
            {sub ? <Text style={F.tiny}>{sub}</Text> : null}
          </View>
        </Pressable>
        {info ? (
          <Pressable testID={testID ? `${testID}-info` : undefined} accessibilityRole="button" accessibilityLabel={`Info zu ${label}`} aria-expanded={showInfo} onPress={() => setShowInfo(!showInfo)} style={{ width: 36, height: 40, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name={showInfo ? 'information-circle' : 'information-circle-outline'} size={18} color={C.muted} />
          </Pressable>
        ) : null}
        <Pressable onPress={onPress} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: 38, height: 40, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name={selected ? 'checkmark-circle' : multi ? 'ellipse-outline' : 'radio-button-off'} size={22} color={selected ? C.pinkDeep : C.coastStrong} />
        </Pressable>
      </View>
      {showInfo && info ? <Text style={[F.tiny, { paddingHorizontal: 12, paddingBottom: 8 }]}>{info}</Text> : null}
    </View>
  );
}

const Sub = ({ children }: { children: string }) => <Text style={[F.small, { color: C.navy, fontFamily: FONT[700], marginTop: S.sm }]}>{children}</Text>;

function LinkText({ label, onPress, testID, icon, open }: { label: string; onPress: () => void; testID: string; icon: IconName; open?: boolean }) {
  return (
    <Pressable testID={testID} accessibilityRole="button" aria-expanded={open} onPress={onPress} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 40 }}>
      <Ionicons name={icon} size={17} color={C.navy} />
      <Text style={[F.small, { color: C.navy, fontFamily: FONT[600], textDecorationLine: 'underline', flex: 1 }]}>{label}</Text>
      {open !== undefined && <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={15} color={C.navy} />}
    </Pressable>
  );
}

// ───────────────────────── Bereiche ─────────────────────────

function PersonalSection() {
  const profile = useStore((s) => s.profile);
  const setProfile = useStore((s) => s.setProfile);
  const [name, setName] = useState(profile.name ?? '');
  const [edit, setEdit] = useState<string | null>(null);
  const toggle = (k: string) => setEdit(edit === k ? null : k);
  const age = profile.birthDate ? ageFrom(profile.birthDate, profile.age) : profile.age;
  const child = age < 18;
  const level = ACTIVITY_LEVELS.find((a) => a.id === profile.activityLevel);
  return (
    <View testID="section-personal" style={{ paddingBottom: S.md }}>
      <View style={{ paddingBottom: S.sm }}>
        <Field
          testID="pd-name"
          label="Vorname"
          value={name}
          autoComplete="given-name"
          onChangeText={(v) => {
            setName(v);
            if (v.trim()) setProfile({ name: v.trim() });
          }}
        />
      </View>
      <ValueRow testID="pd-birth" label="Geburtsdatum" value={profile.birthDate ? toGerman(profile.birthDate) : 'Nicht angegeben'} open={edit === 'birth'} onToggle={() => toggle('birth')}>
        <BirthDateField
          testID="pd-birth-wheel"
          value={toGerman(profile.birthDate)}
          onChange={(v) => {
            const iso = parseGermanDate(v);
            if (iso) setProfile({ birthDate: iso, age: ageFrom(iso, profile.age) });
          }}
        />
      </ValueRow>
      <View style={{ borderTopWidth: 1, borderTopColor: C.sandDeep, flexDirection: 'row', alignItems: 'center', minHeight: 46 }}>
        <Text style={[F.body, { flex: 1, fontSize: 15 }]}>Alter</Text>
        <Text testID="pd-age" style={[F.body, F.num, { fontSize: 15, fontFamily: FONT[600], marginRight: 24 }]}>
          {age} Jahre
        </Text>
      </View>
      <View style={{ borderTopWidth: 1, borderTopColor: C.sandDeep, paddingVertical: S.sm, gap: 6 }}>
        <Text style={[F.body, { fontSize: 15 }]}>Geschlecht (für die Bedarfsberechnung)</Text>
        <Segmented<Sex>
          label="Geschlecht"
          value={profile.sex}
          onChange={(sex) => setProfile({ sex })}
          options={[
            { value: 'female', label: 'weiblich' },
            { value: 'male', label: 'männlich' },
            { value: 'unspecified', label: 'keine Angabe' },
          ]}
        />
      </View>
      <ValueRow testID="pd-height" label="Größe" value={profile.heightCm ? `${profile.heightCm} cm` : 'Nicht angegeben'} open={edit === 'height'} onToggle={() => toggle('height')}>
        <HeightWheel testID="pd-height-wheel" value={profile.heightCm ?? 170} onChange={(v) => setProfile({ heightCm: v })} />
      </ValueRow>
      <ValueRow testID="pd-weight" label="Gewicht" value={`${fmtNum(profile.weightKg, 1)} kg`} open={edit === 'weight'} onToggle={() => toggle('weight')}>
        <WeightWheel testID="pd-weight-wheel" value={profile.weightKg} onChange={(v) => setProfile({ weightKg: v })} />
      </ValueRow>
      {!child && (
        <ValueRow testID="pd-target" label="Wunschgewicht" value={profile.targetWeightKg ? `${fmtNum(profile.targetWeightKg, 1)} kg` : 'Optional'} open={edit === 'target'} onToggle={() => toggle('target')}>
          <View style={{ gap: S.sm }}>
            <WeightWheel testID="pd-target-wheel" title="Dein Wunschgewicht" value={profile.targetWeightKg ?? profile.weightKg} onChange={(v) => setProfile({ targetWeightKg: v })} />
            {!!profile.targetWeightKg && <Button small kind="ghost" icon="close-outline" label="Wunschgewicht entfernen" onPress={() => setProfile({ targetWeightKg: undefined })} />}
          </View>
        </ValueRow>
      )}
      <ValueRow testID="pd-activity" label="Aktivitätslevel" value={level?.label ?? 'Nicht angegeben'} open={edit === 'activity'} onToggle={() => toggle('activity')}>
        <View accessibilityRole="radiogroup">
          {ACTIVITY_LEVELS.map((a) => (
            <CheckRow key={a.id} multi={false} testID={`activity-${a.id}`} label={a.label} sub={`${a.text} · PAL ${fmtNum(a.pal, 1)}`} selected={profile.activityLevel === a.id} onPress={() => setProfile({ activityLevel: a.id, activity: a.pal })} />
          ))}
          <CheckRow label="Training ist im Aktivitätslevel enthalten" sub="Keine Doppelzählung bei Trainingseinheiten" selected={profile.sportIncluded !== false} onPress={() => setProfile({ sportIncluded: profile.sportIncluded === false })} />
        </View>
      </ValueRow>
    </View>
  );
}

function GoalsSection() {
  const profile = useStore((s) => s.profile);
  const setProfile = useStore((s) => s.setProfile);
  const open = needsPrimary(bodyGoalsOf(profile), profile.primaryGoal);
  return (
    <View testID="goals-card" style={{ paddingBottom: S.md, gap: S.sm }}>
      <GoalPicker compact p={profile} child={profile.age < 18} onChange={(x) => setProfile(x)} />
      {open && <Notice tone="warn" text="Bitte wähle ein Hauptziel. Bis dahin rechnet Prepmeup vorläufig nach fester Reihenfolge (Muskelaufbau vor Reduktion vor Zunahme)." />}
    </View>
  );
}

function NeedsSection() {
  const profile = useStore((s) => s.profile);
  const setProfile = useStore((s) => s.setProfile);
  const n = computeNeeds(profile);
  const t = proteinTarget(profile);
  const energy = energyEstimate(profile);
  const [adjust, setAdjust] = useState(false);
  const [explain, setExplain] = useState(false);
  const [manual, setManual] = useState(profile.manualProteinTarget ? String(profile.manualProteinTarget) : '');
  const [kcal, setKcal] = useState(profile.manualKcal ? String(profile.manualKcal) : '');
  const [veg, setVeg] = useState(String(profile.vegGoalG));
  const [fruit, setFruit] = useState(String(profile.fruitGoalG));
  const [fiber, setFiber] = useState(String(profile.fiberGoalG));
  const rows: [string, string, string, boolean][] = [
    ['kcal', 'Energie', `${fmtNum(n.kcal, 0)} kcal`, !!profile.manualKcal],
    ['protein', 'Protein', `${fmtNum(n.protein, 0)} g`, !!profile.manualProteinTarget],
    ['carbs', 'Kohlenhydrate', `${fmtNum(n.carbs, 0)} g`, !!profile.manualCarbsG],
    ['fat', 'Fett', `${fmtNum(n.fat, 0)} g`, !!profile.manualFatG],
    ['fiber', 'Ballaststoffe', `${fmtNum(n.fiber, 0)} g`, false],
    ['veg', 'Gemüse', `${fmtNum(n.veg, 0)} g`, false],
    ['fruit', 'Obst', `${fmtNum(n.fruit, 0)} g`, false],
  ];
  return (
    <View testID="needs-card" style={{ paddingBottom: S.md, gap: S.sm }}>
      <RecalcOffer />
      <View testID="needs-table" accessibilityRole="list">
        <View style={{ flexDirection: 'row', paddingVertical: 6 }}>
          <Text style={[F.eyebrow, { flex: 1 }]}>Nährwert</Text>
          <Text style={F.eyebrow}>Tagesziel</Text>
        </View>
        {rows.map(([k, l, v, man]) => (
          <View key={k} testID={`need-row-${k}`} style={{ flexDirection: 'row', alignItems: 'center', minHeight: 38, borderTopWidth: 1, borderTopColor: C.sandDeep, gap: 8 }}>
            <Text style={[F.body, { flex: 1, fontSize: 15 }]}>{l}</Text>
            {man && (
              <Text testID={`need-manual-${k}`} style={[F.tiny, { color: C.ink, backgroundColor: C.pinkSoft, paddingHorizontal: 8, borderRadius: R.pill, overflow: 'hidden' }]}>
                eigenes Ziel
              </Text>
            )}
            <Text style={[F.body, F.num, { fontSize: 15, fontFamily: FONT[700] }]}>{v}</Text>
          </View>
        ))}
        <Text style={[F.tiny, { marginTop: 4 }]}>Ohne Kennzeichnung: automatisch berechnete Empfehlung.</Text>
      </View>
      <View style={{ borderTopWidth: 1, borderTopColor: C.sandDeep }}>
        <LinkText testID="needs-adjust" icon="options-outline" label="Tagesziele anpassen" open={adjust} onPress={() => setAdjust(!adjust)} />
        {adjust && (
          <View testID="needs-adjust-panel" style={{ gap: S.sm, paddingBottom: S.sm }}>
            <Sub>Protein</Sub>
            <Row gap={6}>
              {PROTEIN_FACTOR_PRESETS.map((p) => (
                <Chip key={p.factor} testID={`factor-${p.factor}`} label={`${fmtNum(p.factor, 1)} · ${p.label}`} selected={Math.abs(profile.proteinFactor - p.factor) < 0.01} onPress={() => setProfile({ proteinFactor: p.factor })} />
              ))}
            </Row>
            <Row>
              <Stepper testID="factor" label="Proteinfaktor" value={profile.proteinFactor} step={0.1} min={0.6} max={2.5} format={(v) => `${fmtNum(v, 1)} g/kg`} onChange={(v) => setProfile({ proteinFactor: Math.round(v * 10) / 10 })} />
            </Row>
            <Row gap={6}>
              {(Object.keys(SPECIAL_CONDITION_LABEL) as Condition[]).map((v) => (
                <Chip key={v} testID={`condition-${v}`} label={SPECIAL_CONDITION_LABEL[v]} selected={profile.condition === v} onPress={() => setProfile({ condition: v })} />
              ))}
            </Row>
            <Row>
              <TextInput testID="manual-target" value={manual} onChangeText={setManual} placeholder={`Rechenwert ${t.suggested}`} placeholderTextColor={C.placeholder} keyboardType="number-pad" accessibilityLabel="Eigenes Proteinziel in Gramm pro Tag" style={[inputStyle, { width: 130 }]} />
              <Button testID="manual-save" label="Eigenes Ziel" small disabled={!num(manual)} onPress={() => setProfile({ manualProteinTarget: Math.round(num(manual)!) })} />
              {t.manual && <Button testID="manual-clear" label="Berechnung verwenden" kind="ghost" small onPress={() => { setManual(''); setProfile({ manualProteinTarget: undefined }); }} />}
            </Row>
            {t.hints.map((h) => (
              <Notice key={h} tone={t.needsReview ? 'warn' : 'coast'} icon={t.needsReview ? 'medkit-outline' : 'information-circle-outline'} text={h} />
            ))}
            {energy && (
              <>
                <Sub>Energie</Sub>
                <Row>
                  <TextInput testID="manual-kcal" value={kcal} onChangeText={setKcal} placeholder={`Schätzung ${fmtNum(Math.round(energy.tdee))}`} placeholderTextColor={C.placeholder} keyboardType="number-pad" accessibilityLabel="Eigener Energiebedarf in kcal pro Tag" style={[inputStyle, { width: 150 }]} />
                  <Button
                    testID="manual-kcal-save"
                    label="Übernehmen"
                    small
                    kind="soft"
                    disabled={!num(kcal)}
                    onPress={() =>
                      void confirmAction('Energieziel ändern?', `Dein Tagesziel wird auf ${fmtNum(Math.round(num(kcal)!))} kcal gesetzt. Die Wochenplanung richtet sich danach.`, 'Übernehmen').then((ok) => {
                        if (ok) setProfile({ manualKcal: Math.round(num(kcal)!) });
                      })
                    }
                  />
                  {energy.manual && <Button label="Schätzung verwenden" small kind="ghost" onPress={() => { setKcal(''); setProfile({ manualKcal: undefined }); }} />}
                </Row>
              </>
            )}
            <Sub>Gemüse, Obst & Ballaststoffe</Sub>
            <Row style={{ alignItems: 'flex-start' }}>
              <Field testID="goal-veg" label="Gemüse (g)" value={veg} keyboardType="number-pad" onChangeText={(v) => { setVeg(v); const x = num(v); if (x) setProfile({ vegGoalG: Math.round(x) }); }} style={{ flex: 1, minWidth: 90 }} />
              <Field testID="goal-fruit" label="Obst (g)" value={fruit} keyboardType="number-pad" onChangeText={(v) => { setFruit(v); const x = num(v); if (x) setProfile({ fruitGoalG: Math.round(x) }); }} style={{ flex: 1, minWidth: 90 }} />
              <Field testID="goal-fiber" label="Ballaststoffe (g)" value={fiber} keyboardType="number-pad" onChangeText={(v) => { setFiber(v); const x = num(v); if (x) setProfile({ fiberGoalG: Math.round(x) }); }} style={{ flex: 1, minWidth: 90 }} />
            </Row>
          </View>
        )}
        <LinkText testID="needs-explain" icon="help-circle-outline" label="Wie wird mein Bedarf berechnet?" open={explain} onPress={() => setExplain(!explain)} />
        {explain && (
          <View testID="needs-explain-panel" style={{ gap: 6, paddingBottom: S.sm }}>
            {n.explain.map((e) => (
              <Text key={e.key} style={F.tiny}>
                <Text style={{ fontFamily: FONT[700], color: C.navy }}>
                  {e.label}: {e.value}
                </Text>{' '}
                – {e.calc}
              </Text>
            ))}
            {n.notes.map((x) => (
              <Text key={x} style={[F.tiny, { color: C.navy }]}>
                {x}
              </Text>
            ))}
            <Text style={[F.tiny, F.num]} testID="protein-calc">
              Protein: {t.calc}
            </Text>
            {energy && <Text style={[F.tiny, F.num]}>Energie: {energy.calc}</Text>}
            <Text style={F.tiny}>
              Referenz: {PROTEIN_REFERENCE.name} – {PROTEIN_REFERENCE.note}
            </Text>
            <Text style={F.tiny}>Alle Werte sind Schätzungen. Quellen und Annahmen findest du unter „Hilfe & Informationen“.</Text>
          </View>
        )}
      </View>
    </View>
  );
}

const INT_ICON: Partial<Record<IntoleranceKey, CatId>> = { glutenfree: 'glutenFree', celiac: 'glutenFree', lactose: 'lactoseFree' };
const HIST_MODES: { value: HistamineMode; label: string }[] = [
  { value: 'mark', label: 'Kennzeichnen' },
  { value: 'strict', label: 'Streng' },
];
const TOL_LABEL: Record<Tolerance, string> = { ok: 'verträglich', unclear: 'unklar', no: 'unverträglich' };

function TolerancesSection() {
  const store = useStore();
  const { profile, setProfile } = store;
  const rules = profile.rules;
  const eff = rulesOf(profile);
  const ints = profile.intolerances ?? [];
  const [blockQuery, setBlockQuery] = useState('');
  const [tolQuery, setTolQuery] = useState('');
  const [histList, setHistList] = useState(false);
  const toggleInt = (id: IntoleranceKey) => {
    const on = ints.includes(id);
    const next = id === 'none' ? (on ? [] : (['none'] as IntoleranceKey[])) : on ? ints.filter((x) => x !== id) : [...ints.filter((x) => x !== 'none'), id];
    const r = { ...rules };
    if (id === 'histamine') r.histamine = on ? 'off' : rules.histamine === 'off' ? 'strict' : rules.histamine;
    // Abwählen nimmt auch die entsprechende ältere Einzelregel zurück – nur auf ausdrücklichen Wunsch
    if (on && id === 'glutenfree' && !ints.includes('celiac')) r.strictGluten = false;
    if (on && id === 'celiac') r.celiac = false;
    setProfile({ intolerances: next, rules: r });
  };
  const blockMatches = useMemo(() => {
    const q = normalizeName(blockQuery);
    if (q.length < 2) return [];
    return FOODS.filter((f) => normalizeName(f.name).includes(q) || f.aliases.some((a) => a.includes(q))).slice(0, 6);
  }, [blockQuery]);
  const tolFoods = useMemo(() => {
    const q = normalizeName(tolQuery);
    if (q.length >= 2) return FOODS.filter((f) => normalizeName(f.name).includes(q) || f.aliases.some((a) => a.includes(q))).slice(0, 10);
    const personal = Object.keys(rules.tolerances).filter((k) => FOOD_BY_ID[k]).map((k) => FOOD_BY_ID[k]);
    if (!histList) return personal;
    return [...personal, ...HISTAMINE_CANDIDATES().filter((f) => !rules.tolerances[f.id])].slice(0, 60);
  }, [tolQuery, rules.tolerances, histList]);
  const histOn = eff.histamine !== 'off';
  return (
    <View testID="tolerance-card" style={{ paddingBottom: S.md, gap: 4 }}>
      {INTOLERANCES.map((i) => (
        <CheckRow
          key={i.id}
          testID={`int-${i.id}`}
          label={i.label}
          sub={i.id !== 'none' ? RESTRICTION_CLASS_LABEL[i.cls] : undefined}
          info={i.text || undefined}
          icon={INT_ICON[i.id] ? <DietIcon id={INT_ICON[i.id]!} size={20} /> : <View style={{ width: 20 }} />}
          selected={ints.includes(i.id) || (i.id === 'glutenfree' && rules.strictGluten && !ints.includes('celiac'))}
          onPress={() => toggleInt(i.id)}
        />
      ))}
      {ints.includes('other') && <Field label="Welche weiteren Unverträglichkeiten?" value={profile.otherIntolerance ?? ''} onChangeText={(v) => setProfile({ otherIntolerance: v })} />}
      <CheckRow testID="rule-pork" label="Kein Schweinefleisch" icon={<View style={{ width: 20 }} />} selected={rules.noPork} onPress={() => store.setRules({ noPork: !rules.noPork })} />
      {eff.strictGluten && <Notice icon="shield-checkmark-outline" text={GLUTEN_NOTE + (eff.celiac ? ' ' + CELIAC_NOTE : '')} />}
      {histOn && (
        <View style={{ gap: 6 }} testID="histamine-mode">
          <Sub>Histamin-Modus</Sub>
          <Segmented<HistamineMode> label="Histamin-Modus" value={eff.histamine === 'off' ? 'strict' : eff.histamine} onChange={(histamine) => store.setRules({ histamine })} options={HIST_MODES} />
          <Notice tone="warn" icon="medkit-outline" text={HISTAMINE_DISCLAIMER} />
        </View>
      )}
      <Sub>Ausgeschlossene Lebensmittel</Sub>
      <Row gap={6}>
        {QUICK_EXCLUDES.map((q) => {
          const on = rules.blocked.some((b) => b.key === q.key);
          return <Chip key={q.key} testID={`quick-${q.key}`} label={q.label} selected={on} onPress={() => (on ? store.unblockIngredient(q.key) : store.blockIngredient(q.key, q.name))} />;
        })}
        {rules.blocked
          .filter((b) => !QUICK_EXCLUDES.some((q) => q.key === b.key))
          .map((b) => (
            <Chip key={b.key} testID={`blocked-${b.key}`} icon="close-circle-outline" label={`Ohne ${b.name}`} selected onPress={() => store.unblockIngredient(b.key)} />
          ))}
      </Row>
      <Row>
        <TextInput value={blockQuery} onChangeText={setBlockQuery} placeholder="Lebensmittel ausschließen, z. B. Kokos" placeholderTextColor={C.placeholder} accessibilityLabel="Lebensmittel zum Ausschließen suchen" style={[inputStyle, { flex: 1, minWidth: 180 }]} testID="block-search" />
        <Button label="Ausschließen" small kind="soft" disabled={!normalizeName(blockQuery)} onPress={() => { store.blockIngredient('name:' + normalizeName(blockQuery), blockQuery.trim()); setBlockQuery(''); }} />
      </Row>
      <Row gap={6}>
        {blockMatches.map((f) => (
          <Chip key={f.id} testID={`block-${f.id}`} icon="ban-outline" label={f.name} onPress={() => { store.blockIngredient(f.id, f.name); setBlockQuery(''); }} />
        ))}
      </Row>
      <Sub>Persönliche Verträglichkeit je Zutat</Sub>
      <TextInput value={tolQuery} onChangeText={setTolQuery} placeholder="Zutat suchen, z. B. Tomate" placeholderTextColor={C.placeholder} accessibilityLabel="Zutat für Verträglichkeit suchen" style={inputStyle} testID="tol-search" />
      {histOn && !tolQuery && <LinkText testID="tol-histamine-list" icon="list-outline" label="Histamin-Liste anzeigen" open={histList} onPress={() => setHistList(!histList)} />}
      {tolFoods.map((f) => {
        const personal = rules.tolerances[f.id];
        const def = histamineDefault({ name: f.name, foodId: f.id });
        return (
          <View key={f.id} style={{ gap: 4, borderTopWidth: 1, borderTopColor: C.sandDeep, paddingVertical: 6 }} testID={`tol-${f.id}`}>
            <Row>
              <FoodDot foodId={f.id} />
              <View style={{ flex: 1, minWidth: 140 }}>
                <Text style={[F.body, { fontSize: 15, fontFamily: FONT[600] }]}>{f.name}</Text>
                <Text style={F.tiny}>Voreinstellung: {TOL_LABEL[def]}</Text>
              </View>
            </Row>
            <Row gap={6}>
              {(['ok', 'unclear', 'no'] as Tolerance[]).map((tl) => (
                <Chip key={tl} testID={`tol-${f.id}-${tl}`} label={TOL_LABEL[tl]} selected={personal === tl} onPress={() => store.setTolerance(f.id, personal === tl ? undefined : tl)} />
              ))}
            </Row>
          </View>
        );
      })}
      <Text style={[F.tiny, { marginTop: 4 }]}>Unverträgliches und Ausgeschlossenes wird bei Vorschlägen, Import und Planung immer ausgeschlossen.</Text>
    </View>
  );
}

function PrefsSection() {
  const profile = useStore((s) => s.profile);
  const setProfile = useStore((s) => s.setProfile);
  const setRules = useStore((s) => s.setRules);
  const prefs = profile.prefs ?? [];
  const legacy: Partial<Record<DietPref, 'preferPlantDairy' | 'lowSugar'>> = { plantDairy: 'preferPlantDairy', lowSugar: 'lowSugar' };
  const isOn = (id: DietPref) => prefs.includes(id) || (!!legacy[id] && !!profile.rules[legacy[id]!]);
  const toggle = (id: DietPref) => {
    const on = isOn(id);
    setProfile({ prefs: on ? prefs.filter((x) => x !== id) : [...prefs, id] });
    if (on && legacy[id]) setRules({ [legacy[id]!]: false });
  };
  return (
    <View testID="prefs-card" style={{ paddingBottom: S.md, gap: 4 }}>
      {DIET_PREFS.map((d) => (
        <CheckRow key={d.id} testID={`pref-${d.id}`} label={d.label} icon={d.id === 'vegan' ? <DietIcon id="vegan" size={20} /> : <View style={{ width: 20 }} />} selected={isOn(d.id)} onPress={() => toggle(d.id)} />
      ))}
      {prefs.includes('lowMeat') && <LowMeatCard p={profile} onChange={(n) => setProfile({ meatMealsPerWeek: n })} />}
    </View>
  );
}

function DesignSection() {
  const theme = useStore((s) => s.profile.theme ?? 'candy');
  const setProfile = useStore((s) => s.setProfile);
  const [hint, setHint] = useState(false);
  return (
    <View testID="design-card" style={{ paddingBottom: S.md, gap: S.sm }}>
      <View style={{ flexDirection: 'row', gap: S.sm }} accessibilityRole="radiogroup">
        {(Object.keys(THEMES) as ThemeId[]).map((id) => {
          const t = THEMES[id];
          const on = theme === id;
          return (
            <Pressable
              key={id}
              testID={`design-${id}`}
              accessibilityRole="radio"
              aria-checked={on}
              accessibilityLabel={t.name}
              onPress={() => setProfile({ theme: id })}
              style={{ flex: 1, minWidth: 0, padding: 12, borderRadius: R.md, borderWidth: on ? 2 : 1, borderColor: on ? C.navy : C.line, backgroundColor: '#ECE1DB', gap: 8 }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                {['#ECE1DB', '#214669', t.accent].map((c) => (
                  <View key={c} style={{ width: 18, height: 18, borderRadius: 9, backgroundColor: c, borderWidth: 1, borderColor: '#21466933' }} />
                ))}
                <View style={{ flex: 1 }} />
                {on && <Ionicons name="checkmark-circle" size={20} color="#214669" />}
              </View>
              <Text style={[F.small, { color: '#214669', fontFamily: FONT[700] }]} numberOfLines={2}>
                {t.name}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={F.tiny}>In deinem Konto gespeichert und auf allen Geräten gleich.</Text>
      <LinkText testID="icon-hint-open" icon="phone-portrait-outline" label="Home-Bildschirm-Icon ändern" open={hint} onPress={() => setHint(!hint)} />
      {hint ? <IconHint theme={theme} force /> : <IconHint theme={theme} />}
    </View>
  );
}

// ───────────────────────── Bildschirm ─────────────────────────

export function ProfileScreen() {
  const profile = useStore((s) => s.profile);
  const ui = useUi();
  const session = useSession();
  const fam = useFamilyCtx();
  const { width, tablet } = useLayout();
  const [open, setOpen] = useState<Section | null>(null);
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const contentRef = useRef<React.ComponentRef<typeof View>>(null);
  const rowRefs = useRef<Partial<Record<Section, React.ComponentRef<typeof View> | null>>>({});
  const scrollY = useRef(0);

  const n = computeNeeds(profile);
  const body = bodyGoalsOf(profile);
  const life = lifeGoalsOf(profile);
  const goalCount = body.length + life.length;
  const goalLine = [...body.map((g) => SHORT_GOAL[g] ?? BODY_GOAL_LABEL[g]), ...(body.length ? [] : life.map((g) => LIFE_GOAL_LABEL[g]))].slice(0, 3).join(' · ');
  const firstName = profile.name?.trim() || session.user?.name?.split(' ')[0] || '';
  const initials = (firstName || 'P')
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
  const age = profile.birthDate ? ageFrom(profile.birthDate, profile.age) : profile.age;
  const eff = rulesOf(profile);
  const tolSummary = [
    ...(profile.intolerances ?? []).filter((i) => i !== 'none' && i !== 'other').map((i) => (i === 'histamine' ? 'Histaminarm' : i === 'lactose' ? 'Laktosefrei' : INTOLERANCES.find((x) => x.id === i)!.label)),
    ...(eff.strictGluten && !(profile.intolerances ?? []).some((i) => i === 'glutenfree' || i === 'celiac') ? ['Glutenfrei'] : []),
    ...(eff.noPork ? ['Kein Schwein'] : []),
    ...(eff.blocked.length ? [`${eff.blocked.length} ausgeschlossen`] : []),
  ];
  const prefSummary = (profile.prefs ?? []).map((p) => (p === 'mixed' ? 'Ausgewogen' : PREF_LABEL[p]));

  const toggle = (k: Section) => {
    animate();
    const next = open === k ? null : k;
    setOpen(next);
    // nicht an den Seitenanfang springen: geöffneten Bereich im Blick behalten
    if (next)
      requestAnimationFrame(() => {
        const row = rowRefs.current[next];
        if (!row || !contentRef.current) return;
        row.measureLayout(
          contentRef.current as unknown as number,
          (_x: number, y: number) => {
            if (y < scrollY.current + 8) scrollRef.current?.scrollTo({ y: Math.max(0, y - 12), animated: true });
          },
          () => undefined,
        );
      });
  };
  const acc = (k: Section, icon: IconName, title: string, sub: string, content: React.ReactNode, right?: React.ReactNode) => (
    <View ref={(r) => { rowRefs.current[k] = r; }} collapsable={false}>
      <MenuRow kind="accordion" testID={`row-${k}`} icon={icon} title={title} sub={sub} open={open === k} onPress={() => toggle(k)} right={right} />
      {open === k && content}
    </View>
  );

  const nutrition = (
    <Group title="Deine Ernährung" testID="group-nutrition">
      {acc('personal', 'person-outline', 'Persönliche Daten', [age ? `${age} Jahre` : '', profile.heightCm ? `${profile.heightCm} cm` : '', `${fmtNum(profile.weightKg, 1)} kg`].filter(Boolean).join(' · ') || 'Körperdaten & Aktivität', <PersonalSection />)}
      {acc('goals', 'locate-outline', 'Meine Ziele', goalCount ? `${goalCount} ${goalCount === 1 ? 'ausgewähltes Ziel' : 'ausgewählte Ziele'}` : 'Noch kein Ziel gewählt', <GoalsSection />)}
      {acc('needs', 'bar-chart-outline', 'Tagesbedarf & Nährwerte', `${fmtNum(n.kcal, 0)} kcal · ${fmtNum(n.protein, 0)} g Protein`, <NeedsSection />)}
      {acc('tolerances', 'shield-checkmark-outline', 'Verträglichkeiten', tolSummary.join(' · ') || 'Keine Einschränkungen', <TolerancesSection />)}
      {acc('prefs', 'leaf-outline', 'Ernährungsvorlieben', prefSummary.join(' · ') || 'Keine Angabe', <PrefsSection />)}
    </Group>
  );
  const everyday = (
    <Group title="Dein Alltag" testID="group-everyday">
      <MenuRow kind="page" testID="open-family" icon="people-outline" title="Prepmeup Family" sub={fam.active ? fam.family?.name : undefined} onPress={() => (fam.active ? ui.setTab('familie') : ui.push({ name: 'family' }))} />
      <MenuRow kind="page" testID="open-planning" icon="cube-outline" title="Meal Prep & Planung" onPress={() => ui.push({ name: 'planning' })} />
      <MenuRow kind="page" testID="profile-calendar" icon="calendar-outline" title="Kalender" onPress={() => ui.push({ name: 'calendar' })} />
      <MenuRow kind="page" testID="profile-sport" icon="barbell-outline" title="Sport" onPress={() => ui.push({ name: 'sport' })} />
      <MenuRow kind="page" testID="profile-events" icon="sparkles-outline" title="Events" onPress={() => ui.push({ name: 'events' })} />
    </Group>
  );
  const settings = (
    <Group title="Einstellungen" testID="group-settings">
      {acc('design', 'color-palette-outline', 'App-Design', THEMES[profile.theme ?? 'candy'].name, <DesignSection />, <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: C.pink }} />)}
      <MenuRow kind="page" testID="open-privacy" icon="lock-closed-outline" title="Konto & Datenschutz" sub={session.mode === 'local' ? 'Lokal auf diesem Gerät' : session.user?.email ?? undefined} onPress={() => ui.push({ name: 'privacy' })} />
      <MenuRow kind="page" testID="open-help" icon="help-circle-outline" title="Hilfe & Informationen" onPress={() => ui.push({ name: 'help' })} />
      <MenuRow kind="page" testID="open-about" icon="information-circle-outline" title="Über Prepmeup" onPress={() => ui.push({ name: 'about' })} />
    </Group>
  );
  const twoCols = width >= 1000;

  return (
    <ScrollView
      ref={scrollRef}
      testID="profile-screen"
      onScroll={(e) => { scrollY.current = e.nativeEvent.contentOffset.y; }}
      scrollEventThrottle={64}
      contentContainerStyle={{ padding: tablet ? S.xl : S.lg, paddingBottom: 48, maxWidth: twoCols ? 1180 : 720, width: '100%', alignSelf: 'center' }}
      keyboardShouldPersistTaps="handled"
    >
      <View ref={contentRef} collapsable={false} style={{ gap: S.lg }}>
        <View style={{ gap: 4 }}>
          <Text style={F.eyebrow}>Prepmeup · Dein Leben, deine Balance</Text>
          <Text style={[F.title, { fontSize: 34, lineHeight: 40 }]} accessibilityRole="header">
            Dein Profil
          </Text>
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: S.md }} testID="profile-hello">
          <View accessibilityLabel={`Profilbild mit den Initialen ${initials}`} style={{ width: 68, height: 68, borderRadius: 34, backgroundColor: C.navy, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ fontFamily: FONT[700], fontSize: 28, color: C.white }}>{initials}</Text>
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={[F.h2, { fontSize: 24, lineHeight: 30 }]} numberOfLines={1}>
              {firstName ? `Hallo, ${firstName}!` : 'Hallo!'}
            </Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Ionicons name={session.mode === 'local' ? 'phone-portrait-outline' : session.sync === 'synced' ? 'cloud-done-outline' : session.sync === 'error' ? 'cloud-offline-outline' : 'cloud-upload-outline'} size={15} color={C.muted} />
              <Text style={F.small} testID="sync-status" numberOfLines={1}>
                {session.mode === 'local' ? 'Lokal gespeichert' : SYNC_TEXT[session.sync] ?? session.sync}
              </Text>
            </View>
          </View>
          <Pressable testID="profile-edit" accessibilityRole="button" accessibilityLabel="Persönliche Daten bearbeiten" onPress={() => { if (open !== 'personal') toggle('personal'); }} style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 22, backgroundColor: C.card, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.7 : 1 })}>
            <Ionicons name="pencil-outline" size={19} color={C.navy} />
          </Pressable>
        </View>

        <View testID="day-goals" style={{ backgroundColor: C.navy, borderRadius: R.lg, padding: S.lg, gap: S.md }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Text style={[F.h3, { color: C.white, fontSize: 18 }]}>Deine Tagesziele</Text>
            <Pressable testID="day-goals-open" accessibilityRole="button" accessibilityLabel="Alle Nährwertziele anzeigen" hitSlop={8} onPress={() => { if (open !== 'needs') toggle('needs'); }} style={{ width: 32, height: 32, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="arrow-forward" size={19} color={C.white} style={{ transform: [{ rotate: '-45deg' }] }} />
            </Pressable>
          </Row>
          <View style={{ flexDirection: 'row' }}>
            {(
              [
                ['protein', 'barbell-outline', `${fmtNum(n.protein, 0)} g`, 'Protein'],
                ['veg', 'leaf-outline', `${fmtNum(n.veg, 0)} g`, 'Gemüse'],
                ['fruit', 'nutrition-outline', `${fmtNum(n.fruit, 0)} g`, 'Obst'],
              ] as [string, IconName, string, string][]
            ).map(([k, icon, v, l]) => (
              <View key={k} testID={`day-goal-${k}`} style={{ flex: 1, alignItems: 'center', gap: 4 }}>
                <Ionicons name={icon} size={22} color={C.pink} />
                <Text style={[F.num, { fontFamily: FONT[700], fontSize: 24, color: C.white }]} numberOfLines={1}>
                  {v}
                </Text>
                <Text style={[F.small, { color: '#FFFFFFCC' }]}>{l}</Text>
              </View>
            ))}
          </View>
          {!!goalLine && (
            <View style={{ borderTopWidth: 1, borderTopColor: '#FFFFFF33', paddingTop: S.sm, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text testID="day-goals-summary" style={[F.small, { color: '#FFFFFFE6', flex: 1 }]} numberOfLines={1}>
                {goalLine}
              </Text>
              <Ionicons name="sparkles-outline" size={17} color={C.pink} />
            </View>
          )}
        </View>
        {open !== 'needs' && <RecalcOffer />}

        {twoCols ? (
          <View style={{ flexDirection: 'row', gap: S.lg, alignItems: 'flex-start' }}>
            <View style={{ flex: 1, gap: S.lg }}>{nutrition}</View>
            <View style={{ flex: 1, gap: S.lg }}>
              {everyday}
              {settings}
            </View>
          </View>
        ) : (
          <>
            {nutrition}
            {everyday}
            {settings}
          </>
        )}

        <View style={{ alignItems: 'center', gap: 4, paddingTop: S.lg }} testID="profile-footer">
          <Text style={{ fontFamily: FONT[800], fontSize: 30, color: C.navy, lineHeight: 34 }}>
            p<Text style={{ color: C.pink }}>.</Text>
          </Text>
          <Text style={[F.small, { fontStyle: 'italic', color: C.navy }]}>{BRAND_CLAIM}</Text>
        </View>
      </View>
    </ScrollView>
  );
}
