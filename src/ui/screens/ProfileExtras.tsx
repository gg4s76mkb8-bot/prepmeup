/** Unterseiten des Profils (Meal Prep & Planung, Hilfe & Informationen) und die kompakte Ersteinrichtung. */
import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Linking, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { FOOD_DATA_VERSION, NUTRITION_SOURCE } from '../../domain/foods';
import { PROTEIN_FACTOR_PRESETS, PROTEIN_REFERENCE, SPECIAL_CONDITION_LABEL, mealTargets, proteinTarget } from '../../domain/protein';
import { CONFIGURABLE_ASSUMPTIONS, MICROS, MICRO_DISCLAIMER, MICRO_LABEL, RULESET_VERSION, SOURCES, microReference } from '../../domain/references';
import { Condition, SLOTS, SLOT_LABEL, Sex } from '../../domain/types';
import { fmtNum } from '../../domain/units';
import { useStore } from '../../store/store';
import { useSession } from '../../sync/session';
import { Button, Card, Chip, Field, IconButton, Notice, Row, SectionTitle, Segmented, Stepper } from '../components';
import { C, F, FONT, R, S } from '../theme';
import { useUi } from '../uiStore';
import { HeightWheel, WeightWheel } from '../Wheel';

const num = (s: string) => {
  const n = Number(s.trim().replace(',', '.'));
  return s.trim() && Number.isFinite(n) && n > 0 ? n : undefined;
};
const inputStyle = { minHeight: 44, borderRadius: R.md, borderWidth: 1, borderColor: C.line, backgroundColor: C.white, paddingHorizontal: 12, fontSize: 16, fontFamily: FONT[400], color: C.navy } as const;

/** Kompakte Einrichtung: Geschlecht, Alter, Gewicht, Größe, Situation, Proteinfaktor → Proteinziel. */
export function ProfileBasics({ onDone }: { onDone?: () => void }) {
  const profile = useStore((s) => s.profile);
  const setProfile = useStore((s) => s.setProfile);
  const [age, setAge] = useState(String(profile.age));
  const t = proteinTarget(profile);
  return (
    <View style={{ gap: S.md }}>
      <Segmented<Sex>
        label="Geschlecht"
        value={profile.sex}
        onChange={(sex) => setProfile({ sex })}
        options={[
          { value: 'female', label: 'Frau' },
          { value: 'male', label: 'Mann' },
        ]}
      />
      <Row style={{ alignItems: 'flex-start' }}>
        <Field
          testID="profile-age"
          label="Alter (Jahre)"
          value={age}
          keyboardType="number-pad"
          onChangeText={(v) => {
            setAge(v);
            const n = num(v);
            if (n && n >= 13 && n < 120) setProfile({ age: Math.round(n) });
          }}
          style={{ flex: 1, minWidth: 100 }}
        />
      </Row>
      <Row style={{ alignItems: 'flex-start', flexWrap: 'wrap', gap: S.lg }}>
        <HeightWheel testID="profile-height" value={profile.heightCm ?? 170} onChange={(v) => setProfile({ heightCm: v })} />
        <WeightWheel testID="profile-weight" value={profile.weightKg} onChange={(v) => setProfile({ weightKg: v })} />
      </Row>
      <View style={{ gap: 6 }}>
        <Text style={[F.small, { fontFamily: FONT[600], color: C.navy }]}>Proteinfaktor (g je kg Körpergewicht)</Text>
        <Row gap={6}>
          {PROTEIN_FACTOR_PRESETS.map((p) => (
            <Chip key={p.factor} testID={`factor-${p.factor}`} label={`${fmtNum(p.factor, 1)} · ${p.label}`} selected={Math.abs(profile.proteinFactor - p.factor) < 0.01} onPress={() => setProfile({ proteinFactor: p.factor })} />
          ))}
        </Row>
        <Row>
          <Stepper testID="factor" label="Proteinfaktor" value={profile.proteinFactor} step={0.1} min={0.6} max={2.5} format={(v) => `${fmtNum(v, 1)} g/kg`} onChange={(v) => setProfile({ proteinFactor: Math.round(v * 10) / 10 })} />
        </Row>
      </View>
      <View style={{ gap: 6 }}>
        <Text style={[F.small, { fontFamily: FONT[600], color: C.navy }]}>Besondere Situation</Text>
        <Row gap={6}>
          {(Object.keys(SPECIAL_CONDITION_LABEL) as Condition[]).map((v) => (
            <Chip key={v} testID={`condition-${v}`} label={SPECIAL_CONDITION_LABEL[v]} selected={profile.condition === v} onPress={() => setProfile({ condition: v })} />
          ))}
        </Row>
      </View>
      <Text style={[F.body, F.num]} testID="protein-calc">
        Rechenweg: {t.calc}
      </Text>
      {t.hints.map((h) => (
        <Notice key={h} tone={t.needsReview ? 'warn' : 'coast'} icon={t.needsReview ? 'medkit-outline' : 'information-circle-outline'} text={h} />
      ))}
      {onDone && <Button testID="onboarding-done" icon="checkmark" label={`Ziel ${t.target} g übernehmen`} onPress={onDone} />}
    </View>
  );
}

