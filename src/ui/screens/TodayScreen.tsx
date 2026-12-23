/** Heute / Dashboard – persönliche Ansicht und (bei aktiver Familie) Familienansicht. */
import { Claim } from '../brand';
import { Ionicons } from '@expo/vector-icons';
import React, { useMemo } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { personDay, suggestForGap } from '../../domain/balance';
import { buildCalendar } from '../../domain/calendar';
import { CalIcon } from '../CalIcon';
import { dayIndexToday, DAY_LONG, fmtDate } from '../../domain/dates';
import { recommendedSettings, needsRecalcReasons } from '../../domain/needs';
import { add } from '../../domain/nutrition';
import { sportAdvice } from '../../domain/sport';
import { PlanEntry, SLOT_LABEL } from '../../domain/types';
import { fmtNum } from '../../domain/units';
import { useFamily } from '../../store/family';
import { currentWeekStart, useStore } from '../../store/store';
import { acceptInviteFlow, declineInviteFlow, useSession } from '../../sync/session';
import { Button, Card, Chip, Empty, IconName, Meter, Notice, Row, SectionTitle, Segmented } from '../components';
import { targetsOf, useAllRecipes, useFamilyCtx } from '../people';
import { C, F, FONT, R, S } from '../theme';
import { useUi } from '../uiStore';
import { useWeekData } from '../weekData';

function Shortcut({ icon, label, onPress, testID }: { icon: IconName; label: string; onPress: () => void; testID?: string }) {
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => ({ flexGrow: 1, minWidth: 140, flexBasis: 140, padding: S.md, borderRadius: R.md, backgroundColor: C.card, borderWidth: 1, borderColor: C.line, gap: 6, opacity: pressed ? 0.8 : 1 })}>
      <Ionicons name={icon} size={22} color={C.navy} />
      <Text style={[F.small, { color: C.navy, fontFamily: FONT[700] }]}>{label}</Text>
    </Pressable>
  );
}

function Invites() {
  const invites = useSession((s) => s.invites);
  const ui = useUi();
  if (!invites.length) return null;
  return (
    <>
      {invites.map((inv) => (
        <Notice key={inv.id} tone="pink" icon="people-outline" text={`Einladung in die Familie „${inv.familyName}“. Du entscheidest danach selbst, welche Daten du teilst.`}>
          <Row>
            <Button small kind="primary" label="Annehmen" testID="invite-accept" onPress={() => acceptInviteFlow(inv).then(() => ui.showToast('Willkommen in der Familie!')).catch((e) => ui.showToast(e.message))} />
            <Button small kind="ghost" label="Ablehnen" onPress={() => void declineInviteFlow(inv)} />
          </Row>
        </Notice>
      ))}
    </>
  );
}

export function RecalcOffer() {
  const profile = useStore((s) => s.profile);
  const setProfile = useStore((s) => s.setProfile);
  const reasons = needsRecalcReasons(profile);
  if (!reasons.length) return null;
  return (
    <Notice tone="pink" icon="calculator-outline" text={`Deine Angaben haben sich geändert (${reasons.join(', ')}). Sollen Protein- und Energiebedarf neu berechnet werden?`}>
      <Row>
        <Button small kind="primary" label="Neu berechnen" testID="recalc-yes" onPress={() => setProfile(recommendedSettings(profile))} />
        <Button small kind="ghost" label="Werte behalten" onPress={() => setProfile({ needsBasis: { weightKg: profile.weightKg, activityLevel: profile.activityLevel, goal: profile.goal, age: profile.age } })} />
      </Row>
    </Notice>
  );
}

