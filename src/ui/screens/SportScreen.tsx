/** Sport & Training: Einheiten verwalten, Ernährungshinweise rund ums Training. */
import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { DAY_LONG, uid, ymd } from '../../domain/dates';
import { RECURRENCE_LABEL, Recurrence } from '../../domain/events';
import { INTENSITY_LABEL, Intensity, SPORT_BY_ID, SPORT_GOAL_LABEL, SPORTS, SportGoal, SportSession, extraKcal, sessionsInWeek, sportAdvice } from '../../domain/sport';
import { fmtNum } from '../../domain/units';
import { currentWeekStart, useStore } from '../../store/store';
import { Button, Card, Chip, Empty, Field, IconName, Notice, Row, SectionTitle, Sheet, Stepper } from '../components';
import { parseGermanDate } from './Onboarding';
import { useAllRecipes, useFamilyCtx } from '../people';
import { C, F, S } from '../theme';
import { confirmAction, SheetState, useUi } from '../uiStore';

const toGerman = (iso?: string) => (iso ? iso.split('-').reverse().join('.') : '');

export function SportScreen() {
  const ui = useUi();
  const sport = useStore((s) => s.sport);
  const profile = useStore((s) => s.profile);
  const setProfile = useStore((s) => s.setProfile);
  const recipes = useAllRecipes();
  const fam = useFamilyCtx();
  const week = currentWeekStart();
  const inWeek = useMemo(() => sessionsInWeek(Object.values(sport), week), [sport, week]);
  const me = fam.diners[fam.myId];
  const days = [0, 1, 2, 3, 4, 5, 6].map((d) => sportAdvice(d, inWeek, profile, { ...me, id: 'me' }, Object.values(recipes))).filter((a) => a.training);
  return (
    <ScrollView contentContainerStyle={{ padding: S.lg, gap: S.md, maxWidth: 980, width: '100%', alignSelf: 'center', paddingBottom: 60 }} testID="sport-screen">
      <SectionTitle title="Sport & Training" sub="Mahlzeiten vor und nach dem Training, Proteinverteilung, Kohlenhydrate, Flüssigkeit und Regeneration." right={<Button testID="sport-add" icon="add" label="Training" kind="accent" onPress={() => ui.open({ type: 'sport' })} />} />
      <Pressable accessibilityRole="checkbox" aria-checked={profile.sportIncluded !== false} onPress={() => setProfile({ sportIncluded: profile.sportIncluded === false })} style={{ flexDirection: 'row', gap: 10, alignItems: 'center', minHeight: 44 }}>
        <Ionicons name={profile.sportIncluded !== false ? 'checkbox' : 'square-outline'} size={24} color={C.navy} />
        <Text style={[F.small, { flex: 1, color: C.navy }]}>Training ist in meinem Aktivitätslevel bereits enthalten (kein zusätzlicher Energiebedarf – verhindert Doppelzählung)</Text>
      </Pressable>
      {Object.keys(sport).length === 0 && <Empty icon="barbell-outline" title="Noch keine Trainings" text="Trage Trainingseinheiten ein – einmalig oder wiederkehrend. Prepmeup passt die Tagesplanung an." />}
      {Object.values(sport)
        .sort((a, b) => a.date.localeCompare(b.date))
        .map((s) => (
          <Pressable key={s.id} accessibilityRole="button" onPress={() => ui.open({ type: 'sport', sessionId: s.id })} testID="sport-item">
            <Card style={{ flexDirection: 'row', gap: S.md, alignItems: 'center' }}>
              <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: C.coast, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name={(SPORT_BY_ID[s.sport]?.icon ?? 'walk-outline') as IconName} size={22} color={C.navy} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={F.h3}>{SPORT_BY_ID[s.sport]?.label ?? s.sport}</Text>
                <Text style={F.tiny}>
                  ab {toGerman(s.date)}
                  {s.time ? ` · ${s.time}` : ''} · {s.minutes} Min. · {INTENSITY_LABEL[s.intensity]} · {RECURRENCE_LABEL[s.recurrence]} · {SPORT_GOAL_LABEL[s.goal]}
                </Text>
                {profile.sportIncluded === false && <Text style={F.tiny}>+ ca. {fmtNum(extraKcal(s, profile))} kcal</Text>}
              </View>
              <Ionicons name="chevron-forward" size={20} color={C.navy} />
            </Card>
          </Pressable>
        ))}
      {days.length > 0 && <Text style={F.h2}>Diese Woche</Text>}
      {days.map((a) => (
        <Card key={a.day} style={{ gap: 6 }}>
          <Text style={F.h3}>
            {DAY_LONG[a.day]} · {a.sessions.map((x) => SPORT_BY_ID[x.sport]?.label).join(', ')}
          </Text>
          {a.pre && <Text style={F.small}>{a.pre.text}</Text>}
          {a.post && <Text style={F.small}>{a.post.text}</Text>}
          <Text style={F.small}>
            Protein je Mahlzeit ca. {a.proteinPerMeal} g · Trinken ca. {fmtNum(a.hydrationMl / 1000, 1)} l{a.extraCarbsG ? ` · +${a.extraCarbsG} g Kohlenhydrate` : ''}
            {a.extraKcal ? ` · +${fmtNum(a.extraKcal)} kcal` : ''}
          </Text>
          {a.notes.map((n) => (
            <Text key={n} style={F.tiny}>
              {n}
            </Text>
          ))}
        </Card>
      ))}
      <Notice text="Hinweise sind allgemeine Orientierung für gesunde Erwachsene. Für Leistungssport, Wettkampfernährung oder bei Vorerkrankungen bitte fachlich beraten lassen." />
    </ScrollView>
  );
}