/**
 * Beispielprofil aus dem Ernährungsbriefing – nur im Entwicklungs-/Testbereich.
 * Es ist kein Standardprofil: In der veröffentlichten App erscheint es nicht.
 */
export function BriefPreset({ onApplied }: { onApplied?: () => void }) {
  const apply = useStore((s) => s.applyBriefProfile);
  if (!__DEV__) return null;
  return (
    <View testID="dev-brief" style={{ gap: S.sm, backgroundColor: C.sandDeep, borderRadius: R.md, padding: S.md }}>
      <Text style={[F.eyebrow]}>Testbereich (nur Entwicklung)</Text>
      <Text style={[F.small, { color: C.ink }]}>Beispielprofil „Muskelaufbau, glutenfrei & histaminarm“ – überschreibt die eigenen Profilwerte.</Text>
      <Row>
        <Button
          testID="apply-brief"
          icon="flask-outline"
          label="Beispielprofil übernehmen"
          kind="soft"
          small
          onPress={() => {
            apply();
            onApplied?.();
          }}
        />
      </Row>
    </View>
  );
}

function Page({ title, eyebrow, children, testID }: { title: string; eyebrow: string; children: React.ReactNode; testID: string }) {
  return (
    <ScrollView testID={testID} contentContainerStyle={{ padding: S.lg, gap: S.lg, paddingBottom: 60, maxWidth: 820, width: '100%', alignSelf: 'center' }} keyboardShouldPersistTaps="handled">
      <View style={{ gap: 4 }}>
        <Text style={F.eyebrow}>{eyebrow}</Text>
        <Text style={F.title} accessibilityRole="header">
          {title}
        </Text>
      </View>
      {children}
    </ScrollView>
  );
}