export function TodayScreen() {
  const ui = useUi();
  const profile = useStore((s) => s.profile);
  const pantry = useStore((s) => s.pantry);
  const patchEntry = useStore((s) => s.patchEntry);
  const famPatch = useFamily((s) => s.patchEntry);
  const completeTask = useFamily((s) => s.completeTask);
  const notice = useSession((s) => s.notice);
  const recipes = useAllRecipes();
  const fam = useFamilyCtx();
  const week = currentWeekStart();
  const day = dayIndexToday();
  const data = useWeekData(week);
  const scope = fam.active ? ui.scope : 'me';
  const targets = useMemo(() => targetsOf(profile), [profile]);
  const me = fam.diners[fam.myId];
  const recipeCount = Object.keys(recipes).length;

  // persönliche Tagesbilanz: eigener Plan (Person „me“) + Familienplan (eigene Mitglieds-ID)
  const myDay = useMemo(() => {
    const a = personDay(data.personalPlan, day, { ...me, id: 'me' }, recipes, targets, data.extras.filter((x) => x.personId === fam.myId).map((x) => ({ ...x, personId: 'me' })));
    const b = data.familyPlan ? personDay(data.familyPlan, day, me, recipes, targets) : undefined;
    return { planned: b ? add(a.planned, b.planned) : a.planned, eaten: b ? add(a.eaten, b.eaten) : a.eaten, estimated: a.estimated || !!b?.estimated, meals: a.plannedMeals + (b?.plannedMeals ?? 0) };
  }, [data, day, me, recipes, targets, fam.myId]);

  const myMeals: { e: PlanEntry; family: boolean }[] = useMemo(() => {
    const out: { e: PlanEntry; family: boolean }[] = [];
    for (const e of data.personalPlan?.entries ?? []) if (e.day === day) out.push({ e, family: false });
    for (const e of data.familyPlan?.entries ?? []) if (e.day === day && (e.people ?? []).includes(fam.myId)) out.push({ e, family: true });
    return out.sort((a, b) => ['breakfast', 'lunch', 'snack', 'dinner'].indexOf(a.e.slot) - ['breakfast', 'lunch', 'snack', 'dinner'].indexOf(b.e.slot));
  }, [data, day, fam.myId]);

  const gap = targets.protein ? Math.round(targets.protein - myDay.planned.protein) : 0;
  const suggestions = useMemo(() => (gap >= 3 ? suggestForGap(gap, day, data.personalPlan, { ...me, id: 'me' }, recipes, pantry).slice(0, 3) : []), [gap, day, data.personalPlan, me, recipes, pantry]);
  const advice = useMemo(() => sportAdvice(day, data.sports.map((s) => ({ ...s, personId: 'me' })), profile, { ...me, id: 'me' }, Object.values(recipes)), [day, data.sports, profile, me, recipes]);
  const calendar = useMemo(() => buildCalendar(data.calendarInput), [data.calendarInput]);
  const upcoming = calendar.filter((i) => i.kind === 'event' && i.day >= day).slice(0, 3);

  const toggleEaten = (x: { e: PlanEntry; family: boolean }) => {
    const key = x.family ? fam.myId : 'me';
    const eaten = { ...(x.e.eaten ?? {}), [key]: !x.e.eaten?.[key] };
    if (x.family) famPatch(week, x.e.id, { eaten });
    else patchEntry(week, useStore.getState().weeks[week]?.accepted ? 'accepted' : 'draft', x.e.id, { eaten });
  };

  return (
    <ScrollView contentContainerStyle={{ padding: S.lg, gap: S.lg, maxWidth: 980, width: '100%', alignSelf: 'center', paddingBottom: 60 }} testID="today-screen">
      <View style={{ gap: 4 }}>
        <Text style={F.eyebrow}>{fmtDate(new Date())}</Text>
        <Text style={F.title} accessibilityRole="header">
          Hallo{profile.name ? ` ${profile.name}` : ''}!
        </Text>
        <Claim variant="subtle" align="left" sub={false} />
      </View>
      {fam.active && (
        <Segmented
          label="Ansicht"
          value={scope}
          onChange={ui.setScope}
          options={[
            { value: 'me', label: 'Persönlich' },
            { value: 'family', label: `Familie ${fam.family?.name ?? ''}`.trim() },
          ]}
        />
      )}
      <Invites />
      {notice && <Notice text={notice} />}
      <RecalcOffer />

      {recipeCount === 0 && (
        <Card>
          <Empty
            icon="restaurant-outline"
            title="Deine Rezeptsammlung ist noch leer"
            text="Lege eigene Rezepte an, importiere sie oder lass dir passende Rezepte für dein Profil erzeugen."
            action={
              <Row style={{ justifyContent: 'center' }}>
                <Button label="Rezepte erzeugen" icon="sparkles-outline" kind="accent" onPress={() => ui.open({ type: 'generator' })} testID="today-generate" />
                <Button label="Rezept anlegen" icon="add" kind="soft" onPress={() => ui.open({ type: 'editor' })} />
              </Row>
            }
          />
        </Card>
      )}

      {scope === 'me' ? (
        <>
          <Card testID="today-meals">
            <SectionTitle title={`Heute · ${DAY_LONG[day]}`} sub={myMeals.length ? 'Abhaken, was du gegessen hast – so wird geplant und tatsächlich gegessen unterschieden.' : 'Noch keine Mahlzeiten für heute geplant.'} right={<Button small kind="soft" label="Woche" onPress={() => ui.setTab('woche')} />} />
            {myMeals.map((x) => {
              const r = recipes[x.e.recipeId];
              const eaten = !!x.e.eaten?.[x.family ? fam.myId : 'me'];
              return (
                <Row key={x.e.id} style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
                  <Pressable accessibilityRole="button" onPress={() => r && ui.push({ name: 'recipe', id: r.id })} style={{ flex: 1 }}>
                    <Text style={F.eyebrow}>
                      {SLOT_LABEL[x.e.slot]}
                      {x.family ? ' · Familie' : ''}
                    </Text>
                    <Text style={[F.body, { fontFamily: FONT[700] }]}>{r?.title ?? 'Rezept fehlt'}</Text>
                  </Pressable>
                  <Chip label={eaten ? 'gegessen' : 'gegessen?'} selected={eaten} onPress={() => toggleEaten(x)} />
                </Row>
              );
            })}
          </Card>

          {myDay.meals > 0 && (
            <Card testID="today-balance">
              <SectionTitle title="Tagesbilanz" sub={`Geplant · gegessen: ${fmtNum(myDay.eaten.protein)} g Protein, ${fmtNum(myDay.eaten.kcal)} kcal`} />
              {targets.protein ? <Meter label="Protein" value={myDay.planned.protein} goal={targets.protein} unit="g" planned provisional={myDay.estimated} /> : null}
              {targets.kcal ? <Meter label="Energie" value={myDay.planned.kcal} goal={targets.kcal} unit="kcal" planned compact /> : null}
              <Meter label="Gemüse" value={myDay.planned.veg} goal={profile.vegGoalG} unit="g" planned compact />
              <Meter label="Obst" value={myDay.planned.fruit} goal={profile.fruitGoalG} unit="g" planned compact />
              <Meter label="Ballaststoffe" value={myDay.planned.fiber} goal={profile.fiberGoalG} unit="g" planned compact />
              {suggestions.length > 0 && (
                <View style={{ gap: 6 }}>
                  <Text style={F.h3}>Ausgleich ({gap} g Protein fehlen)</Text>
                  {suggestions.map((s, i) => (
                    <Text key={i} style={F.small}>
                      {i + 1}. {s.text}
                    </Text>
                  ))}
                  <Text style={F.tiny}>Reihenfolge: Mahlzeit anpassen → Vorrat → Beilage → Snack → weiteres Rezept. Mikronährstoffe werden im Wochenschnitt betrachtet.</Text>
                </View>
              )}
            </Card>
          )}

          {advice.training && (
            <Card testID="today-sport">
              <SectionTitle title="Training heute" right={<Button small kind="soft" label="Sport" onPress={() => ui.push({ name: 'sport' })} />} />
              {advice.pre && <Text style={F.small}>{advice.pre.text}</Text>}
              {advice.post && <Text style={F.small}>{advice.post.text}</Text>}
              <Text style={F.small}>
                Trinken: ca. {fmtNum(advice.hydrationMl / 1000, 1)} l · Protein je Mahlzeit ca. {advice.proteinPerMeal} g{advice.extraCarbsG ? ` · +${advice.extraCarbsG} g Kohlenhydrate` : ''}
              </Text>
              {advice.notes.map((n) => (
                <Text key={n} style={F.tiny}>
                  {n}
                </Text>
              ))}
            </Card>
          )}

          {upcoming.length > 0 && (
            <Card>
              <SectionTitle title="Anstehende Ereignisse" right={<Button small kind="soft" label="Alle" onPress={() => ui.push({ name: 'events' })} />} />
              {upcoming.map((i) => (
                <Row key={i.id} gap={S.sm} style={{ flexWrap: 'nowrap', alignItems: 'flex-start' }}>
                  <CalIcon kind={i.kind} size={18} />
                  <Text style={[F.small, { flex: 1 }]}>
                    {DAY_LONG[i.day]}: {i.title} {i.subtitle ? `· ${i.subtitle}` : ''}
                  </Text>
                </Row>
              ))}
            </Card>
          )}
        </>
      ) : (
        <FamilyToday day={day} week={week} calendar={calendar} onComplete={(id) => completeTask(id, fam.myId)} />
      )}

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: S.sm }}>
        <Shortcut testID="open-calendar" icon="calendar-number-outline" label="Kalender" onPress={() => ui.push({ name: 'calendar' })} />
        <Shortcut testID="open-events" icon="gift-outline" label="Ereignisse" onPress={() => ui.push({ name: 'events' })} />
        <Shortcut testID="open-sport" icon="barbell-outline" label="Sport" onPress={() => ui.push({ name: 'sport' })} />
        <Shortcut testID="open-prep" icon="timer-outline" label="Vorbereitung" onPress={() => ui.push({ name: 'prep' })} />
        <Shortcut icon="sparkles-outline" label="Rezepte erzeugen" onPress={() => ui.open({ type: 'generator' })} />
      </View>
      {!fam.active && (
        <Pressable accessibilityRole="button" onPress={() => ui.push({ name: 'family' })} style={{ padding: S.md }}>
          <Text style={[F.tiny, { textAlign: 'center', textDecorationLine: 'underline' }]}>Für mehrere Personen planen? Prepmeup Family entdecken</Text>
        </Pressable>
      )}
    </ScrollView>
  );
}

