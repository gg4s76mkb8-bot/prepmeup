import React, { useState } from 'react';
import { Linking, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { NUTRITION_SOURCE } from '../../domain/foods';
import { PROTEIN_REFERENCE, mealTargets, proteinTarget, DEFAULT_FRUIT_G, DEFAULT_VEG_G } from '../../domain/protein';
import { Condition, SLOTS, SLOT_LABEL, Sex } from '../../domain/types';
import { fmtNum } from '../../domain/units';
import { useStore } from '../../store/store';
import { Button, Card, Chip, Field, IconButton, Notice, Row, SectionTitle, Segmented, Stepper } from '../components';
import { useLayout } from '../hooks';
import { C, F, R, S } from '../theme';
import { useUi } from '../uiStore';

const num = (s: string) => {
  const n = Number(s.trim().replace(',', '.'));
  return s.trim() && Number.isFinite(n) && n > 0 ? n : undefined;
};

/** Kompakte Einrichtung: Geschlecht, Alter, Gewicht → Proteinziel. */
export function ProfileBasics({ onDone }: { onDone?: () => void }) {
  const profile = useStore((s) => s.profile);
  const setProfile = useStore((s) => s.setProfile);
  const [age, setAge] = useState(String(profile.age));
  const [weight, setWeight] = useState(String(profile.weightKg).replace('.', ','));
  const t = proteinTarget(profile);
  return (
    <View style={{ gap: S.md }}>
      <Segmented<Sex>
        label="Geschlecht"
        value={profile.sex}
        onChange={(sex) => setProfile({ sex, condition: sex === 'male' ? 'none' : profile.condition })}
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
          style={{ flex: 1, minWidth: 120 }}
        />
        <Field
          testID="profile-weight"
          label="Körpergewicht (kg)"
          value={weight}
          keyboardType="decimal-pad"
          onChangeText={(v) => {
            setWeight(v);
            const n = num(v);
            if (n && n >= 30 && n < 300) setProfile({ weightKg: n });
          }}
          style={{ flex: 1, minWidth: 120 }}
        />
      </Row>
      {profile.sex === 'female' && (
        <View style={{ gap: 6 }}>
          <Text style={[F.small, { fontWeight: '600', color: C.navy }]}>Besondere Lebensphase</Text>
          <Row gap={6}>
            {(
              [
                ['none', 'Keine'],
                ['pregnant2', 'Schwanger, 2. Trimester'],
                ['pregnant3', 'Schwanger, 3. Trimester'],
                ['lactating', 'Stillzeit'],
              ] as [Condition, string][]
            ).map(([v, l]) => (
              <Chip key={v} label={l} selected={profile.condition === v} onPress={() => setProfile({ condition: v })} />
            ))}
          </Row>
        </View>
      )}
      <Text style={[F.body, F.num]} testID="protein-calc">
        Rechenweg: {t.calc}
      </Text>
      {onDone && <Button testID="onboarding-done" icon="checkmark" label={`Ziel ${t.target} g übernehmen`} onPress={onDone} />}
    </View>
  );
}

export function ProfileScreen() {
  const store = useStore();
  const ui = useUi();
  const { tablet } = useLayout();
  const { profile, setProfile } = store;
  const t = proteinTarget(profile);
  const MT = mealTargets(t.target, profile.mealShares);
  const [manual, setManual] = useState(profile.manualProteinTarget ? String(profile.manualProteinTarget) : '');
  const [veg, setVeg] = useState(String(profile.vegGoalG));
  const [fruit, setFruit] = useState(String(profile.fruitGoalG));
  const [editTag, setEditTag] = useState<{ from: string; to: string } | null>(null);
  const [newTag, setNewTag] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);

  return (
    <ScrollView contentContainerStyle={{ padding: tablet ? S.xl : S.lg, gap: S.lg, paddingBottom: 48, maxWidth: 900, width: '100%', alignSelf: 'center' }} keyboardShouldPersistTaps="handled">
      <Text style={F.title} accessibilityRole="header">
        Profil
      </Text>
      <Card testID="protein-card">
        <SectionTitle title="Dein Proteinziel" />
        <Row style={{ alignItems: 'flex-end' }} gap={S.sm}>
          <Text style={[F.title, F.num, { fontSize: 44, lineHeight: 48, color: C.pink }]} testID="protein-target">
            {t.target} g
          </Text>
          <Text style={[F.body, { paddingBottom: 6 }]}>pro Tag {t.manual ? '(eigenes Ziel)' : '(berechnet)'}</Text>
        </Row>
        <ProfileBasics />
        <View style={{ gap: 4, backgroundColor: C.coast, borderRadius: R.md, padding: S.md }}>
          <Text style={[F.small, { color: C.navy, fontWeight: '700' }]}>Referenz: {PROTEIN_REFERENCE.name}</Text>
          <Text style={[F.small, { color: C.navy }]}>
            Faktor {fmtNum(t.factor, 1)} g je kg Körpergewicht und Tag – {t.reason}.
          </Text>
          <Text style={[F.tiny, { color: C.navy }]}>{PROTEIN_REFERENCE.note}</Text>
          <Pressable accessibilityRole="link" onPress={() => Linking.openURL(PROTEIN_REFERENCE.url)}>
            <Text style={[F.tiny, { color: C.pink, textDecorationLine: 'underline' }]}>{PROTEIN_REFERENCE.url}</Text>
          </Pressable>
        </View>
        <View style={{ gap: S.sm }}>
          <Text style={F.h3}>Ziel manuell überschreiben</Text>
          <Row>
            <TextInput
              testID="manual-target"
              value={manual}
              onChangeText={setManual}
              placeholder={`Vorschlag ${t.suggested}`}
              placeholderTextColor="#7A8A99"
              keyboardType="number-pad"
              accessibilityLabel="Eigenes Proteinziel in Gramm pro Tag"
              style={{ width: 120, minHeight: 48, borderRadius: R.md, borderWidth: 1.5, borderColor: C.line, backgroundColor: C.white, paddingHorizontal: 12, fontSize: 16, color: C.navy }}
            />
            <Button testID="manual-save" label="Eigenes Ziel aktivieren" small disabled={!num(manual)} onPress={() => setProfile({ manualProteinTarget: Math.round(num(manual)!) })} />
            {t.manual && <Button testID="manual-clear" label="Berechnung verwenden" kind="ghost" small onPress={() => { setManual(''); setProfile({ manualProteinTarget: undefined }); }} />}
          </Row>
          {t.manual && <Notice tone="pink" text={`Aktiv ist dein eigenes Ziel von ${t.target} g. Der berechnete Vorschlag liegt aktuell bei ${t.suggested} g und wird bei Profiländerungen weiter aktualisiert.`} />}
        </View>
      </Card>

      <Card>
        <SectionTitle title="Richtwerte je Mahlzeit" sub="Flexibel – entscheidend ist die Summe des Tages." />
        {SLOTS.map((s) => (
          <Row key={s} style={{ justifyContent: 'space-between' }}>
            <Text style={[F.body, { flex: 1 }]}>{SLOT_LABEL[s]}</Text>
            <Text style={[F.body, F.num, { fontWeight: '700', width: 60, textAlign: 'right' }]}>≈ {MT[s]} g</Text>
            <Stepper
              label={`Anteil ${SLOT_LABEL[s]}`}
              value={Math.round(profile.mealShares[s] * 100)}
              step={5}
              min={5}
              max={60}
              format={(v) => `${v} %`}
              onChange={(v) => setProfile({ mealShares: { ...profile.mealShares, [s]: v / 100 } })}
            />
          </Row>
        ))}
      </Card>

      <Card>
        <SectionTitle title="Obst & Gemüse" sub={`Empfehlung der DGE („5 am Tag“): etwa ${DEFAULT_VEG_G} g Gemüse und ${DEFAULT_FRUIT_G} g Obst täglich. Hülsenfrüchte zählen zum Gemüse.`} />
        <Row style={{ alignItems: 'flex-start' }}>
          <Field label="Gemüse-Ziel (g/Tag)" value={veg} keyboardType="number-pad" onChangeText={(v) => { setVeg(v); const n = num(v); if (n) setProfile({ vegGoalG: Math.round(n) }); }} style={{ flex: 1, minWidth: 140 }} />
          <Field label="Obst-Ziel (g/Tag)" value={fruit} keyboardType="number-pad" onChangeText={(v) => { setFruit(v); const n = num(v); if (n) setProfile({ fruitGoalG: Math.round(n) }); }} style={{ flex: 1, minWidth: 140 }} />
        </Row>
      </Card>

      <Card>
        <SectionTitle title="Ernährungsfilter für den Wochenplan" sub="Der automatische Vorschlag nutzt nur Rezepte mit allen gewählten Merkmalen." />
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
              <TextInput value={editTag.to} onChangeText={(to) => setEditTag({ from: tag, to })} accessibilityLabel={`${tag} umbenennen`} style={{ flex: 1, minHeight: 44, borderRadius: R.sm, borderWidth: 1.5, borderColor: C.line, backgroundColor: C.white, paddingHorizontal: 10, fontSize: 16, color: C.navy }} />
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
          <TextInput value={newTag} onChangeText={setNewTag} placeholder="Neues Merkmal" placeholderTextColor="#7A8A99" accessibilityLabel="Neues Merkmal" style={{ flex: 1, minHeight: 44, borderRadius: R.sm, borderWidth: 1.5, borderColor: C.line, backgroundColor: C.white, paddingHorizontal: 10, fontSize: 16, color: C.navy }} />
          <Button label="Hinzufügen" small kind="soft" disabled={!newTag.trim()} onPress={() => { store.addTag(newTag); setNewTag(''); }} />
        </Row>
      </Card>

      <Card>
        <SectionTitle title="Daten & Speicherung" />
        <Text style={F.small}>
          Prepmeup speichert Rezepte, Fotos, Wochenpläne, Vorräte und Einstellungen nur lokal auf diesem Gerät – ohne Konto und offline. Es gibt keine automatische Synchronisierung zwischen iPhone, iPad oder Android. Rezepte und Wochenpläne kannst du über „Teilen“ als Text an andere Geräte oder Personen senden.
        </Text>
        <Text style={F.tiny}>Nährwertquelle: {NUTRITION_SOURCE}</Text>
        {confirmReset ? (
          <Notice tone="pink" text="Alle eigenen Rezepte, Pläne und Vorräte löschen und Beispielrezepte wiederherstellen?">
            <Row>
              <Button label="Ja, zurücksetzen" kind="accent" small onPress={() => { store.resetAll(); store.ensureWeek(ui.week); setConfirmReset(false); ui.showToast('Daten zurückgesetzt'); }} />
              <Button label="Abbrechen" kind="ghost" small onPress={() => setConfirmReset(false)} />
            </Row>
          </Notice>
        ) : (
          <Button icon="refresh-circle-outline" label="Alle Daten zurücksetzen" kind="danger" small onPress={() => setConfirmReset(true)} />
        )}
      </Card>
    </ScrollView>
  );
}