/** Meal Prep & Planung: Personen, Verteilung auf die Mahlzeiten, Toleranz, Wochenplan-Filter, Merkmale. */
export function PlanningScreen() {
  const store = useStore();
  const ui = useUi();
  const { profile, setProfile } = store;
  const t = proteinTarget(profile);
  const MT = mealTargets(t.target, profile.mealShares);
  const [editTag, setEditTag] = useState<{ from: string; to: string } | null>(null);
  const [newTag, setNewTag] = useState('');
  return (
    <Page testID="planning-screen" eyebrow="Prepmeup · Dein Alltag" title="Meal Prep & Planung">
      <Card>
        <SectionTitle title="Meal Prep" sub="Vorkochen, Portionieren und Haltbarkeit für die aktuelle Woche." />
        <Button testID="planning-prep" kind="soft" icon="timer-outline" label="Vorbereitung öffnen" onPress={() => ui.push({ name: 'prep' })} />
        <Row style={{ justifyContent: 'space-between' }}>
          <View style={{ flex: 1, minWidth: 180 }}>
            <Text style={F.h3}>Personen</Text>
            <Text style={F.tiny}>Skaliert Einkaufsliste und Meal Prep. Bilanzen bleiben pro Person.</Text>
          </View>
          <Stepper testID="people" label="Personen" value={profile.people} step={1} min={1} max={8} format={(v) => String(v)} onChange={(v) => setProfile({ people: Math.round(v) })} />
        </Row>
      </Card>
      <Card>
        <SectionTitle title="Protein auf die Mahlzeiten verteilen" sub={`Die Summe ergibt immer dein Tagesziel von ${t.target} g.`} />
        {SLOTS.map((s) => (
          <Row key={s} style={{ justifyContent: 'space-between' }}>
            <Text style={[F.body, { flex: 1 }]}>{SLOT_LABEL[s]}</Text>
            <Text style={[F.body, F.num, { fontFamily: FONT[700], width: 64, textAlign: 'right' }]}>≈ {MT[s]} g</Text>
            <Stepper label={`Gewichtung ${SLOT_LABEL[s]}`} value={profile.mealShares[s]} step={5} min={5} max={100} format={(v) => `${v}`} onChange={(v) => setProfile({ mealShares: { ...profile.mealShares, [s]: v } })} />
          </Row>
        ))}
        <Row style={{ justifyContent: 'space-between' }}>
          <View style={{ flex: 1, minWidth: 180 }}>
            <Text style={F.h3}>Planungstoleranz</Text>
            <Text style={F.tiny}>Tage innerhalb von ± Toleranz gelten als „im Ziel“.</Text>
          </View>
          <Stepper testID="tolerance" label="Toleranz" value={profile.proteinTolerance} step={1} min={0} max={40} format={(v) => `±${v} g`} onChange={(v) => setProfile({ proteinTolerance: Math.round(v) })} />
        </Row>
      </Card>
      <Card>
        <SectionTitle title="Merkmale für den Wochenplan" sub="Nur Rezepte mit allen gewählten Merkmalen – zusätzlich zu deinen Verträglichkeiten." />
        <Row gap={6}>
          {store.tags.map((tag) => (
            <Chip key={tag} testID={`diet-${tag}`} label={tag} selected={profile.dietFilters.includes(tag)} onPress={() => setProfile({ dietFilters: profile.dietFilters.includes(tag) ? profile.dietFilters.filter((x) => x !== tag) : [...profile.dietFilters, tag] })} />
          ))}
        </Row>
        <Button icon="refresh" label="Woche mit diesen Einstellungen neu vorschlagen" kind="soft" small onPress={() => { store.proposeWeek(ui.week); ui.setView('draft'); ui.setTab('woche'); }} />
      </Card>
      <Card>
        <SectionTitle title="Merkmale verwalten" sub="Umbenennen wirkt auf alle Rezepte." />
        {store.tags.map((tag) =>
          editTag?.from === tag ? (
            <Row key={tag}>
              <TextInput value={editTag.to} onChangeText={(to) => setEditTag({ from: tag, to })} accessibilityLabel={`${tag} umbenennen`} style={[inputStyle, { flex: 1 }]} />
              <Button label="Speichern" small onPress={() => { store.renameTag(tag, editTag.to); setEditTag(null); }} />
              <Button label="Abbrechen" small kind="ghost" onPress={() => setEditTag(null)} />
            </Row>
          ) : (
            <Row key={tag} style={{ justifyContent: 'space-between' }}>
              <Text style={[F.body, { flex: 1 }]}>{tag}</Text>
              <IconButton icon="create-outline" label={`${tag} umbenennen`} onPress={() => setEditTag({ from: tag, to: tag })} />
              <IconButton icon="trash-outline" label={`${tag} löschen`} onPress={() => store.deleteTag(tag)} />
            </Row>
          ),
        )}
        <Row>
          <TextInput value={newTag} onChangeText={setNewTag} placeholder="Neues Merkmal" placeholderTextColor={C.placeholder} accessibilityLabel="Neues Merkmal" style={[inputStyle, { flex: 1 }]} />
          <Button label="Hinzufügen" small kind="soft" disabled={!newTag.trim()} onPress={() => { store.addTag(newTag); setNewTag(''); }} />
        </Row>
      </Card>
    </Page>
  );
}