function FamilyToday({ day, calendar, onComplete }: { day: number; week: string; calendar: ReturnType<typeof buildCalendar>; onComplete: (id: string) => void }) {
  const fam = useFamilyCtx();
  const tasks = useFamily((s) => s.tasks);
  const recipes = useAllRecipes();
  const ui = useUi();
  const today = calendar.filter((i) => i.day === day);
  const open = Object.values(tasks).filter((t) => !t.done || t.day === day);
  return (
    <>
      <Card testID="family-today">
        <SectionTitle title={`Familie heute · ${DAY_LONG[day]}`} right={<Button small kind="soft" label="Familienplan" onPress={() => ui.setTab('woche')} />} />
        {today.length === 0 && <Text style={F.small}>Für heute ist noch nichts eingetragen.</Text>}
        {today.map((i) => (
          <Row key={i.id} gap={S.md} style={{ flexWrap: 'nowrap', alignItems: 'flex-start' }}>
            <View style={{ width: 22, paddingTop: 1, alignItems: 'center' }}>
              <CalIcon kind={i.kind} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[F.body, { fontFamily: FONT[700], textDecorationLine: i.done ? 'line-through' : 'none' }]}>{i.title}</Text>
              {i.subtitle ? <Text style={F.tiny}>{i.subtitle}</Text> : null}
            </View>
          </Row>
        ))}
      </Card>
      <Card testID="family-tasks">
        <SectionTitle title="Aufgaben" sub="Wer kocht, wer kauft ein, wer packt die Brotdose?" right={<Button small kind="soft" label="Familie" onPress={() => ui.setTab('familie')} />} />
        {open.length === 0 && <Text style={F.small}>Keine offenen Aufgaben.</Text>}
        {open.map((t) => (
          <Pressable key={t.id} accessibilityRole="checkbox" aria-checked={t.done} onPress={() => fam.can('completeTask') && onComplete(t.id)} style={{ flexDirection: 'row', gap: 10, alignItems: 'center', minHeight: 44 }}>
            <Ionicons name={t.done ? 'checkbox' : 'square-outline'} size={24} color={C.navy} />
            <View style={{ flex: 1 }}>
              <Text style={[F.body, { textDecorationLine: t.done ? 'line-through' : 'none' }]}>{t.title}</Text>
              <Text style={F.tiny}>
                {t.day !== undefined ? DAY_LONG[t.day] : 'ohne Termin'}
                {t.assignee ? ` · ${fam.names[t.assignee] ?? 'zugewiesen'}` : ' · noch niemand zuständig'}
                {t.done && t.doneBy ? ` · erledigt von ${fam.names[t.doneBy] ?? ''}` : ''}
              </Text>
            </View>
          </Pressable>
        ))}
      </Card>
      {Object.keys(recipes).length > 0 && <Text style={F.tiny}>Tipp: Im Wochenplan „Für die gesamte Familie“ wählen, um gemeinsame Gerichte mit individuellen Portionen zu planen.</Text>}
    </>
  );
}