export function SportSheet({ s }: { s: Extract<SheetState, { type: 'sport' }> }) {
  const ui = useUi();
  const existing = useStore((st) => (s.sessionId ? st.sport[s.sessionId] : undefined));
  const upsert = useStore((st) => st.upsertSport);
  const del = useStore((st) => st.deleteSport);
  const [x, setX] = useState<SportSession>(
    () => existing ?? { id: uid('sp'), personId: 'me', sport: 'kraft', date: ymd(new Date()), minutes: 60, intensity: 'moderate', goal: 'strength', recurrence: 'weekly', updatedAt: Date.now() },
  );
  const [dateText, setDateText] = useState(toGerman(x.date));
  const up = (p: Partial<SportSession>) => setX((c) => ({ ...c, ...p }));
  return (
    <Sheet
      visible
      title={existing ? 'Training bearbeiten' : 'Training hinzufügen'}
      onClose={ui.close}
      testID="sport-sheet"
      footer={
        <>
          {existing && (
            <Button
              kind="ghost"
              icon="trash-outline"
              label="Löschen"
              onPress={async () => {
                if (await confirmAction('Training löschen?', SPORT_BY_ID[x.sport]?.label ?? '', 'Löschen')) {
                  del(x.id);
                  ui.close();
                }
              }}
            />
          )}
          <Button
            testID="sport-save"
            label="Speichern"
            icon="checkmark"
            style={{ flex: 1 }}
            disabled={!parseGermanDate(dateText)}
            onPress={() => {
              upsert({ ...x, date: parseGermanDate(dateText)! });
              ui.close();
              ui.showToast('Training gespeichert');
            }}
          />
        </>
      }
    >
      <View style={{ gap: S.sm }}>
        <Text style={F.h3}>Sportart</Text>
        <Row>
          {SPORTS.map((sp) => (
            <Chip key={sp.id} testID={`sport-${sp.id}`} label={sp.label} icon={sp.icon as IconName} selected={x.sport === sp.id} onPress={() => up({ sport: sp.id, goal: sp.kind === 'strength' ? 'strength' : sp.kind === 'endurance' ? 'endurance' : x.goal })} />
          ))}
        </Row>
      </View>
      <Row style={{ alignItems: 'flex-start' }}>
        <Field label="Datum (erster Termin)" placeholder="TT.MM.JJJJ" value={dateText} onChangeText={setDateText} style={{ flex: 1, minWidth: 140 }} />
        <Field label="Uhrzeit" placeholder="HH:MM" value={x.time ?? ''} onChangeText={(t) => up({ time: t || undefined })} style={{ flex: 1, minWidth: 110 }} />
      </Row>
      <Row>
        <Text style={F.small}>Dauer (Min.)</Text>
        <Stepper label="Dauer" value={x.minutes} onChange={(minutes) => up({ minutes })} step={15} min={15} max={300} />
      </Row>
      <View style={{ gap: S.sm }}>
        <Text style={F.h3}>Intensität</Text>
        <Row>
          {(Object.keys(INTENSITY_LABEL) as Intensity[]).map((i) => (
            <Chip key={i} label={INTENSITY_LABEL[i]} selected={x.intensity === i} onPress={() => up({ intensity: i })} />
          ))}
        </Row>
        <Text style={F.h3}>Trainingsziel</Text>
        <Row>
          {(Object.keys(SPORT_GOAL_LABEL) as SportGoal[]).map((g) => (
            <Chip key={g} label={SPORT_GOAL_LABEL[g]} selected={x.goal === g} onPress={() => up({ goal: g })} />
          ))}
        </Row>
        <Text style={F.h3}>Wiederholung</Text>
        <Row>
          {(Object.keys(RECURRENCE_LABEL) as Recurrence[]).filter((r) => r !== 'yearly').map((r) => (
            <Chip key={r} label={RECURRENCE_LABEL[r]} selected={x.recurrence === r} onPress={() => up({ recurrence: r })} />
          ))}
        </Row>
      </View>
    </Sheet>
  );
}
