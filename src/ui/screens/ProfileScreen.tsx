import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import { Linking, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { FOODS, FOOD_BY_ID, NUTRITION_SOURCE, FOOD_DATA_VERSION, normalizeName } from '../../domain/foods';
import {
  ACTIVITY_PRESETS,
  ENERGY_REFERENCE,
  PROTEIN_FACTOR_PRESETS,
  PROTEIN_REFERENCE,
  SPECIAL_CONDITION_LABEL,
  energyEstimate,
  mealTargets,
  proteinTarget,
} from '../../domain/protein';
import { CONFIGURABLE_ASSUMPTIONS, MICROS, MICRO_DISCLAIMER, MICRO_LABEL, RULESET_VERSION, SOURCES, microReference } from '../../domain/references';
import { CELIAC_NOTE, GLUTEN_NOTE, HISTAMINE_CANDIDATES, HISTAMINE_DISCLAIMER, histamineDefault } from '../../domain/rules';
import { Condition, HistamineMode, SLOTS, SLOT_LABEL, Sex, Tolerance } from '../../domain/types';
import { fmtNum } from '../../domain/units';
import { useStore } from '../../store/store';
import { Button, Card, Chip, Field, IconButton, Notice, Row, SectionTitle, Segmented, Stepper } from '../components';
import { FoodDot } from '../FoodDot';
import { useLayout } from '../hooks';
import { C, F, R, S, FONT } from '../theme';
import { useUi } from '../uiStore';
import { useSession } from '../../sync/session';
import { AccountCard, DesignCard, GoalsCard, LinksCard, NeedsCard } from './ProfileHeader';

const num = (s: string) => {
  const n = Number(s.trim().replace(',', '.'));
  return s.trim() && Number.isFinite(n) && n > 0 ? n : undefined;
};

const inputStyle = { minHeight: 48, borderRadius: R.md, borderWidth: 1.5, borderColor: C.line, backgroundColor: C.white, paddingHorizontal: 12, fontSize: 16, fontFamily: FONT[400], color: C.navy } as const;

/** Kompakte Einrichtung: Geschlecht, Alter, Gewicht, Größe, Situation, Proteinfaktor → Proteinziel. */
export function ProfileBasics({ onDone }: { onDone?: () => void }) {
  const profile = useStore((s) => s.profile);
  const setProfile = useStore((s) => s.setProfile);
  const [age, setAge] = useState(String(profile.age));
  const [weight, setWeight] = useState(String(profile.weightKg).replace('.', ','));
  const [height, setHeight] = useState(profile.heightCm ? String(profile.heightCm) : '');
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
        <Field
          testID="profile-weight"
          label="Gewicht (kg)"
          value={weight}
          keyboardType="decimal-pad"
          onChangeText={(v) => {
            setWeight(v);
            const n = num(v);
            if (n && n >= 30 && n < 300) setProfile({ weightKg: n });
          }}
          style={{ flex: 1, minWidth: 100 }}
        />
        <Field
          testID="profile-height"
          label="Größe (cm)"
          value={height}
          keyboardType="number-pad"
          onChangeText={(v) => {
            setHeight(v);
            const n = num(v);
            setProfile({ heightCm: n && n >= 120 && n < 240 ? Math.round(n) : undefined });
          }}
          style={{ flex: 1, minWidth: 100 }}
        />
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
        <Text style={F.tiny}>Das Geschlecht allein bestimmt den Faktor nicht – wähle ihn nach Aktivität und Ziel.</Text>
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

/** Ein-Tipp-Übernahme des Beispielprofils aus dem Ernährungsbriefing */
export function BriefPreset({ onApplied }: { onApplied?: () => void }) {
  const apply = useStore((s) => s.applyBriefProfile);
  return (
    <View style={{ gap: S.sm, backgroundColor: C.pinkSoft, borderRadius: R.md, padding: S.md, borderLeftWidth: 4, borderLeftColor: C.pink }}>
      <Text style={[F.h3, { color: C.ink }]}>Beispielprofil „Muskelaufbau, glutenfrei & histaminarm“</Text>
      <Text style={[F.small, { color: C.ink }]}>
        Weiblich · 185 cm · 70 kg · Protein 2,0 g/kg = 140 g · Gemüse 600 g · Obst 250 g · glutenfrei (streng) · histaminarm (streng) · kein Schwein · Milchprodukte möglichst pflanzlich. Ein vorkonfiguriertes Beispiel – alle Werte bleiben anpassbar.
      </Text>
      <Row>
        <Button
          testID="apply-brief"
          icon="sparkles-outline"
          label="Beispielprofil übernehmen"
          kind="primary"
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

const HIST_MODES: { value: HistamineMode; label: string }[] = [
  { value: 'off', label: 'Aus' },
  { value: 'mark', label: 'Kennzeichnen' },
  { value: 'strict', label: 'Streng' },
];

const TOL_LABEL: Record<Tolerance, string> = { ok: 'verträglich', unclear: 'unklar', no: 'unverträglich' };

export function ProfileScreen() {
  const store = useStore();
  const ui = useUi();
  const { tablet } = useLayout();
  const mode = useSession((st) => st.mode);
  const { profile, setProfile } = store;
  const rules = profile.rules;
  const t = proteinTarget(profile);
  const energy = energyEstimate(profile);
  const MT = mealTargets(t.target, profile.mealShares);
  const [manual, setManual] = useState(profile.manualProteinTarget ? String(profile.manualProteinTarget) : '');
  const [kcal, setKcal] = useState(profile.manualKcal ? String(profile.manualKcal) : '');
  const [veg, setVeg] = useState(String(profile.vegGoalG));
  const [fruit, setFruit] = useState(String(profile.fruitGoalG));
  const [fiber, setFiber] = useState(String(profile.fiberGoalG));
  const [editTag, setEditTag] = useState<{ from: string; to: string } | null>(null);
  const [newTag, setNewTag] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);
  const [presetKey, setPresetKey] = useState(0);
  const [tolQuery, setTolQuery] = useState('');
  const [blockQuery, setBlockQuery] = useState('');
  const refs = microReference(profile);

  const tolFoods = useMemo(() => {
    const q = normalizeName(tolQuery);
    const base = HISTAMINE_CANDIDATES();
    const personal = Object.keys(rules.tolerances)
      .filter((k) => FOOD_BY_ID[k] && !base.some((f) => f.id === k))
      .map((k) => FOOD_BY_ID[k]);
    const list = q ? FOODS.filter((f) => normalizeName(f.name).includes(q) || f.aliases.some((a) => a.includes(q))) : [...personal, ...base];
    return list.slice(0, q ? 12 : 60);
  }, [tolQuery, rules.tolerances]);

  const blockMatches = useMemo(() => {
    const q = normalizeName(blockQuery);
    if (!q) return [];
    return FOODS.filter((f) => normalizeName(f.name).includes(q) || f.aliases.some((a) => a.includes(q))).slice(0, 6);
  }, [blockQuery]);

  return (
    <ScrollView contentContainerStyle={{ padding: tablet ? S.xl : S.lg, gap: S.lg, paddingBottom: 48, maxWidth: 900, width: '100%', alignSelf: 'center' }} keyboardShouldPersistTaps="handled">
      <View>
        <Text style={F.eyebrow}>Dein Bedarf · deine Regeln</Text>
        <Text style={F.title} accessibilityRole="header">
          Profil
        </Text>
      </View>

      <AccountCard />
      <NeedsCard />
      <GoalsCard />
      <DesignCard />
      <LinksCard />

      <BriefPreset
        onApplied={() => {
          setVeg('600');
          setFruit('250');
          setFiber('30');
          setManual('');
          setKcal('');
          setPresetKey((k) => k + 1);
          ui.showToast('Beispielprofil übernommen – 140 g Protein bei 70 kg');
        }}
      />

      <Card testID="protein-card">
        <SectionTitle title="Dein Proteinziel" sub="Körpergewicht × gewählter Faktor" />
        <Row style={{ alignItems: 'flex-end' }} gap={S.sm}>
          <Text style={[F.title, F.num, { fontSize: 46, lineHeight: 50, color: C.navy }]} testID="protein-target">
            {t.target} g
          </Text>
          <Text style={[F.body, { paddingBottom: 6 }]}>pro Tag {t.manual ? '(eigenes Ziel)' : '(berechnet)'}</Text>
        </Row>
        <ProfileBasics key={presetKey} />
        <View style={{ gap: 4, backgroundColor: C.coast, borderRadius: R.md, padding: S.md }}>
          <Text style={[F.small, { color: C.navy, fontFamily: FONT[700] }]}>Referenz: {PROTEIN_REFERENCE.name}</Text>
          <Text style={[F.tiny, { color: C.navy }]}>{PROTEIN_REFERENCE.note}</Text>
          <Pressable accessibilityRole="link" onPress={() => Linking.openURL(PROTEIN_REFERENCE.url)}>
            <Text style={[F.tiny, { color: C.navy, textDecorationLine: 'underline' }]}>{PROTEIN_REFERENCE.url}</Text>
          </Pressable>
        </View>
        <View style={{ gap: S.sm }}>
          <Text style={F.h3}>Ziel manuell festlegen</Text>
          <Row>
            <TextInput
              testID="manual-target"
              value={manual}
              onChangeText={setManual}
              placeholder={`Rechenwert ${t.suggested}`}
              placeholderTextColor={C.placeholder}
              keyboardType="number-pad"
              accessibilityLabel="Eigenes Proteinziel in Gramm pro Tag"
              style={[inputStyle, { width: 130 }]}
            />
            <Button testID="manual-save" label="Eigenes Ziel aktivieren" small disabled={!num(manual)} onPress={() => setProfile({ manualProteinTarget: Math.round(num(manual)!) })} />
            {t.manual && <Button testID="manual-clear" label="Berechnung verwenden" kind="ghost" small onPress={() => { setManual(''); setProfile({ manualProteinTarget: undefined }); }} />}
          </Row>
          {t.manual && <Notice tone="pink" text={`Aktiv ist dein eigenes Ziel von ${t.target} g. Der Rechenwert liegt aktuell bei ${t.suggested} g und wird bei Profiländerungen weiter aktualisiert.`} />}
        </View>
        <Row style={{ justifyContent: 'space-between' }}>
          <View style={{ flex: 1, minWidth: 200 }}>
            <Text style={F.h3}>Planungstoleranz</Text>
            <Text style={F.tiny}>Tage innerhalb von ± Toleranz gelten als „im Ziel“ (Vorschlag ±10 g).</Text>
          </View>
          <Stepper testID="tolerance" label="Toleranz" value={profile.proteinTolerance} step={1} min={0} max={40} format={(v) => `±${v} g`} onChange={(v) => setProfile({ proteinTolerance: Math.round(v) })} />
        </Row>
      </Card>

      <Card testID="energy-card">
        <SectionTitle title="Energie (optional)" sub="Startwert nach Mifflin-St Jeor – als Schätzung, ohne automatisches Kaloriendefizit." />
        <View style={{ gap: 6 }}>
          <Text style={[F.small, { fontFamily: FONT[600], color: C.navy }]}>Aktivitätsfaktor</Text>
          <Row gap={6}>
            {ACTIVITY_PRESETS.map((a) => (
              <Chip key={a.factor} label={`${fmtNum(a.factor, 1)} · ${a.label}`} selected={Math.abs(profile.activity - a.factor) < 0.01} onPress={() => setProfile({ activity: a.factor })} />
            ))}
          </Row>
        </View>
        {energy ? (
          <>
            <Text style={[F.body, F.num]} testID="energy-calc">
              {energy.calc}
            </Text>
            <Row>
              <TextInput value={kcal} onChangeText={setKcal} placeholder={`Schätzung ${fmtNum(Math.round(energy.tdee))}`} placeholderTextColor={C.placeholder} keyboardType="number-pad" accessibilityLabel="Eigener Energiebedarf in kcal pro Tag" style={[inputStyle, { width: 150 }]} />
              <Button label="Anpassen" small kind="soft" disabled={!num(kcal)} onPress={() => setProfile({ manualKcal: Math.round(num(kcal)!) })} />
              {energy.manual && <Button label="Schätzung verwenden" small kind="ghost" onPress={() => { setKcal(''); setProfile({ manualKcal: undefined }); }} />}
            </Row>
            <Text style={F.tiny}>Verwendet: {fmtNum(energy.target)} kcal/Tag {energy.manual ? '(angepasst)' : '(Schätzung)'}. {ENERGY_REFERENCE.note}</Text>
          </>
        ) : (
          <Notice text="Für die Schätzung werden Größe und Alter (ab 18 Jahren) benötigt." />
        )}
      </Card>

      <Card>
        <SectionTitle title="Verteilung auf die Mahlzeiten" sub="Gewichtung – die Summe ergibt immer das Tagesziel. Beispiel bei 140 g: 35 / 40 / 40 / 25 g." />
        {SLOTS.map((s) => (
          <Row key={s} style={{ justifyContent: 'space-between' }}>
            <Text style={[F.body, { flex: 1 }]}>{SLOT_LABEL[s]}</Text>
            <Text style={[F.body, F.num, { fontFamily: FONT[700], width: 64, textAlign: 'right' }]}>≈ {MT[s]} g</Text>
            <Stepper label={`Gewichtung ${SLOT_LABEL[s]}`} value={profile.mealShares[s]} step={5} min={5} max={100} format={(v) => `${v}`} onChange={(v) => setProfile({ mealShares: { ...profile.mealShares, [s]: v } })} />
          </Row>
        ))}
      </Card>

      <Card>
        <SectionTitle title="Gemüse, Obst & Ballaststoffe" sub="Gemüse in essbaren Gramm – Kartoffeln, Obst und Getreide zählen nicht dazu. Obst wird separat gezählt." />
        <Row style={{ alignItems: 'flex-start' }}>
          <Field testID="goal-veg" label="Gemüse (g/Tag)" value={veg} keyboardType="number-pad" onChangeText={(v) => { setVeg(v); const n = num(v); if (n) setProfile({ vegGoalG: Math.round(n) }); }} style={{ flex: 1, minWidth: 120 }} />
          <Field testID="goal-fruit" label="Obst (g/Tag)" value={fruit} keyboardType="number-pad" onChangeText={(v) => { setFruit(v); const n = num(v); if (n) setProfile({ fruitGoalG: Math.round(n) }); }} style={{ flex: 1, minWidth: 120 }} />
          <Field testID="goal-fiber" label="Ballaststoffe (g/Tag)" value={fiber} keyboardType="number-pad" onChangeText={(v) => { setFiber(v); const n = num(v); if (n) setProfile({ fiberGoalG: Math.round(n) }); }} style={{ flex: 1, minWidth: 120 }} />
        </Row>
        <Text style={F.tiny}>Ballaststoffe als Orientierung etwa 30 g pro Tag – langsam steigern und ausreichend trinken. Bei empfindlicher Verdauung Gemüse bevorzugt gegart.</Text>
        <Row style={{ justifyContent: 'space-between' }}>
          <View style={{ flex: 1, minWidth: 200 }}>
            <Text style={F.h3}>Personen</Text>
            <Text style={F.tiny}>Skaliert Einkaufsliste und Meal Prep. Bilanzen bleiben pro Person.</Text>
          </View>
          <Stepper testID="people" label="Personen" value={profile.people} step={1} min={1} max={8} format={(v) => String(v)} onChange={(v) => setProfile({ people: Math.round(v) })} />
        </Row>
      </Card>

      <Card testID="rules-card">
        <SectionTitle title="Ernährungsregeln" sub="Verbindliche Filter für Vorschläge, Import, Planung und Ergänzungen – sie werden nie stillschweigend gelockert." />
        <Row gap={6}>
          <Chip testID="rule-gluten" icon="shield-outline" label="Glutenfrei (streng)" selected={rules.strictGluten} onPress={() => store.setRules({ strictGluten: !rules.strictGluten })} />
          <Chip testID="rule-celiac" label="Zöliakie" selected={rules.celiac} onPress={() => store.setRules({ celiac: !rules.celiac, strictGluten: rules.celiac ? rules.strictGluten : true })} />
          <Chip testID="rule-pork" label="Kein Schwein" selected={rules.noPork} onPress={() => store.setRules({ noPork: !rules.noPork })} />
          <Chip testID="rule-plantdairy" label="Milchprodukte möglichst pflanzlich" selected={rules.preferPlantDairy} onPress={() => store.setRules({ preferPlantDairy: !rules.preferPlantDairy })} />
          <Chip testID="rule-sugar" label="Wenig zugesetzter Zucker" selected={rules.lowSugar} onPress={() => store.setRules({ lowSugar: !rules.lowSugar })} />
        </Row>
        {rules.strictGluten && <Notice icon="shield-checkmark-outline" text={GLUTEN_NOTE + (rules.celiac ? ' ' + CELIAC_NOTE : '')} />}
        <View style={{ gap: 6 }}>
          <Text style={F.h3}>Histaminarm</Text>
          <Segmented<HistamineMode> label="Histamin-Modus" value={rules.histamine} onChange={(histamine) => store.setRules({ histamine })} options={HIST_MODES} />
          <Text style={F.tiny}>
            Kennzeichnen: Unverträgliches wird ausgeschlossen, Unklares markiert. Streng: Unklares wird zusätzlich nicht automatisch eingeplant.
          </Text>
        </View>
        {rules.histamine !== 'off' && <Notice tone="warn" icon="medkit-outline" text={HISTAMINE_DISCLAIMER} />}
        <Button icon="refresh" label="Woche mit diesen Regeln neu vorschlagen" kind="soft" small onPress={() => { store.proposeWeek(ui.week); ui.setView('draft'); ui.setTab('woche'); }} />
      </Card>

      <Card testID="tolerance-card">
        <SectionTitle title="Verträglichkeiten" sub="Dein Status je Zutat hat Vorrang vor der Voreinstellung. Unverträgliches wird immer ausgeschlossen." />
        <TextInput value={tolQuery} onChangeText={setTolQuery} placeholder="Zutat suchen, z. B. Tomate" placeholderTextColor={C.placeholder} accessibilityLabel="Zutat für Verträglichkeit suchen" style={inputStyle} testID="tol-search" />
        {tolFoods.map((f) => {
          const personal = rules.tolerances[f.id];
          const def = histamineDefault({ name: f.name, foodId: f.id });
          return (
            <View key={f.id} style={{ gap: 6, borderTopWidth: 1, borderTopColor: C.line, paddingTop: S.sm }} testID={`tol-${f.id}`}>
              <Row>
                <FoodDot foodId={f.id} />
                <View style={{ flex: 1, minWidth: 160 }}>
                  <Text style={[F.body, { fontFamily: FONT[700] }]}>{f.name}</Text>
                  <Text style={F.tiny}>
                    Voreinstellung: {TOL_LABEL[def]}
                    {f.histamineNote ? ` – ${f.histamineNote}` : ''}
                    {personal ? ` · dein Status: ${TOL_LABEL[personal]}` : ''}
                  </Text>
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
      </Card>

      <Card testID="blocked-card">
        <SectionTitle title="Gesperrte Zutaten" sub="Rezepte mit diesen Zutaten werden ausgeschlossen – auch beim Import." />
        <Row gap={6}>
          {rules.blocked.length === 0 && <Text style={F.small}>Noch keine Zutat gesperrt.</Text>}
          {rules.blocked.map((b) => (
            <Chip key={b.key} testID={`blocked-${b.key}`} icon="close-circle-outline" label={`${b.name} entsperren`} onPress={() => store.unblockIngredient(b.key)} />
          ))}
        </Row>
        <Row>
          <TextInput value={blockQuery} onChangeText={setBlockQuery} placeholder="Zutat sperren, z. B. Kokos" placeholderTextColor={C.placeholder} accessibilityLabel="Zutat zum Sperren suchen" style={[inputStyle, { flex: 1, minWidth: 180 }]} testID="block-search" />
          <Button
            label="Als Freitext sperren"
            small
            kind="soft"
            disabled={!normalizeName(blockQuery)}
            onPress={() => {
              store.blockIngredient('name:' + normalizeName(blockQuery), blockQuery.trim());
              setBlockQuery('');
            }}
          />
        </Row>
        <Row gap={6}>
          {blockMatches.map((f) => (
            <Chip key={f.id} testID={`block-${f.id}`} icon="ban-outline" label={f.name} onPress={() => { store.blockIngredient(f.id, f.name); setBlockQuery(''); }} />
          ))}
        </Row>
      </Card>

      <Card>
        <SectionTitle title="Tag-Filter für den Wochenplan" sub="Zusätzlich zu den Regeln: nur Rezepte mit allen gewählten Merkmalen." />
        <Row gap={6}>
          {store.tags.map((tag) => (
            <Chip key={tag} testID={`diet-${tag}`} label={tag} selected={profile.dietFilters.includes(tag)} onPress={() => setProfile({ dietFilters: profile.dietFilters.includes(tag) ? profile.dietFilters.filter((x) => x !== tag) : [...profile.dietFilters, tag] })} />
          ))}
        </Row>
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

      <Card>
        <SectionTitle title="Daten & Speicherung" />
        <Text style={F.small}>
          {mode === 'local'
            ? 'Im lokalen Modus speichert Prepmeup Rezepte, Pläne, Vorräte und Einstellungen nur auf diesem Gerät.'
            : 'Deine persönlichen Daten werden verschlüsselt übertragen und in deinem Konto gespeichert – so sind sie auf Handy und iPad gleich und bleiben nach Ab- und Anmelden erhalten. Familiendaten liegen getrennt davon.'}
        </Text>
        {confirmReset ? (
          <Notice tone="pink" text="Alle eigenen Rezepte, Pläne, Vorräte und Einstellungen auf den Ausgangszustand zurücksetzen? Es werden keine Beispielrezepte angelegt.">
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