/** Hilfe & Informationen: Speicherung, Mikronährstoffe, Quellen & Annahmen. */
export function HelpScreen() {
  const profile = useStore((s) => s.profile);
  const mode = useSession((st) => st.mode);
  const ui = useUi();
  const refs = microReference(profile);
  return (
    <Page testID="help-screen" eyebrow="Prepmeup · Einstellungen" title="Hilfe & Informationen">
      <Card>
        <SectionTitle title="Daten & Speicherung" />
        <Text style={F.small}>
          {mode === 'local'
            ? 'Im lokalen Modus speichert Prepmeup Rezepte, Pläne, Vorräte und Einstellungen nur auf diesem Gerät.'
            : 'Deine persönlichen Daten werden verschlüsselt übertragen und in deinem Konto gespeichert – so sind sie auf Handy und iPad gleich und bleiben nach Ab- und Anmelden erhalten. Familiendaten liegen getrennt davon.'}
        </Text>
      </Card>
      <Card testID="micro-card">
        <SectionTitle title="Mikronährstoffe" sub="Eingeplante Quellen werden in der Woche angezeigt." />
        {MICROS.map((m) => (
          <Row key={m} style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <Text style={[F.small, { color: C.navy, fontFamily: FONT[700], width: 110 }]}>{MICRO_LABEL[m]}</Text>
            <Text style={[F.small, { flex: 1, minWidth: 180 }]}>{refs[m]}</Text>
          </Row>
        ))}
        <Text style={F.tiny}>{MICRO_DISCLAIMER}</Text>
      </Card>
      <Card testID="sources-card">
        <SectionTitle title="Quellen & Annahmen" sub={RULESET_VERSION} />
        <View style={{ gap: 4 }}>
          <Text style={[F.small, { color: C.navy, fontFamily: FONT[700] }]}>Protein: {PROTEIN_REFERENCE.name}</Text>
          <Text style={F.tiny}>{PROTEIN_REFERENCE.note}</Text>
        </View>
        {SOURCES.map((s) => (
          <View key={s.id} style={{ gap: 2 }}>
            <Row gap={6}>
              <Ionicons name="document-text-outline" size={16} color={C.navy} />
              <Text style={[F.small, { color: C.navy, fontFamily: FONT[700], flex: 1 }]}>
                {s.publisher}: {s.title} ({s.version})
              </Text>
            </Row>
            <Text style={F.tiny}>Verwendet für: {s.usedFor}</Text>
            {s.url ? (
              <Pressable accessibilityRole="link" onPress={() => Linking.openURL(s.url!)}>
                <Text style={[F.tiny, { color: C.navy, textDecorationLine: 'underline' }]}>{s.url}</Text>
              </Pressable>
            ) : null}
          </View>
        ))}
        <Text style={F.tiny}>{CONFIGURABLE_ASSUMPTIONS} Nährstoffreferenzen und Sicherheitsregeln vor einem Produktivbetrieb fachlich prüfen.</Text>
        <Text style={F.tiny}>
          Nährwerte: {NUTRITION_SOURCE} ({FOOD_DATA_VERSION})
        </Text>
      </Card>
      <BriefPreset onApplied={() => ui.showToast('Beispielprofil übernommen')} />
    </Page>
  );
}
